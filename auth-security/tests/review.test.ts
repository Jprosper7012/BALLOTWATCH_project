import { describe,it,expect,vi } from "vitest";
const m=vi.hoisted(()=>({audit:vi.fn(),update:vi.fn(),sub: {id:"sub",agentId:"user",pollingUnitId:"pu",status:"awaiting_verification"}}));
vi.mock("../security",()=>({
 requirePermission:async()=>({id:"user",role:"verification_officer",name:"Test",stateId:null,lgaId:null,wardId:null}),
 checkOrigin:async()=>{},securityAudit:m.audit
}));
vi.mock("@/db",()=>({db:{transaction:async(fn:Function)=>fn({
 select:()=>({from:()=>({where:()=>({limit:()=>({for:async()=>[m.sub],then:(resolve:Function)=>resolve([{id:"pu",stateId:"A",lgaId:"B",wardId:"C"}])})})})}),
 update:m.update
})}}));
import { POST } from "../../src/app/api/verification/route";
describe("separation of duties",()=>{
 it("denies and audits a review by the submitter",async()=>{
  const r=await POST(new Request("http://localhost/api/verification",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({submissionId:"11111111-1111-4111-8111-111111111111",decision:"approved",reason:"Test"})}));
  expect(r.status).toBe(403);expect(m.update).not.toHaveBeenCalled();
  expect(m.audit).toHaveBeenCalledWith(expect.anything(),"user","SELF_APPROVAL_DENIED","sub");
 });
});
