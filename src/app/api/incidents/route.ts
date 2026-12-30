import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { incidentReports, incidentUpdates, notifications, syncQueue } from "@/db/schema";
import { appendAudit, currentRole } from "@/lib/audit";
import { SyncConflictError, isUniqueViolation, payloadFingerprint, storedReference, storedRequestHash } from "@/lib/sync";

const STATUSES = ["reported", "acknowledged", "under_review", "resolved"];

class IncidentValidationError extends Error {}

function parseBoolean(value: unknown, field: string): boolean {
  if (value === undefined) return false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new IncidentValidationError(`${field} must be a boolean.`);
}

function parseOccurredAt(value: unknown): Date {
  if (value === undefined || value === null || value === "") return new Date();
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) throw new IncidentValidationError("occurredAt must be a valid date.");
  return parsed;
}

function conflictResponse(reference: string | null, message = "Sync conflict: this clientId was already used for a different payload.") {
  return Response.json({ ok: false, conflict: true, code: "SYNC_CONFLICT", error: message, reference }, { status: 409 });
}

export async function POST(req: Request) {
  const parsed: unknown = await req.json().catch(() => null);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return Response.json({ ok: false, error: "Request body must be a JSON object." }, { status: 400 });
  }
  const body = parsed as Record<string, unknown>;
  const clientId = String(body.clientId ?? "").trim();
  if (!clientId) return Response.json({ ok: false, error: "clientId required for idempotent sync" }, { status: 400 });
  const requestHash = payloadFingerprint({ ...body, clientId });
  const lockKey = `ballotwatch-sync:${clientId}`;
  try {
    const locationShared = parseBoolean(body.locationShared, "locationShared");
    const capturedOffline = parseBoolean(body.capturedOffline, "capturedOffline");
    const occurredAt = parseOccurredAt(body.occurredAt);
    const result = await db.transaction(async (tx) => {
      // Use the same lock as result submissions to prevent cross-endpoint races.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`);
      const [existingSync] = await tx.select().from(syncQueue).where(eq(syncQueue.clientId, clientId)).limit(1);
      if (existingSync) {
        const reference = storedReference(existingSync.payload);
        const [existing] = reference
          ? await tx.select().from(incidentReports).where(eq(incidentReports.reference, reference)).limit(1)
          : [];
        if (existingSync.payload.kind !== "incident" || !existing || storedRequestHash(existingSync.payload) !== requestHash) {
          throw new SyncConflictError(existing?.reference ?? reference);
        }
        return { duplicate: true as const, existing };
      }

      const reference = `BW-INC-${randomUUID()}`;
      const [created] = await tx.insert(incidentReports).values({
        reference,
        pollingUnitId: body.pollingUnitId ? String(body.pollingUnitId) : null,
        category: String(body.category ?? "Other observation"),
        severity: String(body.severity ?? "medium"),
        description: String(body.description ?? "No description provided."),
        status: "reported",
        locationShared,
        occurredAt,
      }).returning();
      await tx.insert(incidentUpdates).values({ incidentId: created.id, actor: "Incident Desk", status: "reported", note: "Report received. Awaiting acknowledgement by authorised incident management personnel.", createdAt: new Date() });
      await tx.insert(notifications).values({ channel: "in_app", title: "New incident report", body: `${reference} · ${created.category} recorded and classified.`, category: "incident", recipient: "situation_room_manager" });
      await tx.insert(syncQueue).values({
        clientId,
        payload: { kind: "incident", reference, requestHash },
        status: "synced",
        attempts: 1,
      });
      return { duplicate: false as const, created };
    });

    if (result.duplicate) {
      return Response.json({ ok: true, duplicate: true, reference: result.existing.reference, id: result.existing.id, message: "Client incident already acknowledged; duplicate prevented." });
    }

    const created = result.created;
    await appendAudit({ actor: String(body.actor ?? "Field agent"), action: "INCIDENT_REPORTED", entityType: "incident", entityId: created.reference, detail: `Category ${created.category}, severity ${created.severity}. Transmitted=${!capturedOffline}.` });
    return Response.json({ ok: true, duplicate: false, reference: created.reference, id: created.id, status: created.status });
  } catch (error) {
    if (error instanceof SyncConflictError) return conflictResponse(error.reference, error.message);
    if (error instanceof IncidentValidationError) return Response.json({ ok: false, error: error.message }, { status: 400 });

    if (isUniqueViolation(error)) {
      const [existingSync] = await db.select().from(syncQueue).where(eq(syncQueue.clientId, clientId)).limit(1);
      const reference = storedReference(existingSync?.payload);
      const [existing] = reference
        ? await db.select().from(incidentReports).where(eq(incidentReports.reference, reference)).limit(1)
        : [];
      if (existingSync && existing && existingSync.payload.kind === "incident" && storedRequestHash(existingSync.payload) === requestHash) {
        return Response.json({ ok: true, duplicate: true, reference: existing.reference, id: existing.id, message: "Client incident already acknowledged; duplicate prevented." });
      }
      if (existingSync || existing) {
        return conflictResponse(existing?.reference ?? reference, "Sync conflict: this clientId was already used for a different payload or an unverifiable legacy record.");
      }
    }

    throw error;
  }
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const role = await currentRole();
  if (role === "field_agent" || role === "auditor") return Response.json({ ok: false, error: "This role has read-only incident access." }, { status: 403 });
  const status = String(body.status ?? "");
  if (!STATUSES.includes(status)) return Response.json({ ok: false, error: "Invalid status" }, { status: 400 });
  const [incident] = await db.select().from(incidentReports).where(eq(incidentReports.id, String(body.id))).limit(1);
  if (!incident) return Response.json({ ok: false, error: "Incident not found" }, { status: 404 });
  const actor = String(body.actor ?? "Situation Room Operator");
  await db.update(incidentReports).set({ status, assignedOfficer: status === "reported" ? incident.assignedOfficer : actor, resolvedAt: status === "resolved" ? new Date() : null }).where(eq(incidentReports.id, incident.id));
  await db.insert(incidentUpdates).values({ incidentId: incident.id, actor, status, note: String(body.note ?? `Status updated to ${status.replaceAll("_", " ")}.`) });
  await appendAudit({ actor, action: `INCIDENT_${status.toUpperCase()}`, entityType: "incident", entityId: incident.reference, detail: `Incident status changed from ${incident.status} to ${status}. Response history appended.` });
  return Response.json({ ok: true, status });
}
