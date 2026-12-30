import { describe,it,expect } from "vitest";
import { inScope,hasScope } from "../scope";
describe("geographic access",()=>{
 const unit={stateId:"A",lgaId:"A1",wardId:"A1W"};
 it("requires matching state and local assignments",()=>{
  const p={role:"lga_coordinator",stateId:"A",lgaId:"A1",wardId:null};
  expect(hasScope(p)).toBe(true);expect(inScope(p,unit)).toBe(true);
  expect(inScope({...p,lgaId:"A2"},unit)).toBe(false);
  expect(hasScope({...p,lgaId:null})).toBe(false);
 });
 it("requires the exact ward",()=>{expect(inScope({role:"ward_coordinator",stateId:"A",lgaId:"A1",wardId:"other"},unit)).toBe(false);});
});
