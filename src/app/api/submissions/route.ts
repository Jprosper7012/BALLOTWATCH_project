import { and, eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { agentAssignments, resultSubmissions, resultEntries, resultDocuments, ocrExtractions, gpsObservations, pollingUnits, syncQueue, notifications } from "@/db/schema";
import { appendAudit } from "@/lib/audit";
import { mobileIdentityFromRequest } from "@/lib/mobile-auth";
import { verifyResultSheet } from "@/lib/mobile-storage";

function distanceM(aLat: number, aLon: number, bLat: number, bLon: number) {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export async function GET() {
  const rows = await db.select().from(resultSubmissions);
  return Response.json({ ok: true, count: rows.length });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const mobileMode = req.headers.get("x-ballotwatch-mobile") === "1";
  const agent = await mobileIdentityFromRequest(req);
  if ((mobileMode || process.env.NODE_ENV === "production") && !agent) return Response.json({ ok: false, error: "Authenticated field-agent session required." }, { status: 401 });
  const clientId = String(body.clientId ?? "");
  if (!clientId || clientId.length > 128) return Response.json({ ok: false, error: "A valid clientId is required for idempotent sync." }, { status: 400 });
  const [existing] = await db.select().from(syncQueue).where(eq(syncQueue.clientId, clientId)).limit(1);
  if (existing) {
    const prior = await db.select().from(resultSubmissions).where(eq(resultSubmissions.clientId, clientId)).limit(1);
    return Response.json({ ok: true, duplicate: true, reference: prior[0]?.reference ?? null, message: "Client submission already acknowledged; duplicate prevented." });
  }
  const pollingUnitId = String(body.pollingUnitId ?? "");
  const observations = String(body.observations ?? "");
  if (observations.length > 4000) return Response.json({ ok: false, error: "Observations are too long." }, { status: 400 });
  if (agent) {
    const [assignment] = await db.select({ id: agentAssignments.id }).from(agentAssignments).where(and(eq(agentAssignments.userId, agent.id), eq(agentAssignments.pollingUnitId, pollingUnitId), eq(agentAssignments.status, "active"))).limit(1);
    if (!assignment) return Response.json({ ok: false, error: "This polling unit is not assigned to your account." }, { status: 403 });
  }
  const [pu] = await db.select().from(pollingUnits).where(eq(pollingUnits.id, pollingUnitId)).limit(1);
  if (!pu) return Response.json({ ok: false, error: "Unknown polling unit" }, { status: 400 });
  const votes: Record<string, number> = body.votes && typeof body.votes === "object" ? body.votes : {};
  if (agent && ["APC", "PDP", "LP", "NNPP"].some((party) => votes[party] != null && (!Number.isFinite(Number(votes[party])) || Number(votes[party]) < 0 || Number(votes[party]) > 100_000_000))) return Response.json({ ok: false, error: "Vote entries must be nonnegative numbers." }, { status: 400 });
  if (agent && [body.totalValidVotes, body.rejectedVotes, body.accreditation].some((value) => value != null && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100_000_000))) return Response.json({ ok: false, error: "Vote totals must be nonnegative numbers." }, { status: 400 });
  if (agent && ((body.latitude == null) !== (body.longitude == null) || (body.latitude != null && (!Number.isFinite(Number(body.latitude)) || Math.abs(Number(body.latitude)) > 90 || !Number.isFinite(Number(body.longitude)) || Math.abs(Number(body.longitude)) > 180)))) return Response.json({ ok: false, error: "GPS coordinates are invalid." }, { status: 400 });
  const partyVotes = ["APC", "PDP", "LP", "NNPP"].map((p) => ({ party: p, votes: Math.max(0, Math.round(Number(votes[p] ?? 0))) }));
  const computed = partyVotes.reduce((a, b) => a + b.votes, 0);
  const declaredValid = body.totalValidVotes != null ? Math.max(0, Math.round(Number(body.totalValidVotes))) : computed;
  const rejected = Math.max(0, Math.round(Number(body.rejectedVotes ?? 0)));
  const accreditation = Math.max(0, Math.round(Number(body.accreditation ?? declaredValid + rejected)));
  const uploadedDocument = agent && body.documentPath ? await verifyResultSheet(String(body.documentPath), agent.id, pollingUnitId) : null;
  if (agent && body.documentAttached && !uploadedDocument) return Response.json({ ok: false, error: "Uploaded result sheet is missing or invalid." }, { status: 400 });
  const doc = agent ? Boolean(uploadedDocument) : Boolean(body.documentAttached);
  const reference = `BW-SUB-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const submittedAt = body.submittedAt ? new Date(String(body.submittedAt)) : new Date();
  if (!Number.isFinite(submittedAt.getTime()) || submittedAt.getTime() > Date.now() + 60 * 60_000) return Response.json({ ok: false, error: "Submission time is invalid." }, { status: 400 });
  const [created] = await db.insert(resultSubmissions).values({
    reference,
    electionId: "sim-2026",
    pollingUnitId,
    agentId: agent?.id ?? (body.agentId ? String(body.agentId) : null),
    status: doc ? "awaiting_verification" : "processing",
    accreditation,
    totalValidVotes: declaredValid,
    rejectedVotes: rejected,
    totalVotesCast: declaredValid + rejected,
    observations,
    source: String(body.source ?? "mobile"),
    syncStatus: Boolean(body.capturedOffline) ? "offline_synced" : "synced",
    clientId,
    documentAttached: doc,
    submittedAt,
  }).returning();
  await db.insert(resultEntries).values(partyVotes.map((p) => ({ submissionId: created.id, partyId: p.party, votes: p.votes, extractedVotes: doc ? p.votes : null, confidence: doc ? 0.93 : null })));
  if (doc) {
    const [document] = await db.insert(resultDocuments).values({
      submissionId: created.id,
      fileName: uploadedDocument?.path.split("/").at(-1) ?? `EC8A_${pu.code.replaceAll("/", "-")}.jpg`,
      mimeType: "image/jpeg",
      fileSize: uploadedDocument?.size ?? 1_240_000,
      quality: "good",
      templateId: "EC8A",
      storagePath: uploadedDocument?.path ?? `sim-2026/documents/${reference}.jpg`,
      uploadedAt: submittedAt,
    }).returning();
    await db.insert(ocrExtractions).values({ documentId: document.id, submissionId: created.id, engine: "Hybrid OCR + Vision", confidence: 0.93, extractedData: Object.fromEntries(partyVotes.map((p) => [p.party, p.votes])), status: "completed", processedAt: new Date() });
  }
  if (body.latitude != null && body.longitude != null) {
    const lat = Number(body.latitude), lon = Number(body.longitude);
    const accuracy = Number(body.accuracyM ?? 12);
    const dist = distanceM(lat, lon, pu.latitude, pu.longitude);
    await db.insert(gpsObservations).values({
      submissionId: created.id, latitude: lat, longitude: lon, accuracyM: accuracy, distanceM: Math.round(dist),
      permissionStatus: "granted",
      verificationStatus: accuracy > 50 ? "low_accuracy" : dist > 250 ? "outside_boundary" : "within_boundary",
      deviceId: String(body.deviceId ?? "MOB-FIELD-01"), observedAt: submittedAt,
    });
  }
  await db.insert(syncQueue).values({ clientId, payload: { reference, capturedOffline: Boolean(body.capturedOffline), document: doc }, status: "synced", attempts: 1 });
  await db.insert(notifications).values({ channel: "in_app", title: "Submission received", body: `${reference} from ${pu.name} acknowledged by the server.`, category: "submission", recipient: "all" });
  await appendAudit({ actor: agent?.name ?? String(body.agentName ?? "Field agent"), action: "RESULT_SUBMITTED", entityType: "submission", entityId: reference, detail: `Original figures received for ${pu.code} via ${created.source}${body.capturedOffline ? " (offline queue sync)" : ""}. Original record immutable.` });
  return Response.json({ ok: true, duplicate: false, reference, id: created.id, status: created.status, reconciles: computed === declaredValid });
}
