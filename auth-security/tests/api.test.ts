vi.mock("@/db",()=>({db:{}}));
import { describe,it,expect,vi } from "vitest";
vi.mock("../security",()=>({requirePermission:vi.fn(async()=>{const {SecurityError}=await import("../policy");throw new SecurityError(401,"Sign in required");}),checkOrigin:vi.fn()}));
import { protectedRoute } from "../guard";
import { loginSchema,verifySchema } from "../policy";
describe("API boundary",()=>{
 it("rejects unauthenticated requests before invoking a handler",async()=>{
  const handler=vi.fn(async()=>Response.json({ok:true}));
  const route=protectedRoute("verify",handler);
  const response=await route(new Request("http://localhost/api/verification",{method:"POST",body:JSON.stringify({role:"super_administrator"})}));
  expect(response.status).toBe(401); expect(handler).not.toHaveBeenCalled();
 });
 it("rejects forged role and officer fields",()=>{
  expect(loginSchema.safeParse({email:"test@example.test",password:"x",role:"super_administrator"}).success).toBe(false);
  expect(verifySchema.safeParse({submissionId:"11111111-1111-4111-8111-111111111111",decision:"approved",reason:"test",officer:"other"}).success).toBe(false);
 });
});
