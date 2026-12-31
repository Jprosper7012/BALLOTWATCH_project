import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  agentAssignments,
  auditLogs,
  correctionEvents,
  correctionRecords,
  notifications,
  parties as partyTable,
  pollingUnits,
  resultEntries,
  resultDocuments,
  resultSubmissions,
  users,
  verificationRecords,
} from "@/db/schema";
import { createAuditHash } from "@/lib/audit";
import { protectedRoute } from "../../../../auth-security/guard";
import { parseBody } from "../../../../auth-security/policy";
import type { Principal } from "../../../../auth-security/security";
import { getDataset } from "@/lib/data";
import { z } from "zod";
import { resultArithmeticIssues } from "@/lib/collation";
import {
  FIELD_ACTOR_ROLES,
  UUID_PATTERN,
  VERIFICATION_ROLES,
  correctionChainIssues,
  fieldActorHasPollingUnitScope,
  isCurrentApprovedCorrectionTarget,
} from "@/lib/correction-policy";
import {
  CorrectionInputError,
  parseBoolean,
  parseCorrectionVotes,
  parseDate,
  parseEvidence,
  parseRequiredInteger,
} from "@/lib/correction-input";
import { isUniqueViolation, payloadFingerprint } from "@/lib/sync";

const VERIFICATION_ROLE_SET: ReadonlySet<string> = new Set(VERIFICATION_ROLES);
const FIELD_ACTOR_ROLE_SET: ReadonlySet<string> = new Set(FIELD_ACTOR_ROLES);
const PENDING_SUBMISSION_STATUSES = new Set(["submitted", "received", "processing", "awaiting_verification"]);

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type AuditInput = { actor: string; action: string; entityType: string; entityId: string; detail: string };

class CorrectionError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

function objectBody(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function requiredUuid(value: unknown, field: string) {
  const id = String(value ?? "").trim();
  if (!UUID_PATTERN.test(id)) throw new CorrectionInputError(`Valid ${field} is required.`);
  return id;
}

function requiredText(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new CorrectionInputError(`${field} is required.`);
  return value.trim();
}

async function appendAuditTx(tx: DbTransaction, input: AuditInput) {
  const [last] = await tx.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(1);
  await tx.insert(auditLogs).values({ ...input, hash: createAuditHash(last?.hash, input) });
}

async function authorizedActor(
  tx: DbTransaction,
  actorId: string,
  sessionRole: string,
  pollingUnit: { id: string; stateId: string; lgaId: string },
  electionId: string,
) {
  const [actor] = await tx.select().from(users).where(eq(users.id, actorId)).limit(1);
  if (!actor || actor.status !== "active" || !FIELD_ACTOR_ROLE_SET.has(actor.roleId)) {
    throw new CorrectionError("A registered, active field agent or observer is required.", 403);
  }
  if (sessionRole !== actor.roleId) {
    throw new CorrectionError("The session role does not match the registered correction submitter.", 403);
  }
  const [assignment] = await tx.select().from(agentAssignments).where(and(
    eq(agentAssignments.userId, actor.id),
    eq(agentAssignments.pollingUnitId, pollingUnit.id),
    eq(agentAssignments.electionId, electionId),
    eq(agentAssignments.status, "active"),
  )).limit(1);
  if (!fieldActorHasPollingUnitScope(actor, pollingUnit, Boolean(assignment))) {
    throw new CorrectionError("The correction submitter is not assigned or scoped to this polling unit.", 403);
  }
  return actor;
}

async function authorizedReviewer(
  tx: DbTransaction,
  reviewerId: string,
  sessionRole: string,
  pollingUnit: { stateId: string; lgaId: string },
) {
  if (!VERIFICATION_ROLE_SET.has(sessionRole)) {
    throw new CorrectionError("This role is not permitted to review corrections.", 403);
  }
  const [reviewer] = await tx.select().from(users).where(eq(users.id, reviewerId)).limit(1);
  if (!reviewer || reviewer.status !== "active" || !VERIFICATION_ROLE_SET.has(reviewer.roleId)) {
    throw new CorrectionError("An active authorized verification reviewer is required.", 403);
  }
  if (sessionRole !== reviewer.roleId && sessionRole !== "super_administrator") {
    throw new CorrectionError("The session role does not match the authorized reviewer.", 403);
  }
  if (reviewer.roleId === "lga_coordinator" && reviewer.lgaId !== pollingUnit.lgaId) {
    throw new CorrectionError("Reviewer is outside this polling unit's LGA scope.", 403);
  }
  if (reviewer.roleId === "state_administrator" && reviewer.stateId !== pollingUnit.stateId) {
    throw new CorrectionError("Reviewer is outside this polling unit's state scope.", 403);
  }
  return reviewer;
}

async function duplicateResponse(correction: typeof correctionRecords.$inferSelect) {
  let submissionReference: string | null = null;
  if (correction.submissionId) {
    const [submission] = await db.select().from(resultSubmissions).where(eq(resultSubmissions.id, correction.submissionId)).limit(1);
    submissionReference = submission?.reference ?? null;
  }
  return Response.json({
    ok: true,
    duplicate: true,
    correctionId: correction.id,
    submissionId: correction.submissionId,
    reference: correction.reference,
    submissionReference,
    status: correction.status,
    kind: correction.kind,
    message: "Correction request already acknowledged; duplicate prevented.",
  });
}

export const GET = protectedRoute("read", async () => {
  const rows = (await getDataset()).corrections;
  return Response.json({ ok: true, count: rows.length, corrections: rows });
});

async function createCorrection(req: Request, p: Principal) {
  const parsed = objectBody(await parseBody(req, z.record(z.string(), z.unknown())));
  if (!parsed) return Response.json({ ok: false, error: "Request body must be a JSON object." }, { status: 400 });
  const body = parsed;
  const clientId = String(body.clientId ?? "").trim();
  if (!clientId) return Response.json({ ok: false, error: "clientId required for idempotent correction sync" }, { status: 400 });
  const action = String(body.action ?? (body.votes === undefined ? "request" : "submit"));
  if (action !== "submit" && action !== "request") {
    return Response.json({ ok: false, error: "action must be 'submit' or 'request'." }, { status: 400 });
  }
  const kind = action === "request" ? "correction_request" : "correction";
  const requestHash = payloadFingerprint({ ...body, clientId, action: kind });

  try {
    const originalSubmissionId = requiredUuid(body.originalSubmissionId, "originalSubmissionId");
    const previousSubmissionId = body.previousSubmissionId === undefined
      ? originalSubmissionId
      : requiredUuid(body.previousSubmissionId, "previousSubmissionId");
    const actorId = p.id;
    if (body.agentId !== undefined && requiredUuid(body.agentId, "agentId") !== actorId) throw new CorrectionError("Submitter must match the signed-in account.", 403);
    const reason = requiredText(body.reason, "reason");
    const evidence = parseEvidence(body.evidence);
    const capturedOffline = parseBoolean(body.capturedOffline, "capturedOffline");

    const submittedAt = parseDate(body.submittedAt, "submittedAt");
    const sessionRole = p.role;
    const lockKey = `ballotwatch-correction:${clientId}`;

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`);
      const [existing] = await tx.select().from(correctionRecords).where(eq(correctionRecords.clientId, clientId)).limit(1);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new CorrectionError("Sync conflict: this clientId was already used for a different correction payload.", 409, "SYNC_CONFLICT");
        }
        return { duplicate: true as const, correction: existing };
      }

      const [original] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, originalSubmissionId)).limit(1).for("update");
      if (!original) throw new CorrectionError("Original submission not found.", 404);
      const [previous] = original.id === previousSubmissionId
        ? [original]
        : await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, previousSubmissionId)).limit(1).for("update");
      if (!previous) throw new CorrectionError("Correction target not found.", 404);
      const [pollingUnit] = await tx.select().from(pollingUnits).where(eq(pollingUnits.id, original.pollingUnitId)).limit(1);
      if (!pollingUnit) throw new CorrectionError("Polling unit not found.", 409);
      const actor = await authorizedActor(tx, actorId, sessionRole, pollingUnit, original.electionId);

      const chainRows = await tx.select().from(resultSubmissions).where(and(
        eq(resultSubmissions.electionId, original.electionId),
        eq(resultSubmissions.pollingUnitId, original.pollingUnitId),
      ));
      const chainCorrections = await tx.select().from(correctionRecords).where(eq(correctionRecords.originalSubmissionId, original.id));
      const chainSubmissions = [original, previous, ...chainRows.filter((row) => row.id !== original.id && row.id !== previous.id)];
      const linkIssues = correctionChainIssues(original, previous, chainSubmissions, chainCorrections);
      if (linkIssues.length) throw new CorrectionError(`Invalid correction link: ${linkIssues[0]}`, 409);

      if (kind === "correction") {
        const [pending] = await tx.select().from(correctionRecords).where(and(
          eq(correctionRecords.previousSubmissionId, previous.id),
          eq(correctionRecords.kind, "correction"),
          eq(correctionRecords.status, "pending"),
        )).limit(1);
        if (pending) throw new CorrectionError("A correction is already pending for this record.", 409);
        const [alreadyApproved] = await tx.select().from(correctionRecords).where(and(
          eq(correctionRecords.previousSubmissionId, previous.id),
          eq(correctionRecords.kind, "correction"),
          eq(correctionRecords.status, "approved"),
        )).limit(1);
        if (alreadyApproved) throw new CorrectionError("This record already has an approved correction.", 409);
      }

      const now = new Date();
      const correctionReference = `BW-CORR-${randomUUID()}`;
      let corrected: typeof resultSubmissions.$inferSelect | undefined;
      let partyVotes: { partyId: string; votes: number }[] = [];
      if (kind === "correction") {
        const partyRows = await tx.select().from(partyTable);
        partyVotes = parseCorrectionVotes(body.votes, partyRows.map((party) => party.id));
        const totalValidVotes = parseRequiredInteger(body.totalValidVotes, "totalValidVotes");
        const rejectedVotes = parseRequiredInteger(body.rejectedVotes, "rejectedVotes");
        const totalVotesCast = parseRequiredInteger(body.totalVotesCast, "totalVotesCast");
        const accreditation = parseRequiredInteger(body.accreditation, "accreditation");
        const computedValid = partyVotes.reduce((sum, entry) => sum + entry.votes, 0);
        const candidate = {
          id: randomUUID(),
          electionId: original.electionId,
          pollingUnitId: original.pollingUnitId,
          status: "awaiting_verification",
          accreditation,
          totalValidVotes,
          rejectedVotes,
          totalVotesCast,
        };
        const issues = resultArithmeticIssues(candidate, partyVotes.map((entry) => ({ submissionId: candidate.id, ...entry })), {
          registeredVoters: pollingUnit.registeredVoters,
          partyIds: new Set(partyRows.map((party) => party.id)),
        });
        if (computedValid !== totalValidVotes) issues.unshift(`Party totals (${computedValid}) do not reconcile with total valid votes (${totalValidVotes}).`);
        if (issues.length) throw new CorrectionInputError(issues[0]);

        const [created] = await tx.insert(resultSubmissions).values({
          reference: `BW-SUB-${randomUUID()}`,
          electionId: original.electionId,
          pollingUnitId: original.pollingUnitId,
          agentId: actor.id,
          status: "awaiting_verification",
          accreditation,
          totalValidVotes,
          rejectedVotes,
          totalVotesCast,
          observations: typeof body.observations === "string" ? body.observations : "",
          source: "correction",
          syncStatus: capturedOffline ? "offline_synced" : "synced",
          clientId: null,
          correctionOfId: previous.id,
          documentAttached: false,
          submittedAt,
        }).returning();
        corrected = created;
        await tx.insert(resultEntries).values(partyVotes.map((entry) => ({
          submissionId: created.id,
          partyId: entry.partyId,
          votes: entry.votes,
          extractedVotes: null,
          confidence: null,
        })));
      }

      const [correction] = await tx.insert(correctionRecords).values({
        reference: correctionReference,
        clientId,
        requestHash,
        originalSubmissionId: original.id,
        previousSubmissionId: previous.id,
        submissionId: corrected?.id ?? null,
        kind,
        status: "pending",
        reason,
        evidence,
        actorId: actor.id,
        actorName: actor.name,
        createdAt: now,
        updatedAt: now,
      }).returning();
      await tx.insert(correctionEvents).values({
        correctionId: correction.id,
        submissionId: corrected?.id ?? null,
        eventType: kind === "correction" ? "correction_submitted" : "correction_requested",
        actorId: actor.id,
        actorName: actor.name,
        reason,
        evidence,
        fromStatus: null,
        toStatus: "pending",
        createdAt: now,
      });
      await tx.insert(notifications).values({
        channel: "in_app",
        title: `Correction ${kind === "correction" ? "received" : "requested"}: ${correction.reference}`,
        body: `${actor.name} linked ${kind === "correction" ? corrected?.reference : "a correction request"} to ${previous.reference}. Awaiting authorized review.`,
        category: "correction",
        recipient: "verification_officer",
        createdAt: now,
      });
      await appendAuditTx(tx, {
        actor: actor.name,
        action: kind === "correction" ? "CORRECTION_SUBMITTED" : "CORRECTION_REQUESTED",
        entityType: "correction",
        entityId: correction.reference,
        detail: `Linked to original ${original.reference} and target ${previous.reference}; reason: ${reason}. Original figures retained.`,
      });
      return { duplicate: false as const, correction, corrected };
    });

    if (result.duplicate) return duplicateResponse(result.correction);
    return Response.json({
      ok: true,
      duplicate: false,
      correctionId: result.correction.id,
      submissionId: result.correction.submissionId,
      reference: result.correction.reference,
      submissionReference: result.corrected?.reference ?? null,
      status: result.correction.status,
      kind: result.correction.kind,
    });
  } catch (error) {
    if (error instanceof CorrectionInputError) return Response.json({ ok: false, error: error.message }, { status: 400 });
    if (error instanceof CorrectionError) {
      return Response.json({ ok: false, error: error.message, ...(error.code ? { conflict: true, code: error.code } : {}) }, { status: error.status });
    }
    if (isUniqueViolation(error)) {
      const [existing] = await db.select().from(correctionRecords).where(eq(correctionRecords.clientId, clientId)).limit(1);
      if (existing && existing.requestHash === requestHash) return duplicateResponse(existing);
      if (existing) return Response.json({ ok: false, conflict: true, code: "SYNC_CONFLICT", error: "Correction sync conflict: clientId already used for a different payload.", reference: existing.reference }, { status: 409 });
    }
    throw error;
  }
}

async function reviewCorrection(req: Request, p: Principal) {
  const parsed = objectBody(await parseBody(req, z.record(z.string(), z.unknown())));
  if (!parsed) return Response.json({ ok: false, error: "Request body must be a JSON object." }, { status: 400 });
  const body = parsed;

  try {
    const correctionId = requiredUuid(body.correctionId, "correctionId");
    const reviewerId = p.id;
    if (body.reviewerId !== undefined && requiredUuid(body.reviewerId, "reviewerId") !== reviewerId) throw new CorrectionError("Reviewer must match the signed-in account.", 403);
    const decision = String(body.decision ?? "");
    if (decision !== "approved" && decision !== "rejected") {
      return Response.json({ ok: false, error: "decision must be 'approved' or 'rejected'." }, { status: 400 });
    }
    if (body.reason !== undefined && typeof body.reason !== "string") {
      return Response.json({ ok: false, error: "reason must be a string." }, { status: 400 });
    }
    const suppliedReason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (decision === "rejected" && !suppliedReason) {
      return Response.json({ ok: false, error: "A reason is required to reject a correction." }, { status: 400 });
    }
    const reason = suppliedReason || "Correction reviewed and approved by an authorized verification reviewer.";
    const reviewEvidence = parseEvidence(body.evidence);
    const sessionRole = p.role;

    const result = await db.transaction(async (tx) => {
      const [correction] = await tx.select().from(correctionRecords).where(eq(correctionRecords.id, correctionId)).limit(1).for("update");
      if (!correction) throw new CorrectionError("Correction not found.", 404);
      if (correction.status !== "pending") throw new CorrectionError("This correction has already been reviewed.", 409);
      if (correction.kind !== "correction" && correction.kind !== "correction_request") {
        throw new CorrectionError("Correction record has an invalid kind.", 409);
      }
      const [original] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, correction.originalSubmissionId)).limit(1).for("update");
      const [previous] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, correction.previousSubmissionId)).limit(1).for("update");
      if (!original || !previous) throw new CorrectionError("Correction link is invalid or incomplete.", 409);
      let corrected: typeof resultSubmissions.$inferSelect | undefined;
      if (correction.submissionId) {
        const [row] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, correction.submissionId)).limit(1).for("update");
        if (!row) throw new CorrectionError("Corrected submission not found.", 409);
        corrected = row;
      }
      const [pollingUnit] = await tx.select().from(pollingUnits).where(eq(pollingUnits.id, previous.pollingUnitId)).limit(1);
      if (!pollingUnit) throw new CorrectionError("Polling unit not found.", 409);
      const reviewer = await authorizedReviewer(tx, reviewerId, sessionRole, pollingUnit);

      const chainCorrections = await tx.select().from(correctionRecords).where(eq(correctionRecords.originalSubmissionId, original.id));
      const chainIds = new Set<string>([original.id, previous.id]);
      for (const row of chainCorrections) if (row.submissionId) chainIds.add(row.submissionId);
      const chainRows = await tx.select().from(resultSubmissions).where(and(
        eq(resultSubmissions.electionId, original.electionId),
        eq(resultSubmissions.pollingUnitId, original.pollingUnitId),
      ));
      const chainSubmissions = [original, previous, ...chainRows.filter((row) => row.id !== original.id && row.id !== previous.id)];
      const linkIssues = correctionChainIssues(original, previous, chainSubmissions, chainCorrections);
      if (decision === "approved" && linkIssues.length) throw new CorrectionError(`Invalid correction link: ${linkIssues[0]}`, 409);
      const participantIds = new Set<string>([correction.actorId]);
      for (const row of chainCorrections) participantIds.add(row.actorId);
      for (const row of chainRows) if (chainIds.has(row.id) && row.agentId) participantIds.add(row.agentId);
      if (participantIds.has(reviewer.id)) {
        throw new CorrectionError("The submitter or a participant in this correction chain cannot approve it.", 403);
      }

      const now = new Date();
      const reviewReason = reason;
      if (decision === "rejected") {
        await tx.update(correctionRecords).set({
          status: "rejected",
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          decision: "rejected",
          reviewedAt: now,
          updatedAt: now,
        }).where(eq(correctionRecords.id, correction.id));
        if (corrected) {
          await tx.update(resultSubmissions).set({ status: "rejected", updatedAt: now }).where(eq(resultSubmissions.id, corrected.id));
          await tx.insert(verificationRecords).values({
            submissionId: corrected.id,
            officerId: reviewer.id,
            officerName: reviewer.name,
            decision: "rejected",
            reason: reviewReason,
            previousStatus: corrected.status,
            createdAt: now,
          });
        }
        await tx.insert(correctionEvents).values({
          correctionId: correction.id,
          submissionId: corrected?.id ?? null,
          eventType: "correction_rejected",
          actorId: reviewer.id,
          actorName: reviewer.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          reason: reviewReason,
          evidence: reviewEvidence,
          fromStatus: "pending",
          toStatus: "rejected",
          createdAt: now,
        });
        await tx.insert(notifications).values({
          channel: "in_app",
          title: `Correction rejected: ${correction.reference}`,
          body: `${reviewer.name} rejected the correction. The current approved record remains unchanged. ${reviewReason}`,
          category: "correction",
          recipient: "all",
          createdAt: now,
        });
        await appendAuditTx(tx, {
          actor: reviewer.name,
          action: "CORRECTION_REJECTED",
          entityType: "correction",
          entityId: correction.reference,
          detail: `Correction rejected; target ${previous.reference} remains current. Reason: ${reviewReason}`,
        });
        return { correction, previous, corrected, decision };
      }

      if (correction.kind === "correction_request") {
        await tx.update(correctionRecords).set({
          status: "approved",
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          decision: "request_approved",
          reviewedAt: now,
          updatedAt: now,
        }).where(eq(correctionRecords.id, correction.id));
        await tx.insert(correctionEvents).values({
          correctionId: correction.id,
          submissionId: null,
          eventType: "correction_request_approved",
          actorId: reviewer.id,
          actorName: reviewer.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          reason: reviewReason,
          evidence: reviewEvidence,
          fromStatus: "pending",
          toStatus: "approved",
          createdAt: now,
        });
        await appendAuditTx(tx, {
          actor: reviewer.name,
          action: "CORRECTION_REQUEST_APPROVED",
          entityType: "correction",
          entityId: correction.reference,
          detail: `Correction request acknowledged; no figures or aggregation status changed. Reason: ${reviewReason}`,
        });
        return { correction, previous, corrected, decision };
      }

      if (!corrected) throw new CorrectionError("A corrected submission is required for approval.", 409);
      if (corrected.correctionOfId !== previous.id || correction.previousSubmissionId !== previous.id) {
        throw new CorrectionError("Correction link does not match the corrected submission.", 409);
      }
      if (!isCurrentApprovedCorrectionTarget(previous)) {
        throw new CorrectionError("The target is no longer the current approved record.", 409);
      }
      if (!PENDING_SUBMISSION_STATUSES.has(corrected.status)) {
        throw new CorrectionError(`Cannot approve correction from status '${corrected.status}'.`, 409);
      }
      const [otherApproved] = await tx.select().from(correctionRecords).where(and(
        eq(correctionRecords.previousSubmissionId, previous.id),
        eq(correctionRecords.kind, "correction"),
        eq(correctionRecords.status, "approved"),
      )).limit(1);
      if (otherApproved && otherApproved.id !== correction.id) {
        throw new CorrectionError("Another correction has already been approved for this target.", 409);
      }
      const [document] = await tx.select({ id: resultDocuments.id }).from(resultDocuments).where(eq(resultDocuments.submissionId, corrected.id)).limit(1);
      if (!corrected.documentAttached || !document) throw new CorrectionError("A result sheet is required before correction approval.", 409);
      const entries = await tx.select().from(resultEntries).where(eq(resultEntries.submissionId, corrected.id));
      const partyRows = await tx.select().from(partyTable);
      const issues = resultArithmeticIssues(corrected, entries, {
        registeredVoters: pollingUnit.registeredVoters,
        partyIds: new Set(partyRows.map((party) => party.id)),
      });
      if (issues.length) throw new CorrectionError(`Cannot approve correction: ${issues[0]}`, 409);

      // Only lifecycle/link metadata changes here. No original or corrected
      // figure column is updated during supersession.
      await tx.update(resultSubmissions).set({
        status: "superseded",
        supersededById: corrected.id,
        supersededAt: now,
        updatedAt: now,
      }).where(eq(resultSubmissions.id, previous.id));
      await tx.update(resultSubmissions).set({ status: "approved", updatedAt: now }).where(eq(resultSubmissions.id, corrected.id));
      await tx.update(correctionRecords).set({
        status: "approved",
        reviewerId: reviewer.id,
        reviewerName: reviewer.name,
        decision: "approved_for_aggregation",
        reviewedAt: now,
        updatedAt: now,
      }).where(eq(correctionRecords.id, correction.id));

      let previousCorrection: typeof correctionRecords.$inferSelect | undefined;
      if (previous.correctionOfId) {
        const [row] = await tx.select().from(correctionRecords).where(eq(correctionRecords.submissionId, previous.id)).limit(1);
        previousCorrection = row;
        if (previousCorrection) {
          await tx.update(correctionRecords).set({
            status: "superseded",
            supersededByCorrectionId: correction.id,
            supersededAt: now,
            updatedAt: now,
          }).where(eq(correctionRecords.id, previousCorrection.id));
        }
      }

      await tx.insert(verificationRecords).values({
        submissionId: previous.id,
        officerId: reviewer.id,
        officerName: reviewer.name,
        decision: "superseded",
        reason: `Superseded by correction ${correction.reference}; original figures retained.`,
        previousStatus: previous.status,
        createdAt: now,
      });
      await tx.insert(verificationRecords).values({
        submissionId: corrected.id,
        officerId: reviewer.id,
        officerName: reviewer.name,
        decision: "approved_for_aggregation",
        reason: reviewReason,
        previousStatus: corrected.status,
        createdAt: now,
      });
      await tx.insert(correctionEvents).values([
        {
          correctionId: correction.id,
          submissionId: corrected.id,
          eventType: "correction_approved",
          actorId: reviewer.id,
          actorName: reviewer.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          reason: reviewReason,
          evidence: reviewEvidence,
          fromStatus: "pending",
          toStatus: "approved",
          createdAt: now,
        },
        {
          correctionId: correction.id,
          submissionId: previous.id,
          eventType: "submission_superseded",
          actorId: reviewer.id,
          actorName: reviewer.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          reason: `Superseded by ${corrected.reference}; original figures retained.`,
          evidence: reviewEvidence,
          fromStatus: previous.status,
          toStatus: "superseded",
          createdAt: now,
        },
        ...(previousCorrection ? [{
          correctionId: previousCorrection.id,
          submissionId: previous.id,
          eventType: "correction_superseded",
          actorId: reviewer.id,
          actorName: reviewer.name,
          reviewerId: reviewer.id,
          reviewerName: reviewer.name,
          reason: `Superseded by correction ${correction.reference}.`,
          evidence: reviewEvidence,
          fromStatus: "approved",
          toStatus: "superseded",
          createdAt: now,
        }] : []),
      ]);
      await tx.insert(notifications).values({
        channel: "in_app",
        title: `Correction approved: ${correction.reference}`,
        body: `${corrected.reference} is now current for ${previous.pollingUnitId}; ${previous.reference} is superseded as metadata only.`,
        category: "correction",
        recipient: "all",
        createdAt: now,
      });
      await appendAuditTx(tx, {
        actor: reviewer.name,
        action: "CORRECTION_APPROVED",
        entityType: "correction",
        entityId: correction.reference,
        detail: `Approved ${corrected.reference}; superseded ${previous.reference} as metadata only. Reason: ${reviewReason}`,
      });
      return { correction, previous, corrected, decision };
    });

    return Response.json({
      ok: true,
      correctionId: result.correction.id,
      reference: result.correction.reference,
      submissionId: result.corrected?.id ?? null,
      status: result.decision,
      targetStatus: result.decision === "approved" && result.corrected ? "superseded" : result.previous.status,
      message: result.decision === "approved"
        ? result.correction.kind === "correction_request"
          ? "Correction request acknowledged; no figures or aggregation status changed."
          : "Correction approved; the prior record is superseded as metadata only."
        : "Correction rejected; the current approved record remains unchanged.",
    });
  } catch (error) {
    if (error instanceof CorrectionInputError) return Response.json({ ok: false, error: error.message }, { status: 400 });
    if (error instanceof CorrectionError) return Response.json({ ok: false, error: error.message }, { status: error.status });
    throw error;
  }
}

export const POST = protectedRoute("submit", createCorrection);
export const PATCH = protectedRoute("verify", reviewCorrection);
