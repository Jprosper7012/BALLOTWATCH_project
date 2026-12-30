import { describe,it,expect,vi,beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const mocks=vi.hoisted(()=>({get:vi.fn(),execute:vi.fn()}));
vi.mock("next/headers",()=>({cookies:async()=>({get:mocks.get})}));
vi.mock("@/db",()=>({db:{execute:mocks.execute}}));
import { principal } from "../security";
describe("server session lookup",()=>{
 beforeEach(()=>{vi.clearAllMocks();});
 it("ignores missing or forged role cookies",async()=>{
  mocks.get.mockReturnValue(undefined);
  expect(await principal()).toBeNull();expect(mocks.execute).not.toHaveBeenCalled();
 });
 it("requires an unexpired, unrevoked session and an active account",async()=>{
  mocks.get.mockReturnValue({value:"a".repeat(64)});mocks.execute.mockResolvedValue({rows:[]});
  expect(await principal()).toBeNull();
  const query=new PgDialect().sqlToQuery(mocks.execute.mock.calls[0][0]).sql;
  expect(query).toContain("s.revoked_at is null");
  expect(query).toContain("s.expires_at>now()");
  expect(query).toContain("u.status='active'");
 });
 it("uses only the database principal",async()=>{
  const p={id:"db-id",role:"auditor",name:"Test",stateId:null,lgaId:null,wardId:null};
  mocks.get.mockReturnValue({value:"b".repeat(64)});mocks.execute.mockResolvedValue({rows:[p]});
  expect(await principal()).toEqual(p);
 });
});
