import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  incidentReports,
  incidentUpdates,
  notifications,
  pollingUnits,
  agentAssignments,
  syncQueue,
} from "@/db/schema";

import { protectedRoute } from "../../../../auth-security/guard";
import {
  parseBody,
  incidentSchema,
  incidentUpdateSchema,
  SecurityError,
} from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";

import {
  payloadFingerprint,
  storedRequestHash,
} from "@/lib/sync";

const incidentSyncSchema = incidentSchema.extend({
  clientId: z.string().trim().min(1).max(100),
  capturedOffline: z.boolean().default(false),
});

export const POST = protectedRoute("incident", async (req, p) => {
  const body = await parseBody(req, incidentSyncSchema);
  const requestHash = payloadFingerprint(body);
  const lockKey = `ballotwatch-sync:${body.clientId}`;

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`
    );

    const [existing] = await tx
      .select()
      .from(syncQueue)
      .where(eq(syncQueue.clientId, body.clientId))
      .limit(1);

    if (existing) {
      const payload = existing.payload;

      if (
        payload.kind !== "incident" ||
        payload.actorId !== p.id ||
        storedRequestHash(payload) !== requestHash
      ) {
        throw new SecurityError(409, "Submission sync conflict.");
      }

      const [incident] = await tx
        .select()
        .from(incidentReports)
        .where(eq(incidentReports.reference, String(payload.reference)))
        .limit(1);

      if (!incident) {
        throw new SecurityError(409, "Unable to verify previous submission.");
      }

      return {
        id: incident.id,
        reference: incident.reference,
        duplicate: true,
      };
    }

    if (body.pollingUnitId) {
      const [unit] = await tx
        .select()
        .from(pollingUnits)
        .where(eq(pollingUnits.id, body.pollingUnitId))
        .limit(1);

      if (!unit) {
        throw new SecurityError(400, "Unknown polling unit");
      }
    }

    if (p.role === "field_agent") {
      const [assignment] = await tx
        .select()
        .from(agentAssignments)
        .where(
          and(
            eq(agentAssignments.userId, p.id),
            eq(agentAssignments.pollingUnitId, body.pollingUnitId ?? ""),
            eq(agentAssignments.status, "active"),
            eq(agentAssignments.electionId, "sim-2026"),
          )
        )
        .limit(1);

      if (!assignment) {
        throw new SecurityError(403, "Polling unit not assigned");
      }
    }

    const reference = `BW-INC-${randomUUID()}`;

    const [incident] = await tx
      .insert(incidentReports)
      .values({
        reference,
        agentId: p.id,
        pollingUnitId: body.pollingUnitId ?? null,
        category: body.category,
        severity: body.severity,
        description: body.description,
        locationShared: body.locationShared,
        occurredAt: body.occurredAt
          ? new Date(body.occurredAt)
          : new Date(),
        status: "reported",
      })
      .returning();

    await tx.insert(incidentUpdates).values({
      incidentId: incident.id,
      actor: p.id,
      status: "reported",
      note: "Report received",
    });

    await tx.insert(notifications).values({
      title: "New incident",
      body: reference,
      category: "incident",
      recipient: "situation_room_manager",
    });

    await tx.insert(syncQueue).values({
      clientId: body.clientId,
      payload: {
        kind: "incident",
        reference,
        requestHash,
        actorId: p.id,
        capturedOffline: body.capturedOffline,
      },
      status: "synced",
      attempts: 1,
    });

    await securityAudit(tx, p.id, "INCIDENT_REPORTED", incident.id);

    return {
      id: incident.id,
      reference,
      duplicate: false,
    };
  });

  return Response.json({ ok: true, ...result });
});

export const PATCH = protectedRoute("manage_incident", async (req, p) => {
  const body = await parseBody(req, incidentUpdateSchema);

  await db.transaction(async (tx) => {
    const [incident] = await tx
      .update(incidentReports)
      .set({
        status: body.status,
        assignedOfficer: p.id,
        resolvedAt: body.status === "resolved" ? new Date() : null,
      })
      .where(eq(incidentReports.id, body.id))
      .returning();

    if (!incident) {
      throw new SecurityError(404, "Incident not found");
    }

    await tx.insert(incidentUpdates).values({
      incidentId: incident.id,
      actor: p.id,
      status: body.status,
      note: body.note ?? body.status,
    });

    await securityAudit(
      tx,
      p.id,
      "INCIDENT_UPDATED",
      `${incident.id}:${body.status}`
    );
  });

  return Response.json({ ok: true, status: body.status });
});