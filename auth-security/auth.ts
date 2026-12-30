import { randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { generateSecret, generateURI, verify as verifyTotp } from "otplib";
import { sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { config, cookieName, cookieOptions, digest, seal, unseal, recoveryHash, equalHash, securityAudit } from "./security";
import { SecurityError } from "./policy";
export const hashPassword = (p:string) => hash(p,{memoryCost:19456,timeCost:2,parallelism:1});
export async function beginLogin(email:string,password:string) {
 config();
 const key=digest(email.toLowerCase());
 const limit=await db.execute(sql`insert into bw_login_limits(key,attempts,reset_at) values (${key},1,now()+interval '15 minutes') on conflict(key) do update set attempts=case when bw_login_limits.reset_at<now() then 1 else bw_login_limits.attempts+1 end, reset_at=case when bw_login_limits.reset_at<now() then now()+interval '15 minutes' else bw_login_limits.reset_at end returning attempts`);
 if(Number(limit.rows[0].attempts)>10) {
  await db.transaction(tx=>securityAudit(tx,"anonymous","LOGIN_THROTTLED","session"));
  throw new SecurityError(429,"Try again later");
 }
 const r=await db.execute(sql`select u.id,u.status,c.password_hash,c.totp_secret from users u join bw_credentials c on c.user_id=u.id where lower(u.email)=${email.toLowerCase()} limit 1`);
 const row=r.rows[0];
 const valid=row && await verify(String(row.password_hash),password).catch(()=>false);
 if (!valid || row.status!=="active" || !row.totp_secret) {
  await db.transaction(tx=>securityAudit(tx,"anonymous","LOGIN_FAILED",row ? String(row.id) : "unknown"));
  throw new SecurityError(401,"Invalid credentials or MFA not configured");
 }
 // Short-lived single-use password challenge, separate from authenticated sessions.
 const challenge=randomBytes(32).toString("hex");
 await db.execute(sql`insert into bw_sessions(token_hash,user_id,expires_at) values (${"challenge:"+digest(challenge)},${String(row.id)},now()+interval '5 minutes')`);
 (await cookies()).set(cookieName,challenge,{...cookieOptions,maxAge:300});
}
export async function finishLogin(code:string) {
 const jar=await cookies(), token=jar.get(cookieName)?.value;
 if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new SecurityError(401,"Sign in required");
 const raw=await db.transaction(async tx=>{
  const r=await tx.execute(sql`select s.user_id,c.totp_secret,c.last_step,c.recovery_hashes,u.status from bw_sessions s join bw_credentials c on c.user_id=s.user_id join users u on u.id=s.user_id where s.token_hash=${"challenge:"+digest(token)} and s.revoked_at is null and s.expires_at>now() for update of s,c`);
  const row=r.rows[0];
  if(!row || row.status!=="active" || !row.totp_secret) throw new SecurityError(401,"Invalid challenge");
  // Limit factor guesses by consuming the challenge on each attempt.
  let valid=false;
  const step=Math.floor(Date.now()/30000);
  if (/^\d{6}$/.test(code) && step>Number(row.last_step)) {
   const result=await verifyTotp({secret:unseal(String(row.totp_secret)),token:code});
   valid=result.valid;
   if(valid) await tx.execute(sql`update bw_credentials set last_step=${step} where user_id=${String(row.user_id)}`);
  } else {
   const hashes=row.recovery_hashes as string[];
   const h=recoveryHash(code), found=hashes.find(x=>equalHash(x,h));
   if(found) { valid=true; await tx.execute(sql`update bw_credentials set recovery_hashes=array(select jsonb_array_elements_text(${JSON.stringify(hashes.filter(x=>x!==found))}::jsonb)) where user_id=${String(row.user_id)}`); }
  }
  await tx.execute(sql`update bw_sessions set revoked_at=now() where token_hash=${"challenge:"+digest(token)}`);
  if(!valid) { await securityAudit(tx,String(row.user_id),"MFA_FAILED","session"); return null; }
  const session=randomBytes(32).toString("hex");
  await tx.execute(sql`insert into bw_sessions(token_hash,user_id,expires_at) values (${digest(session)},${String(row.user_id)},now()+interval '8 hours')`);
  await securityAudit(tx,String(row.user_id),"LOGIN_SUCCESS","session");
  return session;
 });
 if(!raw) throw new SecurityError(401,"Invalid code; sign in again");
 jar.set(cookieName,raw,{...cookieOptions,maxAge:28800});
}
export async function signOut() {
 const jar=await cookies(), token=jar.get(cookieName)?.value;
 if(token) await db.transaction(async tx=>{
  const r=await tx.execute(sql`update bw_sessions set revoked_at=now() where token_hash in (${digest(token)},${"challenge:"+digest(token)}) and revoked_at is null returning user_id`);
  if(r.rows[0]) await securityAudit(tx,String(r.rows[0].user_id),"LOGOUT","session");
 });
 jar.delete(cookieName);
}
export function enrollment() {
 const secret=generateSecret();
 return {secret,uri:generateURI({issuer:"BallotWatch",label:"BallotWatch",secret})};
}
export async function provision(userId:string,password:string,secret:string) {
 config(); const passwordHash=await hashPassword(password);
 await db.transaction(async tx=>{
  await tx.execute(sql`insert into bw_credentials(user_id,password_hash,totp_secret) values (${userId},${passwordHash},${seal(secret)})`);
  await securityAudit(tx,"operator","ACCOUNT_PROVISIONED",userId);
 });
}
export async function rotateRecovery(userId:string) {
 const codes=Array.from({length:8},()=>randomBytes(12).toString("hex"));
 await db.transaction(async tx=>{
  await tx.execute(sql`update bw_credentials set recovery_hashes=array(select jsonb_array_elements_text(${JSON.stringify(codes.map(recoveryHash))}::jsonb)) where user_id=${userId}`);
  await securityAudit(tx,userId,"RECOVERY_ROTATED","mfa");
 });
 return codes;
}
