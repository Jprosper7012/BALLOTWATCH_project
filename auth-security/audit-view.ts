import { sql } from "drizzle-orm";
import { db } from "@/db";
type Event = {actor:string;action:string;target:string;at:string};
export async function securityEvents() {
 const r=await db.execute(sql`select seq,event,hash from bw_security_audit order by seq desc`);
 return r.rows.map(row=>{
  const e=row.event as Event;
  return {id:String(row.seq),actor:e.actor,action:e.action,entityId:e.target,entityType:"security",detail:"Security event",hash:String(row.hash),createdAt:new Date(e.at)};
 });
}
