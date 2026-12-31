import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { agentAssignments } from "@/db/schema";
import { mobileIdentityFromRequest } from "@/lib/mobile-auth";
import { createResultSheetUpload } from "@/lib/mobile-storage";

export async function POST(req: Request) {
  const agent = await mobileIdentityFromRequest(req);
  if (!agent) return Response.json({ error: "Sign in required." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const unitId = String(body.pollingUnitId ?? "");
  const [assignment] = await db.select({ id: agentAssignments.id }).from(agentAssignments)
    .where(and(eq(agentAssignments.userId, agent.id), eq(agentAssignments.pollingUnitId, unitId), eq(agentAssignments.status, "active"))).limit(1);
  if (!assignment) return Response.json({ error: "This polling unit is not assigned to your account." }, { status: 403 });
  try {
    const upload = await createResultSheetUpload(agent.id, unitId);
    return Response.json(upload, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Mobile upload URL creation failed", error);
    return Response.json({ error: "Photo upload is not configured." }, { status: 503 });
  }
}
