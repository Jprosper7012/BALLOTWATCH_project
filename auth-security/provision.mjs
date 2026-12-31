import { randomBytes,createCipheriv,createHmac,createHash } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { generateSecret,generateURI } from "otplib";
import pg from "pg";
import { createInterface } from "node:readline/promises";
const key=Buffer.from(process.env.BW_SECURITY_KEY??"","hex");
if(!/^[a-f0-9]{64}$/i.test(process.env.BW_SECURITY_KEY??"") || !process.env.DATABASE_URL) throw Error("Set DATABASE_URL and BW_SECURITY_KEY");
const createIndex=process.argv.indexOf("--create"), replace=process.argv.includes("--replace");
if(createIndex!==-1 && replace) throw Error("Choose creation or replacement");
const rl=createInterface({input:process.stdin,output:process.stdout});
const email=(await rl.question("Account email: ")).trim().toLowerCase();
const password=await rl.question("New password (terminal visible): ");rl.close();
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<12 || password.length>256) throw Error("Invalid email or password length");
const secret=generateSecret(),iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
const encrypted=Buffer.concat([cipher.update(secret),cipher.final()]);
const sealed=Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString("base64");
const codes=Array.from({length:8},()=>randomBytes(12).toString("hex"));
const hashes=codes.map(c=>createHmac("sha256",key).update(c).digest("hex"));
const passwordHash=await hash(password,{memoryCost:19456,timeCost:2,parallelism:1});
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL}),client=await pool.connect();
try {
 await client.query("begin");
 const r=await client.query("select id from users where lower(email)=lower($1) and status='active' for update",[email]);
 let id=r.rows[0]?.id, created=false;
 if(createIndex!==-1) {
  const role=process.argv[createIndex+1];
  if(id) throw Error("Account already exists");
  if(!["super_administrator","national_administrator","verification_officer","data_analyst","situation_room_manager","auditor"].includes(role)) throw Error("Create scoped accounts through trusted administration first");
  const result=await client.query("insert into users(name,email,role_id,status,mfa_enabled) values ($1,$2,$3,'active',true) returning id",["Local account",email,role]);
  id=result.rows[0].id;created=true;
 }
 if(!id) throw Error("Active account not found");
 if(replace) {
  const updated=await client.query("update bw_credentials set password_hash=$1,totp_secret=$2,recovery_hashes=$3,last_step=-1 where user_id=$4 returning user_id",[passwordHash,sealed,hashes,id]);
  if(!updated.rows[0]) throw Error("Credentials not found");
  await client.query("update bw_sessions set revoked_at=now() where user_id=$1 and revoked_at is null",[id]);
 } else {
  await client.query("insert into bw_credentials(user_id,password_hash,totp_secret,recovery_hashes) values ($1,$2,$3,$4)",[id,passwordHash,sealed,hashes]);
 }
 await client.query("update users set mfa_enabled=true where id=$1",[id]);
 await client.query("select pg_advisory_xact_lock(73219041)");
 let previous=(await client.query("select hash from bw_security_audit order by seq desc limit 1")).rows[0]?.hash??"genesis";
 for(const action of [...(created?["ACCOUNT_CREATED"]:[]),replace?"MFA_CREDENTIALS_REPLACED":"MFA_ENROLLED"]) {
  const event=JSON.stringify({actor:"operator",action,target:id,at:new Date().toISOString()});
  const digest=createHash("sha256").update(previous+"|"+event).digest("hex");
  await client.query("insert into bw_security_audit(event,previous_hash,hash) values ($1::jsonb,$2,$3)",[event,previous,digest]);
  previous=digest;
 }
 await client.query("commit");
 console.log("Enroll in your authenticator:",generateURI({issuer:"BallotWatch",label:email,secret}));
 console.log("Save recovery codes securely:",codes.join(" "));
} catch(e) {await client.query("rollback");throw e;} finally {client.release();await pool.end();}
