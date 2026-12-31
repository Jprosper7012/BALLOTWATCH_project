import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { Storage } from "@google-cloud/storage";
import { db } from "@/db";
import { resultDocuments, resultSubmissions } from "@/db/schema";
import { protectedRoute } from "../../../../auth-security/guard";
import { readLimitedBody, SecurityError } from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function detectFileType(buffer: Buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return { mimeType: "image/jpeg", extension: ".jpg" };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    return { mimeType: "image/png", extension: ".png" };
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-")
    return { mimeType: "application/pdf", extension: ".pdf" };
  return null;
}

async function storeDocument(buffer: Buffer, extension: string, mimeType: string) {
  const name = randomUUID() + extension;
  const bucket = process.env.GCS_BUCKET;
  if (bucket) {
    const file = new Storage().bucket(bucket).file("web-results/" + name);
    await file.save(buffer, { resumable: false, contentType: mimeType, preconditionOpts: { ifGenerationMatch: 0 } });
    return { path: "gs://" + bucket + "/web-results/" + name, remove: () => file.delete({ ignoreNotFound: true }) };
  }
  if (process.env.NODE_ENV === "production") throw new SecurityError(503, "Document storage is not configured.");
  const dir = path.join(process.cwd(), "storage", "result-documents");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, name);
  await writeFile(file, buffer, { flag: "wx" });
  return { path: "storage/result-documents/" + name, remove: () => unlink(file) };
}

export const POST = protectedRoute("submit", async (req, principal) => {
  const bytes = await readLimitedBody(req, MAX_FILE_SIZE + 65536);
  let form: FormData;
  try {
    form = await new Response(bytes.buffer as ArrayBuffer, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
  } catch { throw new SecurityError(400, "Invalid multipart form."); }
  const file = form.get("file");
  const submissionId = String(form.get("submissionId") ?? "");
  if (!(file instanceof File) || !file.size || file.size > MAX_FILE_SIZE)
    throw new SecurityError(400, "A document between 1 byte and 5 MB is required.");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId))
    throw new SecurityError(400, "A valid submission ID is required.");
  const [submission] = await db.select().from(resultSubmissions).where(eq(resultSubmissions.id, submissionId)).limit(1);
  if (!submission) throw new SecurityError(404, "Submission not found.");
  if (submission.agentId !== principal.id) throw new SecurityError(403, "This submission belongs to another account.");
  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectFileType(buffer);
  if (!detected) throw new SecurityError(415, "Only JPEG, PNG and PDF files are accepted.");
  const stored = await storeDocument(buffer, detected.extension, detected.mimeType);
  try {
    const document = await db.transaction(async tx => {
      const [locked] = await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id, submissionId)).limit(1).for("update");
      if (!locked || locked.agentId !== principal.id || !["processing", "received", "submitted", "awaiting_verification"].includes(locked.status))
        throw new SecurityError(409, "This submission can no longer accept documents.");
      const [doc] = await tx.insert(resultDocuments).values({
        submissionId, fileName: path.basename(file.name).replace(/[\r\n]/g, "").slice(0, 180) || "result" + detected.extension,
        mimeType: detected.mimeType, fileSize: buffer.length, quality: "pending_review", templateId: "EC8A", storagePath: stored.path,
      }).returning();
      await tx.update(resultSubmissions).set({ documentAttached: true, status: "awaiting_verification", updatedAt: new Date() }).where(eq(resultSubmissions.id, submissionId));
      await securityAudit(tx, principal.id, "DOCUMENT_UPLOADED", doc.id);
      return doc;
    });
    return Response.json({ ok: true, document: { id: document.id, submissionId, fileName: document.fileName, mimeType: document.mimeType, fileSize: document.fileSize, quality: document.quality } }, { status: 201 });
  } catch (error) {
    await stored.remove().catch(() => {});
    throw error;
  }
});
