import { describe, expect, it } from "vitest";
import { filterDatasetByScope, isReportScope } from "@/lib/report-scope";
import type { Dataset } from "@/lib/data";

describe("report scopes", () => {
  const data = {
    states: [{ id: "S1", name: "First" }, { id: "S2", name: "Second" }],
    lgas: [{ id: "L1", stateId: "S1" }, { id: "L2", stateId: "S2" }],
    wards: [{ id: "W1", lgaId: "L1" }, { id: "W2", lgaId: "L2" }],
    pollingUnits: [{ id: "P1", stateId: "S1", lgaId: "L1" }, { id: "P2", stateId: "S2", lgaId: "L2" }],
    submissions: [{ id: "R1", pollingUnitId: "P1" }, { id: "R2", pollingUnitId: "P2" }],
    entries: [{ submissionId: "R1" }, { submissionId: "R2" }],
    users: [], assignments: [], documents: [], ocrs: [], verifications: [],
    gps: [], incidents: [], syncQueue: [], reports: [],
  } as unknown as Dataset;

  it("accepts state IDs and rejects malformed scopes", () => {
    expect(isReportScope("state:S1")).toBe(true);
    expect(isReportScope("state:")).toBe(false);
    expect(isReportScope("../../other")).toBe(false);
  });

  it("includes only records from the requested state", () => {
    const scoped = filterDatasetByScope(data, "state:S2");
    expect(scoped.pollingUnits.map(p => p.id)).toEqual(["P2"]);
    expect(scoped.submissions.map(s => s.id)).toEqual(["R2"]);
    expect(scoped.entries).toHaveLength(1);
  });

  it("rejects states outside the available dataset", () => {
    expect(() => filterDatasetByScope(data, "state:S3")).toThrow("outside the available scope");
  });
});
