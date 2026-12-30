import { describe,it,expect } from "vitest";
import { csvCell } from "../csv";
describe("CSV export",()=>{
 it("neutralizes spreadsheet formulas and escapes quotes",()=>{
  expect(csvCell("  =1+1")).toBe('"\'  =1+1"');
  expect(csvCell('a"b')).toBe('"a""b"');
 });
});
