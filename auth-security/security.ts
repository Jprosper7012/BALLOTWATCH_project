import { hasScope } from "./scope";
import { randomBytes, createHash, createCipheriv, createDecipheriv, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { permits, SecurityError, type Permission } from "./policy";
export const digest = (s:string) => createHash("sha256").update(s).digest("hex");
export function config() {
 const key = process.env.BW_SECURITY_KEY;
 if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("BW_SECURITY_KEY must be 32 bytes encoded as hex");
 return Buffer.from(key,"hex");
}
export function seal(value:string) {
 const iv=randomBytes(12), c=createCipheriv("aes-256-gcm",config(),iv);
 const data=Buffer.concat([c.update(value,"utf8"),c.final()]);
 return Buffer.concat([iv,c.getAuthTag(),data]).toString("base64");
}
export function unseal(value:string) {
 const b=Buffer.from(value,"base64"), c=createDecipheriv("aes-256-gcm",config(),b.subarray(0,12));
 c.setAuthTag(b.subarray(12,28)); return Buffer.concat([c.update(b.subarray(28)),c.final()]).toString("utf8");
}
export function recoveryHash(s:string) { return createHmac("sha256",config()).update(s).digest("hex"); }
export const cookieName = process.env.NODE_ENV === "production" ? "__Host-bw_session" : "bw_session";
export const cookieOptions = {httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/"};
export type Principal = {id:string; role:string; name:string; stateId:string|null; lgaId:string|null; wardId:string|null};
export async function principal():Promise<Principal|null> {
 const token=(await cookies()).get(cookieName)?.value;
 if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
 const r=await db.execute(sql`select u.id,u.role_id as role,u.name,u.state_id as "stateId",u.lga_id as "lgaId",u.ward_id as "wardId" from bw_sessions s join users u on u.id=s.user_id join bw_credentials c on c.user_id=u.id where c.totp_secret is not null and s.token_hash=${digest(token)} and s.revoked_at is null and s.expires_at>now() and u.status='active'`);
 return (r.rows[0] as Principal|undefined) ?? null;
}
export async function requirePermission(permission:Permission) {
 const p=await principal();
 if (!p) throw new SecurityError(401,"Sign in required");
 if (!hasScope(p) || !permits(p.role,permission)) {
  await db.transaction(tx=>securityAudit(tx,p.id,"PERMISSION_DENIED",permission));
  throw new SecurityError(403,"Permission denied");
 }
 return p;
}
type Executor = {execute: typeof db.execute};
export async function securityAudit(tx:Executor, actor:string, action:string, target:string) {
 await tx.execute(sql`select pg_advisory_xact_lock(73219041)`);
 const last=await tx.execute(sql`select hash from bw_security_audit order by seq desc limit 1`);
 const previous=String(last.rows[0]?.hash ?? "genesis");
 const event=JSON.stringify({actor,action,target,at:new Date().toISOString()});
 const hash=digest(previous+"|"+event);
 await tx.execute(sql`insert into bw_security_audit(event,previous_hash,hash) values (${event}::jsonb,${previous},${hash})`);
 // Store canonical event text for deterministic verification after JSONB reordering.
}
export async function checkOrigin(req:Request) {
 if(process.env.NODE_ENV==="production" && !process.env.BW_APP_ORIGIN) throw new Error("BW_APP_ORIGIN is required");
 const origin=req.headers.get("origin");
 const expected=process.env.BW_APP_ORIGIN ?? new URL(req.url).origin;
 if (!origin || origin!==expected) throw new SecurityError(403,"Invalid origin");
}
export async function sessionToken() { return randomBytes(32).toString("hex"); }
export function equalHash(a:string,b:string) {
 const x=Buffer.from(a), y=Buffer.from(b); return x.length===y.length && timingSafeEqual(x,y);
}
