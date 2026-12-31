import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  agentAssignments,
  elections,
  resultSubmissions,
  resultEntries,
  resultDocuments,
  gpsObservations,
  pollingUnits,
  parties,
  candidates,
  syncQueue,
  notifications,
  users,
} from "@/db/schema";

import { getDataset } from "@/lib/data";
import { mobileIdentityFromRequest } from "@/lib/mobile-auth";
import { verifyResultSheet } from "@/lib/mobile-storage";
import {
  payloadFingerprint,
  storedRequestHash,
} from "@/lib/sync";

import { protectedRoute } from "../../../../auth-security/guard";
import {
  parseBody,
  submissionSchema,
  SecurityError,
  errorResponse,
} from "../../../../auth-security/policy";
import {
  securityAudit,
  type Principal,
} from "../../../../auth-security/security";
import { scopedDataset } from "../../../../auth-security/scoped-data";

export const dynamic = "force-dynamic";

const submissionSyncSchema = submissionSchema.safeExtend({
  documentPath: z.string().min(1).max(1024).optional(),
});

function distanceM(
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number,
) {
  const radius = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;

  return 2 * radius * Math.asin(Math.sqrt(Math.min(1, x)));
}

export const GET = protectedRoute("read", async (_req, p) => {
  const data = scopedDataset(await getDataset(), p);

  return Response.json({
    ok: true,
    count: data.submissions.length,
  });
});

async function handleSubmission(req: Request, p: Principal) {
  const b = await parseBody(req, submissionSyncSchema);

  const requestHash = payloadFingerprint(b);
  const lockKey = `ballotwatch-sync:${b.clientId}`;

  const submittedAt = b.submittedAt
    ? new Date(b.submittedAt)
    : new Date();

  if (submittedAt.getTime() > Date.now() + 60 * 60_000) {
    throw new SecurityError(400, "Submission time is invalid.");
  }

  const uploadedDocument = b.documentPath
    ? await verifyResultSheet(
        b.documentPath,
        p.id,
        b.pollingUnitId,
      )
    : null;

  if (b.documentAttached && !uploadedDocument) {
    throw new SecurityError(
      400,
      "Uploaded result sheet is missing or invalid."
    );
  }

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`
    );

    const [unit] = await tx
      .select()
      .from(pollingUnits)
      .where(eq(pollingUnits.id, b.pollingUnitId))
      .limit(1);

    if (!unit) {
      throw new SecurityError(400, "Unknown polling unit.");
    }

    const [election] = await tx.select().from(elections).where(eq(elections.id, b.electionId)).limit(1);
    if (!election || !election.isActive || election.status !== "active") throw new SecurityError(400, "Election is not open for submissions.");
    if (p.role !== "super_administrator") {
      const [assignment] = await tx
        .select()
        .from(agentAssignments)
        .where(
          and(
            eq(agentAssignments.userId, p.id),
            eq(agentAssignments.pollingUnitId, unit.id),
            eq(agentAssignments.electionId, b.electionId),
            eq(agentAssignments.status, "active"),
          )
        )
        .limit(1);

      if (!assignment) {
        throw new SecurityError(
          403,
          "Polling unit not assigned to your account."
        );
      }
    }

    const [existingSync] = await tx
      .select()
      .from(syncQueue)
      .where(eq(syncQueue.clientId, b.clientId))
      .limit(1);

    if (existingSync) {
      const payload = existingSync.payload;

      if (
        payload.kind !== "result" ||
        payload.actorId !== p.id ||
        storedRequestHash(payload) !== requestHash
      ) {
        throw new SecurityError(
          409,
          "Submission sync conflict."
        );
      }

      const [prior] = await tx
        .select()
        .from(resultSubmissions)
        .where(
          and(
            eq(resultSubmissions.agentId, p.id),
            eq(resultSubmissions.clientId, b.clientId),
          )
        )
        .limit(1);

      if (!prior || prior.reference !== payload.reference) {
        throw new SecurityError(
          409,
          "Unable to verify previous submission."
        );
      }

      return {
        id: prior.id,
        reference: prior.reference,
        status: prior.status,
        duplicate: true,
      };
    }

    const [legacy] = await tx
      .select()
      .from(resultSubmissions)
      .where(eq(resultSubmissions.clientId, b.clientId))
      .limit(1);

    if (legacy) {
      throw new SecurityError(
        409,
        "An existing submission uses this client ID."
      );
    }

    const knownParties = await tx.select().from(parties);

    const electionCandidates = await tx.select({ partyId: candidates.partyId }).from(candidates).where(eq(candidates.electionId, b.electionId));
    const eligibleParties = new Set(electionCandidates.map(c => c.partyId));
    const unknownParties = Object.keys(b.votes).filter(
      (id) => !knownParties.some((party) => party.id === id) || (eligibleParties.size > 0 && !eligibleParties.has(id))
    );

    if (unknownParties.length) {
      throw new SecurityError(400, "Unknown party.");
    }

    const total = Object.values(b.votes).reduce(
      (sum, votes) => sum + votes,
      0,
    );

    const totalCast = total + b.rejectedVotes;

    if (
      !Number.isSafeInteger(totalCast) ||
      (b.totalValidVotes !== undefined &&
        total !== b.totalValidVotes) ||
      totalCast > b.accreditation ||
      b.accreditation > unit.registeredVoters
    ) {
      throw new SecurityError(
        400,
        "Vote totals do not reconcile."
      );
    }

    const reference = `BW-SUB-${randomUUID()}`;
    const documentAttached = Boolean(uploadedDocument);

    const [submission] = await tx
      .insert(resultSubmissions)
      .values({
        reference,
        electionId: b.electionId,
        pollingUnitId: unit.id,
        agentId: p.id,
        status: documentAttached
          ? "awaiting_verification"
          : "processing",
        accreditation: b.accreditation,
        totalValidVotes: total,
        rejectedVotes: b.rejectedVotes,
        totalVotesCast: totalCast,
        observations: b.observations,
        source: b.source,
        syncStatus: b.capturedOffline
          ? "offline_synced"
          : "synced",
        clientId: b.clientId,
        documentAttached,
        submittedAt,
      })
      .returning();

    if (Object.keys(b.votes).length) {
      await tx.insert(resultEntries).values(
        Object.entries(b.votes).map(([partyId, votes]) => ({
          submissionId: submission.id,
          partyId,
          votes,
          extractedVotes: null,
          confidence: null,
        }))
      );
    }

    if (uploadedDocument) {
      await tx.insert(resultDocuments).values({
        submissionId: submission.id,
        fileName:
          uploadedDocument.path.split("/").at(-1) ??
          `EC8A_${unit.code.replaceAll("/", "-")}.jpg`,
        mimeType: "image/jpeg",
        fileSize: uploadedDocument.size,
        quality: "unreviewed",
        templateId: "EC8A",
        storagePath: uploadedDocument.path,
        uploadedAt: submittedAt,
      });
    }

    if (
      b.latitude !== undefined &&
      b.longitude !== undefined
    ) {
      const distance = distanceM(
        b.latitude,
        b.longitude,
        unit.latitude,
        unit.longitude,
      );

      await tx.insert(gpsObservations).values({
        submissionId: submission.id,
        latitude: b.latitude,
        longitude: b.longitude,
        accuracyM: b.accuracyM ?? null,
        distanceM: Math.round(distance),
        permissionStatus: "granted",
        verificationStatus:
          b.accuracyM === undefined || b.accuracyM > 50
            ? "low_accuracy"
            : distance > 250
              ? "outside_boundary"
              : "within_boundary",
        deviceId: b.deviceId ?? null,
        observedAt: submittedAt,
      });
    }

    await tx.insert(syncQueue).values({
      clientId: b.clientId,
      payload: {
        kind: "result",
        reference,
        requestHash,
        actorId: p.id,
        capturedOffline: b.capturedOffline,
        document: documentAttached,
      },
      status: "synced",
      attempts: 1,
    });

    await tx.insert(notifications).values({
      title: "Submission received",
      body: `${reference} from ${unit.name} acknowledged.`,
      category: "submission",
    });

    await securityAudit(
      tx,
      p.id,
      "RESULT_SUBMITTED",
      submission.id,
    );

    return {
      id: submission.id,
      reference,
      status: submission.status,
      duplicate: false,
      reconciles: true,
    };
  });

  return Response.json({
    ok: true,
    ...result,
  });
}

const webSubmissionPost = protectedRoute(
  "submit",
  handleSubmission,
);

export const POST = async (req: Request) => {
  if (req.headers.get("x-ballotwatch-mobile") !== "1") {
    return webSubmissionPost(req);
  }

  try {
    const identity = await mobileIdentityFromRequest(req);

    if (!identity) {
      throw new SecurityError(
        401,
        "Mobile sign-in required."
      );
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, identity.id))
      .limit(1);

    if (
      !user ||
      user.status !== "active" ||
      user.roleId !== "field_agent"
    ) {
      throw new SecurityError(
        403,
        "Active field-agent account required."
      );
    }

    const principal: Principal = {
      id: user.id,
      name: user.name,
      role: user.roleId,
      stateId: user.stateId ?? null,
      lgaId: user.lgaId ?? null,
      wardId: null,
    };

    return await handleSubmission(req, principal);
  } catch (error) {
    return errorResponse(error);
  }
};