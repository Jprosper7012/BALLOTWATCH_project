import pg from "pg";
import { createHash } from "node:crypto";
const [action,id]=process.argv.slice(2);
if(!process.env.DATABASE_URL || !["suspend","activate","revoke"].includes(action) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id??"")) throw Error("Usage: account.mjs suspend|activate|revoke USER_UUID");
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL}),c=await pool.connect();
try {
 await c.query("begin");
 const user=await c.query("select id from users where id=$1 for update",[id]);
 if(!user.rows[0]) throw Error("Account not found");
 if(action!=="revoke") await c.query("update users set status=$1 where id=$2",[action==="suspend"?"suspended":"active",id]);
 if(action!=="activate") await c.query("update bw_sessions set revoked_at=now() where user_id=$1 and revoked_at is null",[id]);
 await c.query("select pg_advisory_xact_lock(73219041)");
 const previous=(await c.query("select hash from bw_security_audit order by seq desc limit 1")).rows[0]?.hash??"genesis";
 const event=JSON.stringify({actor:"operator",action:"ACCOUNT_"+action.toUpperCase(),target:id,at:new Date().toISOString()});
 const hash=createHash("sha256").update(previous+"|"+event).digest("hex");
 await c.query("insert into bw_security_audit(event,previous_hash,hash) values ($1::jsonb,$2,$3)",[event,previous,hash]);
 await c.query("commit");console.log("Account operation recorded.");
} catch(e) {await c.query("rollback");throw e;} finally {c.release();await pool.end();}
