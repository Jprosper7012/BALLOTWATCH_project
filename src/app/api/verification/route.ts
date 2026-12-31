import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  correctionRecords,
  notifications,
  pollingUnits,
  resultEntries,
  resultDocuments,
  resultSubmissions,
  verificationRecords,
  parties,
} from "@/db/schema";

import { resultArithmeticIssues } from "@/lib/collation";
import { protectedRoute } from "../../../../auth-security/guard";
import {
  parseBody,
  verifySchema,
  SecurityError,
} from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";
import { enforceUnitScope } from "../../../../auth-security/scope";

const TRANSITIONS: Record<string, string[]> = {
  approved: [
    "submitted",
    "received",
    "processing",
    "awaiting_verification",
    "verified",
  ],
  verified: [
    "submitted",
    "received",
    "processing",
    "awaiting_verification",
  ],
  disputed: [
    "submitted",
    "received",
    "processing",
    "awaiting_verification",
    "verified",
  ],
  rejected: [
    "submitted",
    "received",
    "processing",
    "awaiting_verification",
    "verified",
  ],
};

export const POST = protectedRoute("verify", async (req, p) => {
  const body = await parseBody(req, verifySchema);
  const { submissionId, decision, reason } = body;

  if (!Object.hasOwn(TRANSITIONS, decision)) {
    throw new SecurityError(400, "Invalid review decision");
  }

  const result = await db.transaction(async (tx) => {
    const [submission] = await tx
      .select()
      .from(resultSubmissions)
      .where(eq(resultSubmissions.id, submissionId))
      .limit(1)
      .for("update");

    if (!submission) {
      throw new SecurityError(404, "Submission not found");
    }

    const [unit] = await tx
      .select()
      .from(pollingUnits)
      .where(eq(pollingUnits.id, submission.pollingUnitId))
      .limit(1);

    if (!unit) {
      throw new SecurityError(409, "Polling unit not found");
    }

    enforceUnitScope(p, unit);

    // Prevent self approval and reviews of unidentified submissions.
    if (!submission.agentId || submission.agentId === p.id) {
      await securityAudit(
        tx,
        p.id,
        "SELF_APPROVAL_DENIED",
        submission.id,
      );

      return { denied: true as const };
    }

    // Corrections must use the dedicated correction workflow.
    const [correction] = await tx
      .select()
      .from(correctionRecords)
      .where(eq(correctionRecords.submissionId, submission.id))
      .limit(1);

    if (submission.correctionOfId || correction) {
      throw new SecurityError(
        409,
        "Review this submission through the correction workflow.",
      );
    }

    if (!TRANSITIONS[decision].includes(submission.status)) {
      throw new SecurityError(
        409,
        `Cannot change status from '${submission.status}' to '${decision}'.`,
      );
    }

    // Check the figures before approval.
    if (decision === "approved") {
      const lockKey = "ballotwatch-approval:" + submission.electionId + ":" + submission.pollingUnitId;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`);
      const [other] = await tx.select({ id: resultSubmissions.id }).from(resultSubmissions).where(and(
        eq(resultSubmissions.electionId, submission.electionId), eq(resultSubmissions.pollingUnitId, submission.pollingUnitId),
        eq(resultSubmissions.status, "approved"), ne(resultSubmissions.id, submission.id),
      )).limit(1);
      if (other) throw new SecurityError(409, "An approved result already exists for this polling unit. Use the correction workflow.");
      const [document] = await tx.select({ id: resultDocuments.id }).from(resultDocuments).where(eq(resultDocuments.submissionId, submission.id)).limit(1);
      if (!submission.documentAttached || !document) throw new SecurityError(409, "A result sheet is required before approval.");
      const entries = await tx
        .select()
        .from(resultEntries)
        .where(eq(resultEntries.submissionId, submission.id));

      const partyRows = await tx.select().from(parties);

      const issues = resultArithmeticIssues(submission, entries, {
        registeredVoters: unit.registeredVoters,
        partyIds: new Set(partyRows.map((party) => party.id)),
      });

      if (issues.length) {
        throw new SecurityError(
          409,
          `Cannot approve result: ${issues[0]}`,
        );
      }
    }

    await tx
      .update(resultSubmissions)
      .set({
        status: decision,
        updatedAt: new Date(),
      })
      .where(eq(resultSubmissions.id, submission.id));

    await tx.insert(verificationRecords).values({
      submissionId: submission.id,
      officerId: p.id,
      officerName: p.name,
      decision:
        decision === "approved"
          ? "approved_for_aggregation"
          : decision,
      reason,
      previousStatus: submission.status,
    });

    await tx.insert(notifications).values({
      channel: "in_app",
      title: `Verification: ${submission.reference}`,
      body: `Decision recorded: ${decision}. ${reason}`,
      category: "verification",
      recipient: "all",
    });

    await securityAudit(
      tx,
      p.id,
      `RESULT_${decision.toUpperCase()}`,
      `${submission.id}:${submission.status}:${reason}`,
    );

    return {
      denied: false as const,
      reference: submission.reference,
      previousStatus: submission.status,
    };
  });

  if (result.denied) {
    throw new SecurityError(
      403,
      "You cannot review your own or an unidentified submission.",
    );
  }

  return Response.json({
    ok: true,
    status: decision,
    reference: result.reference,
    previousStatus: result.previousStatus,
  });
});