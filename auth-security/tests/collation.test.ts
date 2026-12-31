import { describe, expect, it } from "vitest";
import { aggregationIssues, aggregationSubmissions, type CollationDataset } from "../../src/lib/collation";

function fixture(): CollationDataset {
  return {
    parties: [{ id: "A", abbreviation: "A" }],
    states: [{ id: "S", name: "State" }],
    lgas: [{ id: "L", stateId: "S", name: "LGA" }],
    wards: [{ id: "W", lgaId: "L", name: "Ward" }],
    pollingUnits: [{ id: "P", name: "Unit", stateId: "S", lgaId: "L", wardId: "W", registeredVoters: 100 }],
    submissions: [{ id: "R", electionId: "E", pollingUnitId: "P", status: "approved", accreditation: 50,
      totalValidVotes: 40, rejectedVotes: 2, totalVotesCast: 42, documentAttached: true }],
    entries: [{ submissionId: "R", partyId: "A", votes: 40 }],
    documents: [{ submissionId: "R" }],
  };
}
describe("collation safeguards", () => {
  it("includes reconciled results with original evidence", () => {
    expect(aggregationSubmissions(fixture()).map(s => s.id)).toEqual(["R"]);
  });
  it("withholds records without original evidence", () => {
    const data = fixture(); data.documents = [];
    expect(aggregationSubmissions(data)).toHaveLength(0);
    expect(aggregationIssues(data)[0].issues.join(" ")).toContain("result sheet");
  });
  it("withholds ambiguous duplicate approvals", () => {
    const data = fixture();
    data.submissions.push({ ...data.submissions[0], id: "R2" });
    data.documents.push({ submissionId: "R2" });
    expect(aggregationSubmissions(data)).toHaveLength(0);
  });
  it("rejects mixed elections", () => {
    const data = fixture();
    data.submissions.push({ ...data.submissions[0], id: "R2", electionId: "E2" });
    expect(() => aggregationSubmissions(data)).toThrow("single election");
  });
  it("withholds inconsistent geographic hierarchy", () => {
    const data = fixture(); data.pollingUnits[0].lgaId = "other";
    expect(aggregationSubmissions(data)).toHaveLength(0);
  });
});
