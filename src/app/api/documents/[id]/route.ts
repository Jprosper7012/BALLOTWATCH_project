import { Storage } from "@google-cloud/storage";
import { and, eq } from "drizzle-orm";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import { agentAssignments, pollingUnits, resultDocuments, resultSubmissions } from "@/db/schema";
import { principal, securityAudit } from "../../../../../auth-security/security";
import { permits, SecurityError, errorResponse } from "../../../../../auth-security/policy";
import { hasScope, inScope } from "../../../../../auth-security/scope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowedTypes = new Set(["image/jpeg", "image/png", "application/pdf"]);

async function loadOriginal(storagePath: string) {
  const bucket = process.env.GCS_BUCKET;
  if (bucket && (storagePath.startsWith("gs://" + bucket + "/") || storagePath.startsWith("field-results/"))) {
    const key = storagePath.startsWith("gs://") ? storagePath.slice(("gs://" + bucket + "/").length) : storagePath;
    if (!/^(web-results\/[0-9a-f-]{36}\.(jpg|png|pdf)|field-results\/[0-9a-f-]{36}\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}\.jpg)$/i.test(key))
      throw new SecurityError(404, "Original document unavailable.");
    const file = new Storage().bucket(bucket).file(key);
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size);
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES)
      throw new SecurityError(404, "Original document unavailable.");
    if (!metadata.generation) throw new SecurityError(409, "Document generation unavailable.");
    const pinned = new Storage().bucket(bucket).file(key, { generation: metadata.generation });
    const [bytes] = await pinned.download({ validation: "crc32c" });
    if (bytes.length !== size) throw new SecurityError(409, "Document changed during retrieval.");
    return bytes;
  }
  if (process.env.NODE_ENV !== "production" && /^storage\/result-documents\/[0-9a-f-]{36}\.(jpg|png|pdf)$/i.test(storagePath)) {
    const filename = path.join(process.cwd(), storagePath);
    const info = await stat(filename);
    if (!info.isFile() || info.size < 1 || info.size > MAX_BYTES)
      throw new SecurityError(404, "Original document unavailable.");
    return readFile(filename);
  }
  throw new SecurityError(404, "Original document unavailable.");
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const p = await principal();
    if (!p) throw new SecurityError(401, "Sign in required.");
    if (!hasScope(p) || (!permits(p.role, "read") && p.role !== "field_agent"))
      throw new SecurityError(403, "Permission denied.");
    const { id } = await context.params;
    if (!UUID.test(id)) throw new SecurityError(404, "Document not found.");
    const [row] = await db.select({
      document: resultDocuments, submission: resultSubmissions, unit: pollingUnits,
    }).from(resultDocuments)
      .innerJoin(resultSubmissions, eq(resultDocuments.submissionId, resultSubmissions.id))
      .innerJoin(pollingUnits, eq(resultSubmissions.pollingUnitId, pollingUnits.id))
      .where(eq(resultDocuments.id, id)).limit(1);
    if (!row) throw new SecurityError(404, "Document not found.");
    if (!inScope(p, row.unit)) throw new SecurityError(403, "Outside assigned area.");
    if (p.role === "field_agent") {
      const [assignment] = await db.select().from(agentAssignments).where(and(
        eq(agentAssignments.userId, p.id),
        eq(agentAssignments.pollingUnitId, row.unit.id),
        eq(agentAssignments.electionId, row.submission.electionId),
        eq(agentAssignments.status, "active"),
      )).limit(1);
      if (row.submission.agentId !== p.id || !assignment)
        throw new SecurityError(403, "Document is outside your assignment.");
    }
    if (!allowedTypes.has(row.document.mimeType))
      throw new SecurityError(404, "Unsupported document type.");
    const bytes = await loadOriginal(row.document.storagePath);
    await db.transaction(tx => securityAudit(tx, p.id, "DOCUMENT_DOWNLOADED", id));
    const extension = row.document.mimeType === "image/jpeg" ? "jpg" : row.document.mimeType === "image/png" ? "png" : "pdf";
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": row.document.mimeType,
      "Content-Disposition": 'attachment; filename="result-' + id + "." + extension + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return errorResponse(error); }
}
