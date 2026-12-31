import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { mobileCredentials, mobileSessions, users } from "@/db/schema";
import { tokenDigest, verifyPassword, verifiedTotpStep } from "@/lib/mobile-auth";
import { parseBody, errorResponse, SecurityError } from "../../../../../auth-security/policy";
import { digest, securityAudit } from "../../../../../auth-security/security";

const schema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(1024),
  mfaCode: z.string().regex(/^\d{6}$/),
}).strict();

export async function POST(req: Request) {
  try {
    const body = await parseBody(req, schema);
    const email = body.email.trim().toLowerCase();
    const key = digest("mobile:" + email);
    const limit = await db.execute(sql`insert into bw_login_limits(key,attempts,reset_at)
      values (${key},1,now()+interval '15 minutes')
      on conflict(key) do update set attempts=case when bw_login_limits.reset_at<now() then 1 else bw_login_limits.attempts+1 end,
      reset_at=case when bw_login_limits.reset_at<now() then now()+interval '15 minutes' else bw_login_limits.reset_at end returning attempts`);
    if (Number(limit.rows[0].attempts) > 10) throw new SecurityError(429, "Try again later.");
    const result = await db.transaction(async tx => {
      const [row] = await tx.select({
        id: users.id, name: users.name, roleId: users.roleId, status: users.status,
        hash: mobileCredentials.passwordHash, mfa: mobileCredentials.mfaSecretEnc,
        failed: mobileCredentials.failedAttempts, lockedUntil: mobileCredentials.lockedUntil,
        lastStep: mobileCredentials.lastTotpStep,
      }).from(users).innerJoin(mobileCredentials, eq(users.id, mobileCredentials.userId))
        .where(eq(users.email, email)).limit(1).for("update");
      if (!row || row.roleId !== "field_agent" || row.status !== "active") return { status: 401 as const };
      if (row.lockedUntil && row.lockedUntil > new Date()) return { status: 429 as const };
      const passwordValid = await verifyPassword(body.password, row.hash);
      const step = passwordValid ? verifiedTotpStep(body.mfaCode, row.mfa) : null;
      if (step === null || step <= row.lastStep) {
        const failures = row.failed + 1;
        await tx.update(mobileCredentials).set({ failedAttempts: failures >= 5 ? 0 : failures,
          lockedUntil: failures >= 5 ? new Date(Date.now() + 15 * 60_000) : null, updatedAt: new Date() })
          .where(eq(mobileCredentials.userId, row.id));
        await securityAudit(tx, row.id, "MOBILE_LOGIN_FAILED", "session");
        return { status: 401 as const };
      }
      await tx.update(mobileCredentials).set({ failedAttempts: 0, lockedUntil: null, lastTotpStep: step, updatedAt: new Date() })
        .where(eq(mobileCredentials.userId, row.id));
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
      await tx.insert(mobileSessions).values({ tokenHash: tokenDigest(token), userId: row.id, expiresAt });
      await securityAudit(tx, row.id, "MOBILE_LOGIN_SUCCESS", "session");
      return { status: 200 as const, token, expiresAt, user: { id: row.id, name: row.name } };
    });
    if (result.status !== 200) throw new SecurityError(result.status, result.status === 429 ? "Try again later." : "Invalid credentials or code.");
    return Response.json({ ok: true, token: result.token, expiresAt: result.expiresAt.toISOString(), user: result.user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
