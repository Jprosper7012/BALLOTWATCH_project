import { requireExport } from "../../../../auth-security/export-policy";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { generatedReports } from "@/db/schema";
import { protectedRoute } from "../../../../auth-security/guard";
import { parseBody,reportSchema } from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";
export const GET=protectedRoute("report",async(req,p)=>{
 const rows=await db.select().from(generatedReports).orderBy(desc(generatedReports.generatedAt)).limit(30);
 return Response.json({ok:true,reports:["state_administrator","lga_coordinator","ward_coordinator"].includes(p.role)?rows.filter(r=>r.generatedBy===p.id):rows});
});
export const POST=protectedRoute("report",async(req,p)=>{
 const b=await parseBody(req,reportSchema);
 await requireExport(b.type);
 const r=await db.transaction(async tx=>{
  const [row]=await tx.insert(generatedReports).values({title:b.title,category:b.category,format:b.format,scope:["state_administrator","lga_coordinator","ward_coordinator"].includes(p.role)?[p.stateId,p.lgaId,p.wardId].filter(Boolean).join("/"):b.scope,generatedBy:p.id}).returning();
  await securityAudit(tx,p.id,"REPORT_GENERATED",row.id); return row;
 });
 return Response.json({ok:true,id:r.id,download:"/api/export?type="+b.type});
});
