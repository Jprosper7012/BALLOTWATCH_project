import { enforceUnitScope } from "../../../../auth-security/scope";
import { pollingUnits } from "@/db/schema";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { resultSubmissions, verificationRecords, notifications } from "@/db/schema";
import { protectedRoute } from "../../../../auth-security/guard";
import { parseBody, verifySchema, SecurityError } from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";
export const POST=protectedRoute("verify",async(req,p)=>{
 const b=await parseBody(req,verifySchema);
 const accepted=await db.transaction(async tx=>{
  const [s]=await tx.select().from(resultSubmissions).where(eq(resultSubmissions.id,b.submissionId)).for("update");
  if(!s) throw new SecurityError(404,"Submission not found");
  const [unit]=await tx.select().from(pollingUnits).where(eq(pollingUnits.id,s.pollingUnitId));
  if(!unit) throw new SecurityError(403,"Unknown polling unit");
  enforceUnitScope(p,unit);
  if(!s.agentId || s.agentId===p.id) {
   await securityAudit(tx,p.id,"SELF_APPROVAL_DENIED",s.id); return false;
  }
  if(!["awaiting_verification","processing","disputed"].includes(s.status)) throw new SecurityError(409,"Submission is not reviewable");
  const [updated]=await tx.update(resultSubmissions).set({status:b.decision,updatedAt:new Date()}).where(eq(resultSubmissions.id,s.id)).returning();
  await tx.insert(verificationRecords).values({submissionId:s.id,officerId:p.id,officerName:p.name,decision:b.decision,reason:b.reason,previousStatus:s.status});
  await tx.insert(notifications).values({title:"Verification: "+s.reference,body:b.decision,category:"verification"});
  await securityAudit(tx,p.id,"RESULT_REVIEWED",updated.id+":"+b.decision);
  return true;
 });
 if(!accepted) throw new SecurityError(403,"Cannot review own or unidentified submission");
 return Response.json({ok:true,status:b.decision});
});
