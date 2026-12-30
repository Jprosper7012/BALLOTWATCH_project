import type { Dataset } from "@/lib/data";
import { pct } from "@/lib/data";
import { aggregateCollation, aggregationSubmissions, isCurrentApprovedSubmission, resultArithmeticIssues } from "@/lib/collation";
import type { CollationLevel, CollationRow } from "@/lib/collation";

export type { CollationLevel, CollationRow } from "@/lib/collation";
export { aggregationSubmissions } from "@/lib/collation";

export type PartyTotal = { partyId: string; abbreviation: string; name: string; color: string; votes: number; share: number };

export function entriesFor(d: Dataset, submissionId: string) {
  return d.entries.filter((e) => e.submissionId === submissionId);
}

export function approvedSubmissions(d: Dataset) {
  return d.submissions.filter(isCurrentApprovedSubmission);
}

export function partyTotals(d: Dataset, subs = aggregationSubmissions(d)): PartyTotal[] {
  const ids = new Set(subs.map((x) => x.id));
  const totals = new Map<string, number>(d.parties.map((party) => [party.id, 0]));
  d.entries.forEach((entry) => {
    if (ids.has(entry.submissionId) && totals.has(entry.partyId)) {
      totals.set(entry.partyId, (totals.get(entry.partyId) ?? 0) + entry.votes);
    }
  });
  const overall = [...totals.values()].reduce((a, b) => a + b, 0);
  return d.parties.map((p) => ({
    partyId: p.id,
    abbreviation: p.abbreviation,
    name: p.name,
    color: p.color,
    votes: totals.get(p.id) ?? 0,
    share: pct(totals.get(p.id) ?? 0, overall),
  }));
}

export function statusCounts(d: Dataset) {
  const counts: Record<string, number> = {};
  d.submissions.forEach((x) => { counts[x.status] = (counts[x.status] ?? 0) + 1; });
  return counts;
}

export function summary(d: Dataset) {
  const counts = statusCounts(d);
  const approvedRows = d.submissions.filter((submission) => submission.status === "approved");
  const included = aggregationSubmissions(d);
  const puIds = new Set(d.pollingUnits.map((pu) => pu.id));
  const reportingPUs = new Set(
    d.submissions.filter((submission) => puIds.has(submission.pollingUnitId)).map((submission) => submission.pollingUnitId),
  ).size;
  const approvedPUs = new Set(
    approvedRows.filter((submission) => puIds.has(submission.pollingUnitId)).map((submission) => submission.pollingUnitId),
  ).size;
  const aggregatedPUs = new Set(included.map((submission) => submission.pollingUnitId)).size;
  const approved = approvedRows.length;
  const verified = (counts.approved ?? 0) + (counts.verified ?? 0);
  const pending = (counts.submitted ?? 0) + (counts.awaiting_verification ?? 0) + (counts.processing ?? 0) + (counts.received ?? 0);
  const disputed = (counts.disputed ?? 0) + (counts.rejected ?? 0);
  const openIncidents = d.incidents.filter((i) => i.status !== "resolved").length;
  const totals = partyTotals(d, included);
  const votes = totals.reduce((a, b) => a + b.votes, 0);
  return {
    totalPUs: d.pollingUnits.length,
    submissionCount: d.submissions.length,
    assignedAgents: d.users.filter((u) => u.roleId === "field_agent" && u.status === "active").length,
    reportingPUs,
    missingPUs: Math.max(0, d.pollingUnits.length - reportingPUs),
    coverage: pct(reportingPUs, d.pollingUnits.length),
    approved,
    approvedPUs,
    aggregatedPUs,
    includedApproved: included.length,
    withheldApproved: Math.max(0, approved - included.length),
    verified,
    pending,
    disputed,
    documents: d.documents.length,
    ocrCount: d.ocrs.length,
    openIncidents,
    totalIncidents: d.incidents.length,
    votes,
    rejectedVotes: included.reduce((a, b) => a + b.rejectedVotes, 0),
    totalVotesCast: included.reduce((a, b) => a + b.totalVotesCast, 0),
    gpsRecords: d.gps.length,
    gpsFlagged: d.gps.filter((g) => g.verificationStatus !== "within_boundary").length,
    syncRecords: d.syncQueue.length,
    counts,
  };
}

export function collationBy(d: Dataset, level: CollationLevel): CollationRow[] {
  return aggregateCollation(d, level);
}

export function progressTimeline(d: Dataset) {
  const times = d.submissions.map((x) => x.submittedAt.getTime());
  if (!times.length) return [];
  const min = Math.min(...times);
  const max = Math.max(Date.now(), ...times);
  const buckets = 12;
  const step = (max - min) / buckets;
  return Array.from({ length: buckets }, (_, i) => {
    const t = min + step * (i + 1);
    return {
      label: new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }),
      received: d.submissions.filter((x) => x.submittedAt.getTime() <= t).length,
      approved: d.submissions.filter((x) => x.status === "approved" && x.updatedAt.getTime() <= t).length,
    };
  });
}

export function validationFlags(d: Dataset, submissionId: string): string[] {
  const sub = d.submissions.find((x) => x.id === submissionId);
  if (!sub) return [];
  const flags: string[] = [];
  const es = entriesFor(d, submissionId);
  const pu = d.pollingUnits.find((row) => row.id === sub.pollingUnitId);
  flags.push(...resultArithmeticIssues(sub, es, {
    registeredVoters: pu?.registeredVoters,
    partyIds: new Set(d.parties.map((party) => party.id)),
  }));
  const diffs = es.filter((e) => e.extractedVotes != null && e.extractedVotes !== e.votes);
  if (diffs.length) flags.push(`Document extraction differs from manual entry on ${diffs.length} party field${diffs.length > 1 ? "s" : ""}.`);
  const doc = d.documents.find((x) => x.submissionId === submissionId);
  if (!doc) flags.push("No result sheet document attached.");
  else if (doc.quality === "poor") flags.push("Document image quality flagged as poor.");
  const ocr = d.ocrs.find((x) => x.submissionId === submissionId);
  if (ocr && ocr.status === "low_confidence") flags.push("Low-confidence extraction — human interpretation required.");
  const g = d.gps.find((x) => x.submissionId === submissionId);
  if (!g) flags.push("Missing GPS observation for this submission.");
  else if (g.verificationStatus !== "within_boundary") flags.push(`Location status: ${g.verificationStatus.replaceAll("_", " ")}.`);
  if (sub.source === "ussd") flags.push("USSD observation is not equivalent to a verified result sheet.");
  return flags;
}

export function projection(d: Dataset) {
  const ok = aggregationSubmissions(d);
  const totals = partyTotals(d, ok);
  const approvedPUIds = new Set(ok.map((x) => x.pollingUnitId));
  const coveredVoters = d.pollingUnits
    .filter((pu) => approvedPUIds.has(pu.id))
    .reduce((a, b) => a + b.registeredVoters, 0);
  const allVoters = d.pollingUnits.reduce((a, b) => a + b.registeredVoters, 0);
  const turnout = coveredVoters > 0 ? ok.reduce((a, b) => a + b.totalVotesCast, 0) / coveredVoters : 0;
  const scale = coveredVoters > 0 ? allVoters / coveredVoters : 1;
  const scenario = totals.map((t) => ({ ...t, estimate: Math.round(t.votes * scale), margin: Math.round(t.votes * scale * 0.085) }));
  return {
    scenario,
    coveredVoters,
    allVoters,
    voterCoverage: pct(coveredVoters, allVoters),
    turnout,
    approvedUnits: approvedPUIds.size,
    approvedSubmissions: ok.length,
    missingUnits: Math.max(0, d.pollingUnits.length - approvedPUIds.size),
    scale,
  };
}

export function incidentSummary(d: Dataset) {
  const byCategory = [...new Set(d.incidents.map((i) => i.category))].map((c) => ({ name: c, count: d.incidents.filter((i) => i.category === c).length }));
  const byStatus = ["reported", "acknowledged", "under_review", "resolved"].map((st) => ({ name: st, count: d.incidents.filter((i) => i.status === st).length }));
  return { byCategory, byStatus, open: d.incidents.filter((i) => i.status !== "resolved").length, critical: d.incidents.filter((i) => i.severity === "critical" && i.status !== "resolved").length };
}

export function gpsSummary(d: Dataset) {
  const statuses = ["within_boundary", "outside_boundary", "low_accuracy", "manual_review", "missing"];
  return statuses.map((name) => ({ name, count: d.gps.filter((g) => g.verificationStatus === name).length }));
}
