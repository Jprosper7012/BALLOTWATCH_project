import { cookies } from "next/headers";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { elections } from "@/db/schema";

export const electionCookie = "bw_election";
export async function getElectionPreference() {
  const rows = await db.select({ id: elections.id, title: elections.title })
    .from(elections).where(and(eq(elections.isActive, true), eq(elections.status, "active")))
    .orderBy(asc(elections.id));
  const requested = (await cookies()).get(electionCookie)?.value;
  const selectedElectionId = rows.find(row => row.id === requested)?.id ?? rows[0]?.id ?? null;
  return { selectedElectionId, elections: rows.map(row => ({ ...row, active: true })) };
}

