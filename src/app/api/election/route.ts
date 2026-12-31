import { z } from "zod";
import { cookies } from "next/headers";
import { principal, checkOrigin } from "../../../../auth-security/security";
import { parseBody, errorResponse, SecurityError } from "../../../../auth-security/policy";
import { electionCookie, getElectionPreference } from "@/lib/election";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (!await principal()) throw new SecurityError(401, "Sign in required.");
    return Response.json(await getElectionPreference(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
export async function POST(req: Request) {
  try {
    await checkOrigin(req);
    if (!await principal()) throw new SecurityError(401, "Sign in required.");
    const { electionId } = await parseBody(req, z.object({ electionId: z.string().min(1).max(100) }).strict());
    const preference = await getElectionPreference();
    if (!preference.elections.some(e => e.id === electionId)) throw new SecurityError(400, "Election is not active.");
    (await cookies()).set(electionCookie, electionId, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 28800 });
    return Response.json({ ok: true, selectedElectionId: electionId }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
