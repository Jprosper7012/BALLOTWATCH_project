import pg from "pg";
import assert from "node:assert/strict";
import { randomBytes,randomUUID,createCipheriv,createHash,createHmac } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { generateSecret,generateSync } from "otplib";
import { spawnSync } from "node:child_process";
const url=new URL(process.env.DATABASE_URL??"postgresql://invalid/invalid");
if(process.env.BW_LIVE_TEST!=="1" || !["localhost","127.0.0.1"].includes(url.hostname) || url.pathname!=="/bw_security_test") throw Error("Use a disposable local bw_security_test database with BW_LIVE_TEST=1");
const key=Buffer.from(process.env.BW_SECURITY_KEY??"","hex");
if(key.length!==32) throw Error("Set a test BW_SECURITY_KEY");
const origin=process.env.BW_TEST_ORIGIN??"http://localhost:3100";
const pool=new pg.Pool({connectionString:url.toString()});
async function fixture(role) {
 const id=randomUUID(),email=id+"@example.test",password=randomBytes(24).toString("hex"),secret=generateSecret();
 const recovery=randomBytes(12).toString("hex"), recoveryHash=createHmac("sha256",key).update(recovery).digest("hex");
 const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key,iv);
 const enc=Buffer.concat([c.update(secret),c.final()]);
 const sealed=Buffer.concat([iv,c.getAuthTag(),enc]).toString("base64");
 await pool.query("insert into users(id,name,email,role_id,status,mfa_enabled) values ($1,'Test account',$2,$3,'active',true)",[id,email,role]);
 await pool.query("insert into bw_credentials(user_id,password_hash,totp_secret,recovery_hashes) values ($1,$2,$3,$4)",[id,await hash(password,{memoryCost:19456,timeCost:2,parallelism:1}),sealed,[recoveryHash]]);
 return {id,email,password,secret,recovery};
}
async function call(path,method="GET",body,cookie) {
 return fetch(origin+path,{method,headers:{origin,...(body?{"content-type":"application/json"}:{}),...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
function cookie(r) {return r.headers.getSetCookie()[0]?.split(";")[0];}
async function login(a) {
 const first=await call("/api/session","POST",{email:a.email,password:a.password});assert.equal(first.status,200);
 a.lastCode=generateSync({secret:a.secret});
 const second=await call("/api/session","POST",{code:a.lastCode},cookie(first));assert.equal(second.status,200);
 return cookie(second);
}
try {
 assert.equal((await call("/api/export?type=audit","GET",undefined,"bw_role=super_administrator")).status,401);
 assert.equal((await call("/api/session","POST",{role:"super_administrator"})).status,400);
 const a=await fixture("super_administrator"),b=await fixture("verification_officer");
 const ca=await login(a),cb=await login(b);
 const auditor=await fixture("auditor"),auditCookie=await login(auditor);
 assert.equal((await call("/api/export?type=audit","GET",undefined,auditCookie)).status,200);
 assert.equal((await call("/api/export?type=results","GET",undefined,auditCookie)).status,403);
 assert.equal((await call("/audit","GET",undefined,auditCookie)).status,200);
 await call("/api/session","DELETE",undefined,auditCookie);
 assert.equal((await call("/api/session","GET",undefined,ca)).status,200);
 assert.equal((await call("/overview","GET",undefined,ca)).status,200);
 const challenge=await call("/api/session","POST",{email:a.email,password:a.password});
 assert.equal((await call("/api/session","POST",{code:a.lastCode},cookie(challenge))).status,401);
 const recoveryChallenge=await call("/api/session","POST",{email:a.email,password:a.password});
 const recoverySession=await call("/api/session","POST",{code:a.recovery},cookie(recoveryChallenge));
 assert.equal(recoverySession.status,200);
 assert.equal((await call("/api/session","DELETE",undefined,cookie(recoverySession))).status,200);
 const reuse=await call("/api/session","POST",{email:a.email,password:a.password});
 assert.equal((await call("/api/session","POST",{code:a.recovery},cookie(reuse))).status,401);
 const election="test-"+randomUUID();
 await pool.query("insert into elections(id,title,type,election_date,status,is_active) values ($1,'Test election','presidential','2026-01-01','active',true)",[election]);
 const unit="test-"+randomUUID();
 await pool.query("insert into polling_units(id,code,name,state_id,lga_id,ward_id,registered_voters,latitude,longitude) values ($1,$1,'Test unit','S','L','W',100,0,0)",[unit]);
 await pool.query("insert into parties(id,name,abbreviation,color) values ('APC','Test party','APC','#000000') on conflict do nothing");
 const payload={clientId:randomUUID(),electionId:election,pollingUnitId:unit,votes:{APC:3},accreditation:3};
 const sub=await call("/api/submissions","POST",payload,ca);
 assert.equal(sub.status,200);const {id}=await sub.json();
 const replay=await call("/api/submissions","POST",payload,ca);
 assert.equal(replay.status,200);assert.equal((await replay.json()).id,id);
 assert.equal((await call("/api/submissions","POST",{...payload,votes:{APC:2}},ca)).status,409);
 const form=new FormData();form.set("submissionId",id);
 form.set("file",new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=","base64")],{type:"image/png"}),"test.png");
 const upload=await fetch(origin+"/api/documents",{method:"POST",headers:{origin,cookie:ca},body:form});
 assert.equal(upload.status,201);const document=await upload.json();
 assert.equal((await call("/api/documents/"+document.document.id,"GET",undefined,cb)).status,200);
 assert.equal((await call("/api/documents/"+document.document.id,"GET",undefined,cookie(recoverySession))).status,401);
 const decision={submissionId:id,decision:"approved",reason:"Test review"};
 assert.equal((await call("/api/verification","POST",decision,ca)).status,403);
 const scoped=await fixture("state_administrator");
 await pool.query("update users set state_id='OTHER' where id=$1",[scoped.id]);
 const cs=await login(scoped);
 assert.equal((await call("/api/verification","POST",decision,cs)).status,403);
 assert.equal((await call("/api/verification","POST",{...decision,officer:"forged"},cb)).status,400);
 assert.equal((await call("/api/verification","POST",decision,cb)).status,200);
 await pool.query("update users set status='suspended' where id=$1",[a.id]);
 assert.equal((await call("/api/session","GET",undefined,ca)).status,401);
 await pool.query("update users set status='active' where id=$1",[a.id]);
 const token=ca.split("=")[1],digest=createHash("sha256").update(token).digest("hex");
 await pool.query("update bw_sessions set expires_at=now()-interval '1 minute' where token_hash=$1",[digest]);
 assert.equal((await call("/api/session","GET",undefined,ca)).status,401);
 assert.equal((await call("/api/session","DELETE",undefined,cb)).status,200);
 assert.equal((await call("/api/session","GET",undefined,cb)).status,401);
 console.log("Live API authentication, authorization, suspension, expiry, revocation and separation checks passed.");
 if(process.env.BW_RUN_BROWSER==="1") {
  const browser=await fixture("super_administrator");
  const result=spawnSync(process.execPath,["node_modules/@playwright/test/cli.js","test"],{stdio:"inherit",env:{...process.env,BW_TEST_EMAIL:browser.email,BW_TEST_PASSWORD:browser.password,BW_TEST_TOTP_SECRET:browser.secret,BW_TEST_ORIGIN:origin}});
  if(result.status!==0) throw Error("Browser tests failed");
 }
} finally {await pool.end();}
