import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mobileSessions } from "@/db/schema";
import { mobileIdentityFromRequest, tokenDigest } from "@/lib/mobile-auth";

export async function POST(req: Request) {
  if (!(await mobileIdentityFromRequest(req))) return Response.json({ error: "Sign in required." }, { status: 401 });
  const token = req.headers.get("authorization")!.slice("Bearer ".length);
  await db.update(mobileSessions).set({ revokedAt: new Date() }).where(eq(mobileSessions.tokenHash, tokenDigest(token)));
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
