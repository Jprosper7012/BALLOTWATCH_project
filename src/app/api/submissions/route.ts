import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  resultSubmissions,
  resultEntries,
  resultDocuments,
  ocrExtractions,
  gpsObservations,
  pollingUnits,
  syncQueue,
  notifications,
  parties as partyTable,
} from "@/db/schema";
import { appendAudit } from "@/lib/audit";
import { SyncConflictError, isUniqueViolation, payloadFingerprint, storedReference as getStoredReference, storedRequestHash } from "@/lib/sync";

class SubmissionValidationError extends Error {}

function parseNonNegativeInteger(value: unknown, field: string): number {
  if (value === undefined) return 0;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new SubmissionValidationError(`${field} must be a non-negative integer.`);
  }
  return value;
}

function parseOptionalNonNegativeInteger(value: unknown, field: string): number | null {
  if (value === undefined) return null;
  return parseNonNegativeInteger(value, field);
}

function parseBoolean(value: unknown, field: string): boolean {
  if (value === undefined) return false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  throw new SubmissionValidationError(`${field} must be a boolean.`);
}

function parseDate(value: unknown): Date {
  if (value === undefined || value === null || value === "") return new Date();
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    throw new SubmissionValidationError("submittedAt must be a valid date.");
  }
  return parsed;
}

function parseCoordinate(value: unknown, field: string, min: number, max: number): number | null {
  if (value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new SubmissionValidationError(`${field} must be a number between ${min} and ${max}.`);
  }
  return value;
}

function parseAccuracy(value: unknown): number | null {
  if (value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new SubmissionValidationError("accuracyM must be a non-negative number.");
  }
  return value;
}

function distanceM(aLat: number, aLon: number, bLat: number, bLon: number) {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export async function GET() {
  const rows = await db.select().from(resultSubmissions);
  return Response.json({ ok: true, count: rows.length });
}

export async function POST(req: Request) {
  const parsed: unknown = await req.json().catch(() => null);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return Response.json({ ok: false, error: "Request body must be a JSON object." }, { status: 400 });
  }
  const body = parsed as Record<string, unknown>;
  const clientId = String(body.clientId ?? "").trim();
  if (!clientId) {
    return Response.json({ ok: false, error: "clientId required for idempotent sync" }, { status: 400 });
  }
  const requestHash = payloadFingerprint({ ...body, clientId });
  const lockKey = `ballotwatch-sync:${clientId}`;

  try {
    const result = await db.transaction(async (tx) => {
      // Serialize result and incident retries for the same idempotency key.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`);
      const [existing] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.clientId, clientId)).limit(1);
      const [existingSync] = await tx.select().from(syncQueue).where(eq(syncQueue.clientId, clientId)).limit(1);
      if (existing || existingSync) {
        const storedHash = storedRequestHash(existingSync?.payload);
        const storedReference = getStoredReference(existingSync?.payload);
        const storedKind = existingSync?.payload.kind;
        if (!existing || !existingSync || storedKind === "incident" || storedHash !== requestHash || (storedReference && storedReference !== existing.reference)) {
          throw new SyncConflictError(existing?.reference ?? storedReference);
        }
        return { duplicate: true as const, existing };
      }

      const pollingUnitId = String(body.pollingUnitId ?? "").trim();
      const [pu] = await tx.select().from(pollingUnits).where(eq(pollingUnits.id, pollingUnitId)).limit(1);
      if (!pu) {
        throw new SubmissionValidationError("Unknown polling unit");
      }

      const partyRows = await tx.select().from(partyTable);
      const rawVotes = body.votes;
      if (rawVotes === undefined || rawVotes === null || typeof rawVotes !== "object" || Array.isArray(rawVotes)) {
        throw new SubmissionValidationError("votes must be an object keyed by party ID.");
      }
      const votes = rawVotes as Record<string, unknown>;
      const partyIds = new Set(partyRows.map((party) => party.id));
      const unknownParties = Object.keys(votes).filter((id) => !partyIds.has(id));
      if (unknownParties.length) {
        throw new SubmissionValidationError(`Unknown party ID(s): ${unknownParties.join(", ")}`);
      }

      const partyVotes = partyRows.map((party) => ({
        party: party.id,
        votes: parseNonNegativeInteger(votes[party.id], `${party.id} votes`),
      }));
      const computedValid = partyVotes.reduce((sum, entry) => sum + entry.votes, 0);

      const declaredValid = parseOptionalNonNegativeInteger(body.totalValidVotes, "totalValidVotes") ?? computedValid;
      if (declaredValid !== computedValid) {
        throw new SubmissionValidationError(`Party totals (${computedValid}) do not reconcile with total valid votes (${declaredValid}).`);
      }

      const rejected = parseNonNegativeInteger(body.rejectedVotes, "rejectedVotes");
      const totalCast = declaredValid + rejected;
      const declaredCast = parseOptionalNonNegativeInteger(body.totalVotesCast, "totalVotesCast");
      if (declaredCast !== null && declaredCast !== totalCast) {
        throw new SubmissionValidationError(`Valid + rejected votes (${totalCast}) do not equal total votes cast (${declaredCast}).`);
      }

      const accreditation = parseOptionalNonNegativeInteger(body.accreditation, "accreditation") ?? totalCast;
      if (totalCast > pu.registeredVoters) {
        throw new SubmissionValidationError(`Over-voting detected: total votes cast (${totalCast}) exceeds registered voters (${pu.registeredVoters}).`);
      }
      if (accreditation < totalCast) {
        throw new SubmissionValidationError(`Accreditation figure (${accreditation}) is lower than total votes cast (${totalCast}).`);
      }
      if (accreditation > pu.registeredVoters) {
        throw new SubmissionValidationError(`Accreditation figure (${accreditation}) exceeds registered voters (${pu.registeredVoters}).`);
      }

      const latitude = parseCoordinate(body.latitude, "latitude", -90, 90);
      const longitude = parseCoordinate(body.longitude, "longitude", -180, 180);
      if ((latitude === null) !== (longitude === null)) {
        throw new SubmissionValidationError("latitude and longitude must be provided together.");
      }
      const accuracy = parseAccuracy(body.accuracyM);
      const documentAttached = parseBoolean(body.documentAttached, "documentAttached");
      const capturedOffline = parseBoolean(body.capturedOffline, "capturedOffline");
      const submittedAt = parseDate(body.submittedAt);
      const reference = `BW-SUB-${randomUUID()}`;

      const [created] = await tx.insert(resultSubmissions).values({
        reference,
        electionId: "sim-2026",
        pollingUnitId,
        agentId: body.agentId ? String(body.agentId) : null,
        status: documentAttached ? "awaiting_verification" : "processing",
        accreditation,
        totalValidVotes: declaredValid,
        rejectedVotes: rejected,
        totalVotesCast: totalCast,
        observations: String(body.observations ?? ""),
        source: String(body.source ?? "mobile"),
        syncStatus: capturedOffline ? "offline_synced" : "synced",
        clientId,
        documentAttached,
        submittedAt,
      }).returning();

      await tx.insert(resultEntries).values(partyVotes.map((entry) => ({
        submissionId: created.id,
        partyId: entry.party,
        votes: entry.votes,
        // Demonstration extraction values; real OCR integration is a later task.
        extractedVotes: documentAttached ? entry.votes : null,
        confidence: documentAttached ? 0.93 : null,
      })));

      if (documentAttached) {
        // Demonstration document metadata; real object storage is a later task.
        const [document] = await tx.insert(resultDocuments).values({
          submissionId: created.id,
          fileName: `EC8A_${pu.code.replaceAll("/", "-")}.jpg`,
          mimeType: "image/jpeg",
          fileSize: 1_240_000,
          quality: "good",
          templateId: "EC8A",
          storagePath: `sim-2026/documents/${reference}.jpg`,
          uploadedAt: submittedAt,
        }).returning();
        await tx.insert(ocrExtractions).values({
          documentId: document.id,
          submissionId: created.id,
          engine: "Hybrid OCR + Vision",
          confidence: 0.93,
          extractedData: Object.fromEntries(partyVotes.map((entry) => [entry.party, entry.votes])),
          status: "completed",
          processedAt: new Date(),
        });
      }

      if (latitude !== null && longitude !== null) {
        const dist = distanceM(latitude, longitude, pu.latitude, pu.longitude);
        await tx.insert(gpsObservations).values({
          submissionId: created.id,
          latitude,
          longitude,
          accuracyM: accuracy ?? 12,
          distanceM: Math.round(dist),
          permissionStatus: "granted",
          verificationStatus: (accuracy ?? 12) > 50 ? "low_accuracy" : dist > 250 ? "outside_boundary" : "within_boundary",
          deviceId: String(body.deviceId ?? "MOB-FIELD-01"),
          observedAt: submittedAt,
        });
      }

      await tx.insert(syncQueue).values({
        clientId,
        payload: { kind: "result", reference, capturedOffline, document: documentAttached, requestHash },
        status: "synced",
        attempts: 1,
      });
      await tx.insert(notifications).values({
        channel: "in_app",
        title: "Submission received",
        body: `${reference} from ${pu.name} acknowledged by the server.`,
        category: "submission",
        recipient: "all",
      });

      return { duplicate: false as const, created };
    });

    if (result.duplicate) {
      return Response.json({
        ok: true,
        duplicate: true,
        reference: result.existing.reference,
        id: result.existing.id,
        status: result.existing.status,
        message: "Client submission already acknowledged; duplicate prevented.",
      });
    }

    const created = result.created;
    await appendAudit({
      actor: String(body.agentName ?? "Field agent"),
      action: "RESULT_SUBMITTED",
      entityType: "submission",
      entityId: created.reference,
      detail: `Original figures received for ${created.pollingUnitId} via ${created.source}${parseBoolean(body.capturedOffline, "capturedOffline") ? " (offline queue sync)" : ""}. Original record immutable.`,
    });

    return Response.json({
      ok: true,
      duplicate: false,
      reference: created.reference,
      id: created.id,
      status: created.status,
      reconciles: true,
    });
  } catch (error) {
    if (error instanceof SyncConflictError) {
      return Response.json({
        ok: false,
        conflict: true,
        code: "SYNC_CONFLICT",
        error: error.message,
        reference: error.reference,
      }, { status: 409 });
    }
    if (error instanceof SubmissionValidationError) {
      return Response.json({ ok: false, error: error.message }, { status: 400 });
    }

    if (isUniqueViolation(error)) {
      const [existing] = await db.select().from(resultSubmissions).where(eq(resultSubmissions.clientId, clientId)).limit(1);
      const [existingSync] = await db.select().from(syncQueue).where(eq(syncQueue.clientId, clientId)).limit(1);
      const storedHash = storedRequestHash(existingSync?.payload);
      const storedReference = getStoredReference(existingSync?.payload);
      const storedKind = existingSync?.payload.kind;
      if (existing && existingSync && storedKind !== "incident" && storedHash === requestHash && (!storedReference || storedReference === existing.reference)) {
        return Response.json({
          ok: true,
          duplicate: true,
          reference: existing.reference,
          id: existing.id,
          status: existing.status,
          message: "Client submission already acknowledged; duplicate prevented.",
        });
      }
      if (existing || existingSync) {
        return Response.json({
          ok: false,
          conflict: true,
          code: "SYNC_CONFLICT",
          error: "Sync conflict: this clientId was already used for a different payload or an unverifiable legacy record.",
          reference: existing?.reference ?? storedReference,
        }, { status: 409 });
      }
    }

    throw error;
  }
}
