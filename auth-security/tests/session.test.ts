import { describe,it,expect,vi } from "vitest";
import { generateSync,generateSecret,verifySync } from "otplib";
import { hash,verify } from "@node-rs/argon2";
describe("credential primitives",()=>{
 it("verifies a password hash and rejects a different password",async()=>{
  const h=await hash("test password for unit test",{memoryCost:19456,timeCost:2,parallelism:1});
  expect(await verify(h,"test password for unit test")).toBe(true);
  expect(await verify(h,"wrong")).toBe(false);
 });
 it("verifies an authenticator code and rejects a different code",()=>{
  const secret=generateSecret(), token=generateSync({secret});
  expect(verifySync({secret,token}).valid).toBe(true);
  const wrong=String((Number(token)+1)%1000000).padStart(6,"0");
  expect(verifySync({secret,token:wrong}).valid).toBe(false);
 });
});
