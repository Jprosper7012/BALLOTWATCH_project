import { createDecipheriv, createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { mobileSessions, users } from "@/db/schema";

const scrypt = promisify(scryptCallback);
const SESSION_HOURS = 8;
export type MobileIdentity = { id: string; name: string; email: string };

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, encoded: string) {
  const [kind, saltHex, hashHex] = encoded.split("$");
  if (kind !== "scrypt" || !/^[a-f0-9]{32}$/i.test(saltHex ?? "") || !/^[a-f0-9]{128}$/i.test(hashHex ?? "")) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = (await scrypt(password, Buffer.from(saltHex, "hex"), expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function tokenDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function decryptMfaSecret(encoded: string) {
  const encryptionKey = process.env.MOBILE_MFA_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(encryptionKey)) throw new Error("MOBILE_MFA_ENCRYPTION_KEY must be a 32-byte hex key");
  const [ivHex, tagHex, ciphertextHex] = encoded.split(".");
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(encryptionKey, "hex"), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextHex, "hex")), decipher.final()]).toString("utf8");
}

function decodeBase32(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.toUpperCase().replace(/=+$/, "")) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error("Invalid MFA secret");
    bits += value.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function verifiedTotpStep(code: string, encryptedSecret: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = decodeBase32(decryptMfaSecret(encryptedSecret));
  const counter = Math.floor(now / 30_000);
  for (const step of [-1, 0, 1]) {
    if (counter + step < 0) continue;
    const moving = Buffer.alloc(8);
    moving.writeBigUInt64BE(BigInt(counter + step));
    const digest = createHmac("sha1", secret).update(moving).digest();
    const offset = digest[digest.length - 1] & 0x0f;
    const binary = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
    const expected = String(binary).padStart(6, "0");
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) return counter + step;
  }
  return null;
}

export function verifyTotp(code: string, encryptedSecret: string, now = Date.now()) {
  return verifiedTotpStep(code, encryptedSecret, now) !== null;
}

export async function createMobileSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
  await db.insert(mobileSessions).values({ tokenHash: tokenDigest(token), userId, expiresAt });
  return { token, expiresAt };
}

export async function mobileIdentityFromRequest(req: Request): Promise<MobileIdentity | null> {
  const authorization = req.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{32,})$/.exec(authorization);
  if (!match) return null;
  const [row] = await db.select({ id: users.id, name: users.name, email: users.email })
    .from(mobileSessions).innerJoin(users, eq(users.id, mobileSessions.userId))
    .where(and(eq(mobileSessions.tokenHash, tokenDigest(match[1])), isNull(mobileSessions.revokedAt), gt(mobileSessions.expiresAt, new Date()), eq(users.roleId, "field_agent"), eq(users.status, "active"))).limit(1);
  return row ?? null;
}

export async function requireMobileIdentity(req: Request) {
  const identity = await mobileIdentityFromRequest(req);
  if (!identity) throw new Error("UNAUTHENTICATED");
  return identity;
}
