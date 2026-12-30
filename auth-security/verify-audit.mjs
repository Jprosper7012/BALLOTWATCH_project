import pg from "pg";
import { createHash } from "node:crypto";
if(!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 const r=await pool.query("select seq,event,previous_hash,hash from bw_security_audit order by seq");
 let previous="genesis";
 for(const row of r.rows) {
  const e=row.event;
  const canonical=JSON.stringify({actor:e.actor,action:e.action,target:e.target,at:e.at});
  const hash=createHash("sha256").update(previous+"|"+canonical).digest("hex");
  if(row.previous_hash!==previous || row.hash!==hash) throw Error("Chain mismatch at sequence "+row.seq);
  previous=hash;
 }
 console.log("Verified",r.rows.length,"events. Head:",previous);
} finally {await pool.end();}
