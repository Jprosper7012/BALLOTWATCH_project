import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  auditLogs,
  correctionRecords,
  notifications,
  pollingUnits,
  resultEntries,
  resultSubmissions,
  users,
  verificationRecords,
  parties as partyTable,
} from "@/db/schema";
import { createAuditHash, currentRole } from "@/lib/audit";
import { resultArithmeticIssues } from "@/lib/collation";

const VERIFY_ROLES = ["super_administrator", "verification_officer", "national_administrator", "lga_coordinator", "state_administrator"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TRANSITIONS: Record<string, string[]> = {
  approved: ["submitted", "received", "processing", "awaiting_verification", "verified"],
  verified: ["submitted", "received", "processing", "awaiting_verification"],
  disputed: ["submitted", "received", "processing", "awaiting_verification", "verified"],
  rejected: ["submitted", "received", "processing", "awaiting_verification", "verified"],
};
const DECISIONS = Object.keys(TRANSITIONS);

class VerificationError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function POST(req: Request) {
  const parsed = await req.json().catch(() => ({})) as unknown;
  const body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  const role = await currentRole();
  if (!VERIFY_ROLES.includes(role)) {
    return Response.json({ ok: false, error: `Role '${role.replaceAll("_", " ")}' is not permitted to verify results.` }, { status: 403 });
  }

  const decision = String(body.decision ?? "");
  const submissionId = String(body.submissionId ?? "");
  const officerId = String(body.officerId ?? "");
  if (!DECISIONS.includes(decision)) return Response.json({ ok: false, error: "Invalid decision" }, { status: 400 });
  if (!UUID.test(submissionId) || !UUID.test(officerId)) {
    return Response.json({ ok: false, error: "Valid submissionId and officerId are required" }, { status: 400 });
  }
  if (body.reason !== undefined && typeof body.reason !== "string") {
    return Response.json({ ok: false, error: "reason must be a string" }, { status: 400 });
  }
  const suppliedReason = typeof body.reason === "string" ? body.reason.trim() : "";
  if ((decision === "disputed" || decision === "rejected") && !suppliedReason) {
    return Response.json({ ok: false, error: "A reason is required for disputed or rejected decisions" }, { status: 400 });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [officer] = await tx.select().from(users).where(eq(users.id, officerId)).limit(1);
      if (!officer || officer.status !== "active" || !VERIFY_ROLES.includes(officer.roleId)) {
        throw new VerificationError("An active authorised verification officer is required.", 403);
      }

      const [sub] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, submissionId)).limit(1).for("update");
      if (!sub) throw new VerificationError("Submission not found", 404);

      const [linkedCorrection] = await tx.select().from(correctionRecords).where(eq(correctionRecords.submissionId, sub.id)).limit(1);
      if (sub.correctionOfId || linkedCorrection) {
        throw new VerificationError("Correction submissions must be reviewed through the correction workflow.", 409);
      }

      const [pu] = await tx.select().from(pollingUnits).where(eq(pollingUnits.id, sub.pollingUnitId)).limit(1);
      if (!pu) throw new VerificationError("Polling unit not found", 409);

      if (sub.agentId && sub.agentId === officer.id) {
        throw new VerificationError("The submitting agent cannot verify their own result.", 403);
      }
      if (officer.roleId === "lga_coordinator" && officer.lgaId !== pu.lgaId) {
        throw new VerificationError("Officer is outside this polling unit's LGA scope.", 403);
      }
      if (officer.roleId === "state_administrator" && officer.stateId !== pu.stateId) {
        throw new VerificationError("Officer is outside this polling unit's state scope.", 403);
      }
      if (!TRANSITIONS[decision].includes(sub.status)) {
        throw new VerificationError(`Cannot change status from '${sub.status}' to '${decision}'.`, 409);
      }

      if (decision === "approved") {
        const entries = await tx.select().from(resultEntries).where(eq(resultEntries.submissionId, sub.id));
        const partyRows = await tx.select().from(partyTable);
        const issues = resultArithmeticIssues(sub, entries, {
          registeredVoters: pu.registeredVoters,
          partyIds: new Set(partyRows.map((party) => party.id)),
        });
        if (issues.length) {
          throw new VerificationError(`Cannot approve result: ${issues[0]}`, 409);
        }
      }

      const reason = suppliedReason || (decision === "approved"
        ? "Figures reconcile with result sheet and supporting records."
        : "Reviewer decision recorded.");
      const now = new Date();

      await tx.update(resultSubmissions)
        .set({ status: decision, updatedAt: now })
        .where(eq(resultSubmissions.id, sub.id));

      await tx.insert(verificationRecords).values({
        submissionId: sub.id,
        officerId: officer.id,
        officerName: officer.name,
        decision: decision === "approved" ? "approved_for_aggregation" : decision,
        reason,
        previousStatus: sub.status,
      });

      await tx.insert(notifications).values({
        channel: "in_app",
        title: `Verification: ${sub.reference}`,
        body: `Decision recorded: ${decision.replaceAll("_", " ")}. ${reason}`,
        category: "verification",
        recipient: "all",
      });

      const auditInput = {
        actor: officer.name,
        action: `RESULT_${decision.toUpperCase()}`,
        entityType: "submission",
        entityId: sub.reference,
        detail: `Review decision ${decision} from ${sub.status}; reason: ${reason}. Original submission retained.`,
      };
      const [lastAudit] = await tx.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(1);
      await tx.insert(auditLogs).values({ ...auditInput, hash: createAuditHash(lastAudit?.hash, auditInput) });

      return { reference: sub.reference, previousStatus: sub.status };
    });

    return Response.json({ ok: true, status: decision, reference: result.reference, previousStatus: result.previousStatus });
  } catch (error) {
    if (error instanceof VerificationError) {
      return Response.json({ ok: false, error: error.message }, { status: error.status });
    }
    throw error;
  }
}
