import { describe,it,expect,vi,beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { generateSecret,generateSync } from "otplib";
const m=vi.hoisted(()=>({execute:vi.fn(),tx:vi.fn(),get:vi.fn(),set:vi.fn()}));
vi.mock("next/headers",()=>({cookies:async()=>({get:m.get,set:m.set})}));
vi.mock("@/db",()=>({db:{execute:m.execute,transaction:async(fn:Function)=>fn({execute:m.tx})}}));
import { beginLogin,finishLogin } from "../auth";
import { seal } from "../security";
describe("authentication",()=>{
 beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("BW_SECURITY_KEY","11".repeat(32));});
 it("rejects suspended accounts even with a valid password",async()=>{
  const {hash}=await import("@node-rs/argon2");const password="test password long enough";
  const passwordHash=await hash(password);
  m.execute.mockResolvedValueOnce({rows:[{attempts:1}]}).mockResolvedValueOnce({rows:[{id:"user",status:"suspended",password_hash:passwordHash,totp_secret:"present"}]});
  m.tx.mockResolvedValue({rows:[]});
  await expect(beginLogin("test@example.test",password)).rejects.toMatchObject({status:401});
  expect(m.set).not.toHaveBeenCalled();
 });
 it("issues a session only after a valid second factor",async()=>{
  const secret=generateSecret();
  m.get.mockReturnValue({value:"a".repeat(64)});
  m.tx.mockImplementation(async(q:Parameters<PgDialect["sqlToQuery"]>[0])=>{
   const sql=new PgDialect().sqlToQuery(q).sql;
   if(sql.includes("select s.user_id")) return {rows:[{user_id:"user",status:"active",totp_secret:seal(secret),last_step:-1,recovery_hashes:[]}]};
   return {rows:[]};
  });
  await finishLogin(generateSync({secret}));
  expect(m.set).toHaveBeenCalled();
 });
 it("rejects a replayed TOTP",async()=>{
  const secret=generateSecret();
  m.get.mockReturnValue({value:"a".repeat(64)});
  m.tx.mockImplementation(async(q:Parameters<PgDialect["sqlToQuery"]>[0])=>{
   const sql=new PgDialect().sqlToQuery(q).sql;
   if(sql.includes("select s.user_id")) return {rows:[{user_id:"user",status:"active",totp_secret:seal(secret),last_step:Math.floor(Date.now()/30000),recovery_hashes:[]}]};
   return {rows:[]};
  });
  await expect(finishLogin(generateSync({secret}))).rejects.toMatchObject({status:401});
  expect(m.set).not.toHaveBeenCalled();
 });
});
