import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { agentAssignments, lgas, pollingUnits, states, parties, elections } from "@/db/schema";
import { mobileIdentityFromRequest } from "@/lib/mobile-auth";

export async function GET(req: Request) {
  const agent = await mobileIdentityFromRequest(req);
  if (!agent) return Response.json({ error: "Sign in required." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const rows = await db.select({ id: pollingUnits.id, electionId: agentAssignments.electionId, code: pollingUnits.code, name: pollingUnits.name, latitude: pollingUnits.latitude, longitude: pollingUnits.longitude, state: states.name, lga: lgas.name })
    .from(agentAssignments).innerJoin(pollingUnits, eq(agentAssignments.pollingUnitId, pollingUnits.id)).innerJoin(states, eq(pollingUnits.stateId, states.id)).innerJoin(lgas, eq(pollingUnits.lgaId, lgas.id))
    .innerJoin(elections, eq(agentAssignments.electionId, elections.id))
    .where(and(eq(agentAssignments.userId, agent.id), eq(agentAssignments.status, "active"), eq(elections.isActive, true), eq(elections.status, "active")));
  const partyRows = await db.select({ id: parties.id }).from(parties);
  return Response.json({ ok: true, user: { id: agent.id, name: agent.name }, units: rows, parties: partyRows.map(p => p.id) }, { headers: { "Cache-Control": "no-store" } });
}
