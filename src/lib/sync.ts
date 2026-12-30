import { createHash } from "node:crypto";

export class SyncConflictError extends Error {
  constructor(public reference: string | null) {
    super("Sync conflict: this clientId was already used for a different payload.");
    this.name = "SyncConflictError";
  }
}

export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, canonicalize(record[key])]));
  }
  return value;
}

export function payloadFingerprint(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonicalize(body)) ?? "").digest("hex");
}

export function isUniqueViolation(error: unknown, seen = new Set<unknown>()): boolean {
  if (typeof error !== "object" || error === null || seen.has(error)) return false;
  seen.add(error);
  const record = error as { code?: unknown; cause?: unknown };
  return record.code === "23505" || isUniqueViolation(record.cause, seen);
}

export function storedRequestHash(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = (payload as Record<string, unknown>).requestHash;
  return typeof value === "string" ? value : null;
}

export function storedReference(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = (payload as Record<string, unknown>).reference;
  return typeof value === "string" ? value : null;
}
