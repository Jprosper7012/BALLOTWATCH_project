import { describe,it,expect } from "vitest";
import { permits,loginSchema,verifySchema,submissionSchema } from "../policy";
describe("security policy",()=>{
 it("limits auditors to audit access",()=>{expect(permits("auditor","audit")).toBe(true);expect(permits("auditor","read")).toBe(false);expect(permits("auditor","agents")).toBe(false);});
 it("denies unknown and field roles verification",()=>{expect(permits("unknown","verify")).toBe(false);expect(permits("field_agent","verify")).toBe(false);expect(permits("verification_officer","verify")).toBe(true);});
 it("rejects forged identity and role",()=>{expect(loginSchema.safeParse({email:"test@example.test",password:"test",role:"super_administrator"}).success).toBe(false);expect(verifySchema.safeParse({submissionId:"bad",decision:"approved",reason:"test",officer:"other"}).success).toBe(false);});
 it("rejects negative votes",()=>{expect(submissionSchema.safeParse({clientId:"x",pollingUnitId:"x",votes:{APC:-1},accreditation:1}).success).toBe(false);});
});
