import { and, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { agentAssignments, incidentReports, incidentUpdates, notifications } from "@/db/schema";
import { appendAudit, currentRole } from "@/lib/audit";
import { mobileIdentityFromRequest } from "@/lib/mobile-auth";

const STATUSES = ["reported", "acknowledged", "under_review", "resolved"];
const CATEGORIES = ["Material irregularity", "Polling disruption", "Intimidation", "Violence", "Result sheet irregularity", "Accreditation irregularity", "Communication failure", "Other observation"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const mobileMode = req.headers.get("x-ballotwatch-mobile") === "1";
  const agent = await mobileIdentityFromRequest(req);
  if ((mobileMode || process.env.NODE_ENV === "production") && !agent) return Response.json({ ok: false, error: "Authenticated field-agent session required." }, { status: 401 });
  const unitId = body.pollingUnitId ? String(body.pollingUnitId) : "";
  const clientId = body.clientId ? String(body.clientId) : null;
  if (agent && (!unitId || !clientId)) return Response.json({ ok: false, error: "Polling unit and client ID are required." }, { status: 400 });
  const category = String(body.category ?? "Other observation");
  const severity = String(body.severity ?? "medium");
  const description = String(body.description ?? "No description provided.").trim();
  if (!CATEGORIES.includes(category) || !["low", "medium", "high", "critical"].includes(severity) || !description || description.length > 4000 || (clientId?.length ?? 0) > 128) return Response.json({ ok: false, error: "Incident details are invalid." }, { status: 400 });
  const latitude = body.latitude == null ? null : Number(body.latitude);
  const longitude = body.longitude == null ? null : Number(body.longitude);
  if (body.locationShared && ((latitude != null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) || (longitude != null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180)))) return Response.json({ ok: false, error: "Incident location is invalid." }, { status: 400 });
  const occurredAt = body.occurredAt ? new Date(String(body.occurredAt)) : new Date();
  if (!Number.isFinite(occurredAt.getTime()) || occurredAt.getTime() > Date.now() + 60 * 60_000) return Response.json({ ok: false, error: "Incident time is invalid." }, { status: 400 });
  if (clientId) {
    const [existing] = await db.select({ reference: incidentReports.reference, id: incidentReports.id }).from(incidentReports).where(eq(incidentReports.clientId, clientId)).limit(1);
    if (existing) return Response.json({ ok: true, duplicate: true, reference: existing.reference, id: existing.id });
  }
  if (agent && unitId) {
    const [assignment] = await db.select({ id: agentAssignments.id }).from(agentAssignments)
      .where(and(eq(agentAssignments.userId, agent.id), eq(agentAssignments.pollingUnitId, unitId), eq(agentAssignments.status, "active"))).limit(1);
    if (!assignment) return Response.json({ ok: false, error: "This polling unit is not assigned to your account." }, { status: 403 });
  }
  const reference = `BW-INC-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const [created] = await db.insert(incidentReports).values({
    reference,
    clientId,
    pollingUnitId: unitId || null,
    agentId: agent?.id ?? null,
    category,
    severity,
    description,
    status: "reported",
    locationShared: Boolean(body.locationShared),
    latitude: body.locationShared ? latitude : null,
    longitude: body.locationShared ? longitude : null,
    occurredAt,
  }).returning();
  await db.insert(incidentUpdates).values({ incidentId: created.id, actor: "Incident Desk", status: "reported", note: "Report received. Awaiting acknowledgement by authorised incident management personnel.", createdAt: new Date() });
  await db.insert(notifications).values({ channel: "in_app", title: "New incident report", body: `${reference} · ${created.category} recorded and classified.`, category: "incident", recipient: "situation_room_manager" });
  await appendAudit({ actor: agent?.name ?? String(body.actor ?? "Field agent"), action: "INCIDENT_REPORTED", entityType: "incident", entityId: reference, detail: `Category ${created.category}, severity ${created.severity}. Transmitted=${!body.capturedOffline}.` });
  return Response.json({ ok: true, reference, id: created.id });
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
