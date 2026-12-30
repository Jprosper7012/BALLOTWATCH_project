import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  resultSubmissions,
  resultEntries,
  pollingUnits,
  agentAssignments,
  parties,
  syncQueue,
  notifications,
  gpsObservations,
} from "@/db/schema";

import { getDataset } from "@/lib/data";
import {
  payloadFingerprint,
  storedRequestHash,
} from "@/lib/sync";

import { protectedRoute } from "../../../../auth-security/guard";
import {
  parseBody,
  submissionSchema,
  SecurityError,
} from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";
import { scopedDataset } from "../../../../auth-security/scoped-data";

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

export const POST = protectedRoute("submit", async (req, p) => {
  const b = await parseBody(req, submissionSchema);

  const requestHash = payloadFingerprint(b);
  const lockKey = `ballotwatch-sync:${b.clientId}`;

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`
    );

    const [pu] = await tx
      .select()
      .from(pollingUnits)
      .where(eq(pollingUnits.id, b.pollingUnitId))
      .limit(1);

    if (!pu) {
      throw new SecurityError(400, "Unknown polling unit");
    }

    if (p.role !== "super_administrator") {
      const [assignment] = await tx
        .select()
        .from(agentAssignments)
        .where(
          and(
            eq(agentAssignments.userId, p.id),
            eq(agentAssignments.pollingUnitId, pu.id),
            eq(agentAssignments.electionId, "sim-2026"),
            eq(agentAssignments.status, "active"),
          )
        )
        .limit(1);

      if (!assignment) {
        throw new SecurityError(403, "Polling unit not assigned");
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
        throw new SecurityError(409, "Submission sync conflict.");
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

    const known = await tx.select().from(parties);

    if (
      Object.keys(b.votes).some(
        (id) => !known.some((party) => party.id === id)
      )
    ) {
      throw new SecurityError(400, "Unknown party");
    }

    const total = Object.values(b.votes).reduce(
      (sum, votes) => sum + votes,
      0,
    );

    const totalCast = total + b.rejectedVotes;

    if (
      (b.totalValidVotes !== undefined &&
        total !== b.totalValidVotes) ||
      totalCast > b.accreditation ||
      b.accreditation > pu.registeredVoters
    ) {
      throw new SecurityError(
        400,
        "Vote totals do not reconcile"
      );
    }

    const reference = `BW-SUB-${randomUUID()}`;
    const submittedAt = b.submittedAt
      ? new Date(b.submittedAt)
      : new Date();

    const [submission] = await tx
      .insert(resultSubmissions)
      .values({
        reference,
        electionId: "sim-2026",
        pollingUnitId: pu.id,
        agentId: p.id,
        status: "awaiting_verification",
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
        documentAttached: false,
        submittedAt,
      })
      .returning();

    if (Object.keys(b.votes).length) {
      await tx.insert(resultEntries).values(
        Object.entries(b.votes).map(([partyId, votes]) => ({
          submissionId: submission.id,
          partyId,
          votes,
        }))
      );
    }

    if (
      b.latitude !== undefined &&
      b.longitude !== undefined
    ) {
      const distance = distanceM(
        b.latitude,
        b.longitude,
        pu.latitude,
        pu.longitude,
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
      },
      status: "synced",
      attempts: 1,
    });

    await tx.insert(notifications).values({
      title: "Submission received",
      body: reference,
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
      duplicate: false,
    };
  });

  return Response.json({ ok: true, ...result });
});