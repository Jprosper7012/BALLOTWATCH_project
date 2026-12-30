import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { incidentReports,incidentUpdates,notifications,pollingUnits,agentAssignments } from "@/db/schema";
import { protectedRoute } from "../../../../auth-security/guard";
import { parseBody,incidentSchema,incidentUpdateSchema,SecurityError } from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";
export const POST=protectedRoute("incident",async(req,p)=>{
 const b=await parseBody(req,incidentSchema);
 const result=await db.transaction(async tx=>{
  if(b.pollingUnitId) {
   const [pu]=await tx.select().from(pollingUnits).where(eq(pollingUnits.id,b.pollingUnitId));
   if(!pu) throw new SecurityError(400,"Unknown polling unit");
  }
  if(p.role==="field_agent") {
   const a=await tx.select().from(agentAssignments).where(eq(agentAssignments.userId,p.id));
   if(!a.some(x=>x.status==="active" && x.pollingUnitId===b.pollingUnitId)) throw new SecurityError(403,"Polling unit not assigned");
  }
  const reference="BW-INC-"+randomUUID();
  const [r]=await tx.insert(incidentReports).values({...b,reference,agentId:p.id,occurredAt:b.occurredAt?new Date(b.occurredAt):new Date()}).returning();
  await tx.insert(incidentUpdates).values({incidentId:r.id,actor:p.id,status:"reported",note:"Report received"});
  await tx.insert(notifications).values({title:"New incident",body:reference,category:"incident"});
  await securityAudit(tx,p.id,"INCIDENT_REPORTED",r.id); return r;
 }); return Response.json({ok:true,id:result.id,reference:result.reference});
});
export const PATCH=protectedRoute("manage_incident",async(req,p)=>{
 const b=await parseBody(req,incidentUpdateSchema);
 await db.transaction(async tx=>{
  const [r]=await tx.update(incidentReports).set({status:b.status,assignedOfficer:p.id,resolvedAt:b.status==="resolved"?new Date():null}).where(eq(incidentReports.id,b.id)).returning();
  if(!r) throw new SecurityError(404,"Incident not found");
  await tx.insert(incidentUpdates).values({incidentId:r.id,actor:p.id,status:b.status,note:b.note??b.status});
  await securityAudit(tx,p.id,"INCIDENT_UPDATED",r.id+":"+b.status);
 }); return Response.json({ok:true,status:b.status});
});
