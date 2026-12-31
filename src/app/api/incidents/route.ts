import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  agentAssignments,
  elections,
  incidentReports,
  incidentUpdates,
  notifications,
  pollingUnits,
  syncQueue,
  users,
} from "@/db/schema";

import { mobileIdentityFromRequest } from "@/lib/mobile-auth";
import {
  payloadFingerprint,
  storedRequestHash,
} from "@/lib/sync";

import { protectedRoute } from "../../../../auth-security/guard";
import {
  parseBody,
  incidentSchema,
  incidentUpdateSchema,
  SecurityError,
  errorResponse,
} from "../../../../auth-security/policy";
import {
  securityAudit,
  type Principal,
} from "../../../../auth-security/security";
import { enforceUnitScope } from "../../../../auth-security/scope";

export const dynamic = "force-dynamic";

const incidentSyncSchema = incidentSchema.extend({
  clientId: z.string().trim().min(1).max(100),
  capturedOffline: z.boolean().default(false),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});

async function handleIncident(req: Request, p: Principal) {
  const body = await parseBody(req, incidentSyncSchema);

  if (
    (body.latitude == null) !== (body.longitude == null)
  ) {
    throw new SecurityError(
      400,
      "Latitude and longitude must be provided together."
    );
  }

  if (
    body.occurredAt &&
    new Date(body.occurredAt).getTime() > Date.now() + 60 * 60_000
  ) {
    throw new SecurityError(400, "Incident time is invalid.");
  }

  const requestHash = payloadFingerprint(body);
  const lockKey = `ballotwatch-sync:${body.clientId}`;

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`
    );

    if (body.pollingUnitId) {
      const [unit] = await tx
        .select()
        .from(pollingUnits)
        .where(eq(pollingUnits.id, body.pollingUnitId))
        .limit(1);

      if (!unit) {
        throw new SecurityError(400, "Unknown polling unit");
      }

      enforceUnitScope(p, unit);
    }

    if (body.electionId) {
      const [election] = await tx.select().from(elections).where(eq(elections.id, body.electionId)).limit(1);
      if (!election || !election.isActive || election.status !== "active") throw new SecurityError(400, "Election is not open.");
    }
    if (p.role === "field_agent") {
      if (!body.electionId || !body.pollingUnitId) throw new SecurityError(400, "Election and polling unit are required.");
      const [assignment] = await tx
        .select()
        .from(agentAssignments)
        .where(
          and(
            eq(agentAssignments.userId, p.id),
            eq(
              agentAssignments.pollingUnitId,
              body.pollingUnitId ?? ""
            ),
            eq(agentAssignments.status, "active"),
            eq(agentAssignments.electionId, body.electionId)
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
        throw new SecurityError(
          409,
          "Submission sync conflict."
        );
      }

      const [incident] = await tx
        .select()
        .from(incidentReports)
        .where(
          eq(incidentReports.reference, String(payload.reference))
        )
        .limit(1);

      if (!incident || incident.agentId !== p.id) {
        throw new SecurityError(
          409,
          "Unable to verify previous submission."
        );
      }

      return {
        id: incident.id,
        reference: incident.reference,
        duplicate: true,
      };
    }

    const [legacy] = await tx
      .select({ id: incidentReports.id })
      .from(incidentReports)
      .where(eq(incidentReports.clientId, body.clientId))
      .limit(1);

    if (legacy) {
      throw new SecurityError(
        409,
        "An existing incident uses this client ID."
      );
    }

    const reference = `BW-INC-${randomUUID()}`;

    const [incident] = await tx
      .insert(incidentReports)
      .values({
        reference,
        clientId: body.clientId,
        agentId: p.id,
        pollingUnitId: body.pollingUnitId ?? null,
        electionId: body.electionId ?? null,
        category: body.category,
        severity: body.severity,
        description: body.description,
        status: "reported",
        locationShared: body.locationShared,
        latitude: body.locationShared
          ? body.latitude ?? null
          : null,
        longitude: body.locationShared
          ? body.longitude ?? null
          : null,
        occurredAt: body.occurredAt
          ? new Date(body.occurredAt)
          : new Date(),
      })
      .returning();

    await tx.insert(incidentUpdates).values({
      incidentId: incident.id,
      actor: p.id,
      status: "reported",
      note: "Report received",
    });

    await tx.insert(notifications).values({
      channel: "in_app",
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

    await securityAudit(
      tx,
      p.id,
      "INCIDENT_REPORTED",
      incident.id
    );

    return {
      id: incident.id,
      reference,
      duplicate: false,
    };
  });

  return Response.json({
    ok: true,
    ...result,
  });
}

const webIncidentPost = protectedRoute(
  "incident",
  handleIncident
);

export const POST = async (req: Request) => {
  if (req.headers.get("x-ballotwatch-mobile") !== "1") {
    return webIncidentPost(req);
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

    return await handleIncident(req, principal);
  } catch (error) {
    return errorResponse(error);
  }
};

export const PATCH = protectedRoute(
  "manage_incident",
  async (req, p) => {
    const body = await parseBody(
      req,
      incidentUpdateSchema
    );

    await db.transaction(async (tx) => {
      const [incident] = await tx
        .update(incidentReports)
        .set({
          status: body.status,
          assignedOfficer: p.id,
          resolvedAt:
            body.status === "resolved"
              ? new Date()
              : null,
        })
        .where(eq(incidentReports.id, body.id))
        .returning();

      if (!incident) {
        throw new SecurityError(
          404,
          "Incident not found"
        );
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

    return Response.json({
      ok: true,
      status: body.status,
    });
  }
);