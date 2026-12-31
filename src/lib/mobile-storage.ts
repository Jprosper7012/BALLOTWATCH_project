import { Storage } from "@google-cloud/storage";

const bucketName = process.env.GCS_BUCKET;
const storage = new Storage();
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export async function createResultSheetUpload(userId: string, unitId: string) {
  if (!bucketName) throw new Error("GCS_BUCKET is not configured");
  const path = `field-results/${userId}/${unitId}/${crypto.randomUUID()}.jpg`;
  const [uploadUrl] = await storage.bucket(bucketName).file(path).getSignedUrl({
    version: "v4",
    action: "write",
    expires: Date.now() + 10 * 60 * 1000,
    contentType: "image/jpeg",
    extensionHeaders: { "x-goog-if-generation-match": "0" },
  });
  return { path, uploadUrl, uploadHeaders: { "Content-Type": "image/jpeg", "x-goog-if-generation-match": "0" } };
}

export async function verifyResultSheet(path: string, userId: string, unitId: string) {
  const prefix = `field-results/${userId}/${unitId}/`;
  if (!bucketName || !path.startsWith(prefix) || !path.endsWith(".jpg")) return null;
  try {
    const [metadata] = await storage.bucket(bucketName).file(path).getMetadata();
    const size = Number(metadata.size ?? 0);
    if (metadata.contentType !== "image/jpeg" || size < 3 || size > MAX_IMAGE_BYTES) return null;
    const generation = String(metadata.generation ?? "");
    if (!generation) return null;
    const [prefix] = await storage.bucket(bucketName).file(path, { generation }).download({ start: 0, end: 2 });
    if (prefix.length !== 3 || prefix[0] !== 0xff || prefix[1] !== 0xd8 || prefix[2] !== 0xff) return null;
    return { path, size };
  } catch {
    return null;
  }
}
