import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { resultDocuments, resultSubmissions } from "@/db/schema";
import { appendAudit } from "@/lib/audit";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

function detectFileType(buffer: Buffer): {
  mimeType: string;
  extension: string;
} | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mimeType: "image/jpeg", extension: ".jpg" };
  }

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) {
    return { mimeType: "image/png", extension: ".png" };
  }

  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mimeType: "application/pdf", extension: ".pdf" };
  }

  return null;
}

export async function POST(req: Request) {
  let savedPath: string | null = null;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const submissionId = String(formData.get("submissionId") ?? "");

    if (!(file instanceof File)) {
      return Response.json(
        { ok: false, error: "A document file is required." },
        { status: 400 }
      );
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        submissionId
      )
    ) {
      return Response.json(
        { ok: false, error: "A valid submission ID is required." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return Response.json(
        { ok: false, error: "File must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const [submission] = await db
      .select()
      .from(resultSubmissions)
      .where(eq(resultSubmissions.id, submissionId))
      .limit(1);

    if (!submission) {
      return Response.json(
        { ok: false, error: "Submission not found." },
        { status: 404 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectFileType(buffer);

    if (!detected) {
      return Response.json(
        { ok: false, error: "Only genuine JPEG, PNG and PDF files are accepted." },
        { status: 415 }
      );
    }

    const originalName = path.basename(file.name).replace(/[\r\n]/g, "").slice(0, 180);
    const storedName = `${randomUUID()}${detected.extension}`;

    const storageDirectory = path.join(
      process.cwd(),
      "storage",
      "result-documents"
    );

    await mkdir(storageDirectory, { recursive: true });

    savedPath = path.join(storageDirectory, storedName);

    await writeFile(savedPath, buffer, { flag: "wx" });

    try {
      const [document] = await db
        .insert(resultDocuments)
        .values({
          submissionId,
          fileName: originalName || storedName,
          mimeType: detected.mimeType,
          fileSize: buffer.length,
          quality: "pending_review",
          templateId: "EC8A",
          storagePath: path.posix.join(
            "storage",
            "result-documents",
            storedName
          ),
          uploadedAt: new Date(),
        })
        .returning();

      await appendAudit({
        actor: "Local document upload",
        action: "DOCUMENT_UPLOADED",
        entityType: "document",
        entityId: document.id,
        detail: `Document uploaded for submission ${submission.reference}. File type: ${detected.mimeType}.`,
      });

      return Response.json(
        {
          ok: true,
          document: {
            id: document.id,
            submissionId: document.submissionId,
            fileName: document.fileName,
            mimeType: document.mimeType,
            fileSize: document.fileSize,
            quality: document.quality,
          },
          message: "Document stored successfully.",
        },
        { status: 201 }
      );
    } catch (error) {
      await unlink(savedPath).catch(() => {});
      savedPath = null;
      throw error;
    }
  } catch (error) {
    console.error("Document upload failed:", error);

    return Response.json(
      { ok: false, error: "Document upload failed. Check the server logs." },
      { status: 500 }
    );
  }
}
