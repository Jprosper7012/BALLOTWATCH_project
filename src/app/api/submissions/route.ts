import { eq, and } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { resultSubmissions,resultEntries,pollingUnits,agentAssignments,parties,notifications } from "@/db/schema";
import { getDataset } from "@/lib/data";
import { protectedRoute } from "../../../../auth-security/guard";
import { parseBody, submissionSchema, SecurityError } from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";
export const GET=protectedRoute("read",async()=>{
 const rows=(await getDataset()).submissions; return Response.json({ok:true,count:rows.length});
});
export const POST=protectedRoute("submit",async(req,p)=>{
 const b=await parseBody(req,submissionSchema);
 const result=await db.transaction(async tx=>{
  const [pu]=await tx.select().from(pollingUnits).where(eq(pollingUnits.id,b.pollingUnitId));
  if(!pu) throw new SecurityError(400,"Unknown polling unit");
  if(p.role!=="super_administrator") {
   const [a]=await tx.select().from(agentAssignments).where(and(eq(agentAssignments.userId,p.id),eq(agentAssignments.pollingUnitId,pu.id),eq(agentAssignments.electionId,"sim-2026"),eq(agentAssignments.status,"active")));
   if(!a) throw new SecurityError(403,"Polling unit not assigned");
  }
  await tx.execute((await import("drizzle-orm")).sql`select pg_advisory_xact_lock(hashtext(${p.id+":"+b.clientId}))`);
  const [prior]=await tx.select().from(resultSubmissions).where(and(eq(resultSubmissions.agentId,p.id),eq(resultSubmissions.clientId,b.clientId)));
  if(prior) return {id:prior.id,reference:prior.reference,duplicate:true};
  const known=await tx.select().from(parties);
  if(Object.keys(b.votes).some(k=>!known.some(x=>x.id===k))) throw new SecurityError(400,"Unknown party");
  const total=Object.values(b.votes).reduce((a,v)=>a+v,0);
  if((b.totalValidVotes!==undefined && total!==b.totalValidVotes) || total+b.rejectedVotes>b.accreditation || b.accreditation>pu.registeredVoters) throw new SecurityError(400,"Vote totals do not reconcile");
  const reference="BW-SUB-"+randomUUID();
  const [s]=await tx.insert(resultSubmissions).values({reference,electionId:"sim-2026",pollingUnitId:pu.id,agentId:p.id,status:"awaiting_verification",accreditation:b.accreditation,totalValidVotes:total,rejectedVotes:b.rejectedVotes,totalVotesCast:total+b.rejectedVotes,observations:b.observations,source:b.source,syncStatus:b.capturedOffline?"offline_synced":"synced",clientId:b.clientId,documentAttached:false,submittedAt:b.submittedAt?new Date(b.submittedAt):new Date()}).returning();
  if(Object.keys(b.votes).length) await tx.insert(resultEntries).values(Object.entries(b.votes).map(([partyId,votes])=>({submissionId:s.id,partyId,votes})));
  await tx.insert(notifications).values({title:"Submission received",body:reference,category:"submission"});
  await securityAudit(tx,p.id,"RESULT_SUBMITTED",s.id);
  return {id:s.id,reference,duplicate:false};
 });
 return Response.json({ok:true,...result});
});
