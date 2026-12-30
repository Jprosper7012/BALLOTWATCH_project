import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mobileCredentials, users } from "@/db/schema";
import { createMobileSession, verifyPassword, verifyTotp } from "@/lib/mobile-auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (email.length > 254 || password.length > 1024 || !email || !password) return Response.json({ error: "Email and password are required." }, { status: 400 });
  const [row] = await db.select({ id: users.id, name: users.name, roleId: users.roleId, status: users.status, hash: mobileCredentials.passwordHash, mfa: mobileCredentials.mfaSecretEnc, failed: mobileCredentials.failedAttempts, lockedUntil: mobileCredentials.lockedUntil })
    .from(users).innerJoin(mobileCredentials, eq(users.id, mobileCredentials.userId)).where(eq(users.email, email)).limit(1);
  if (!row || row.roleId !== "field_agent" || row.status !== "active") return Response.json({ error: "Email or password is incorrect." }, { status: 401 });
  if (row.lockedUntil && row.lockedUntil > new Date()) return Response.json({ error: "Account temporarily locked. Contact your coordinator." }, { status: 429 });
  if (!(await verifyPassword(password, row.hash)) || !verifyTotp(String(body.mfaCode ?? ""), row.mfa)) {
    const nextFailures = row.failed + 1;
    await db.update(mobileCredentials).set({ failedAttempts: nextFailures >= 5 ? 0 : nextFailures, lockedUntil: nextFailures >= 5 ? new Date(Date.now() + 15 * 60_000) : null, updatedAt: new Date() }).where(eq(mobileCredentials.userId, row.id));
    return Response.json({ error: "Email or password is incorrect." }, { status: 401 });
  }
  await db.update(mobileCredentials).set({ failedAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(mobileCredentials.userId, row.id));
  const session = await createMobileSession(row.id);
  return Response.json({ ok: true, token: session.token, expiresAt: session.expiresAt.toISOString(), user: { id: row.id, name: row.name } }, { headers: { "Cache-Control": "no-store" } });
}
