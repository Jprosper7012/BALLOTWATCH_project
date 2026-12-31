import type { Metadata } from "next";
import type { ReactNode } from "react";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { principal } from "../../auth-security/security";
import { getElectionPreference } from "@/lib/election";
import "./globals.css";
export const metadata:Metadata={title:"BallotWatch · Election Situation Room",description:"Independent election monitoring platform"};
export const dynamic="force-dynamic";
export default async function RootLayout({children}:{children:ReactNode}) {
 const p=await principal();
 const election = p ? await getElectionPreference() : null;
 const recent=p && !["field_agent","auditor","state_administrator","lga_coordinator","ward_coordinator"].includes(p.role) ? await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(5) : [];
 return <html lang="en"><body>{p ? <AppShell role={p.role} name={p.name} election={election!} notifications={recent.map(n=>({id:n.id,title:n.title,body:n.body,createdAt:n.createdAt.toISOString()}))}>{children}</AppShell> : children}</body></html>;
}
