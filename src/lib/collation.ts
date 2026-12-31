export type CollationLevel = "polling-unit" | "ward" | "lga" | "state" | "national";

export type CollationSubmission = {
  id: string;
  electionId?: string;
  pollingUnitId: string;
  status: string;
  accreditation: number;
  totalValidVotes: number;
  rejectedVotes: number;
  totalVotesCast: number;
  correctionOfId?: string | null;
  supersededById?: string | null;
  supersededAt?: unknown;
  documentAttached?: boolean;
};

export type CollationEntry = {
  submissionId: string;
  partyId: string;
  votes: number;
};

export type CollationCorrection = {
  id: string;
  originalSubmissionId: string;
  previousSubmissionId: string;
  submissionId: string | null;
  kind?: string;
  status: string;
};

export type CollationDataset = {
  parties: { id: string; abbreviation: string }[];
  states: { id: string; name: string }[];
  lgas: { id: string; stateId: string; name: string }[];
  wards: { id: string; lgaId: string; name: string }[];
  pollingUnits: {
    id: string;
    name: string;
    stateId: string;
    lgaId: string;
    wardId: string;
    registeredVoters: number;
  }[];
  submissions: CollationSubmission[];
  entries: CollationEntry[];
  corrections?: CollationCorrection[];
  documents: { submissionId: string }[];
};

export type CollationRow = {
  id: string;
  name: string;
  stateName?: string;
  totalPUs: number;
  reporting: number;
  approved: number;
  approvedSubmissions: number;
  includedSubmissions: number;
  withheldSubmissions: number;
  missing: number;
  coverage: number;
  votes: Record<string, number>;
  total: number;
  leader: string;
  hasResults: boolean;
};

export type ResultArithmeticOptions = {
  registeredVoters?: number;
  partyIds?: ReadonlySet<string>;
};

/**
 * Check the four figures on an EC8A without using OCR or AI-extracted values.
 * The returned issues are validation errors; callers decide whether a record
 * is eligible for human approval or aggregation.
 */
export function resultArithmeticIssues(
  submission: CollationSubmission,
  entries: CollationEntry[],
  options: ResultArithmeticOptions = {},
): string[] {
  const issues: string[] = [];
  const figures: [string, number][] = [
    ["accreditation", submission.accreditation],
    ["total valid votes", submission.totalValidVotes],
    ["rejected votes", submission.rejectedVotes],
    ["total votes cast", submission.totalVotesCast],
  ];
  const invalidFigures = figures.filter(([, value]) => !Number.isSafeInteger(value) || value < 0);
  if (invalidFigures.length) {
    issues.push(`Invalid non-negative integer figure(s): ${invalidFigures.map(([name]) => name).join(", ")}.`);
  }

  const invalidEntries = entries.filter((entry) => !Number.isSafeInteger(entry.votes) || entry.votes < 0);
  if (invalidEntries.length) issues.push("Party entries must contain non-negative integer votes.");

  const entryTotal = entries.reduce(
    (sum, entry) => sum + (Number.isSafeInteger(entry.votes) && entry.votes >= 0 ? entry.votes : 0),
    0,
  );
  if (!Number.isSafeInteger(entryTotal) || entryTotal !== submission.totalValidVotes) {
    issues.push(`Party totals (${entryTotal}) do not reconcile with total valid votes (${submission.totalValidVotes}).`);
  }
  if (submission.totalValidVotes + submission.rejectedVotes !== submission.totalVotesCast) {
    issues.push("Valid + rejected votes do not equal total votes cast.");
  }
  if (submission.accreditation < submission.totalVotesCast) {
    issues.push("Accreditation figure is lower than total votes cast.");
  }

  const seenParties = new Set<string>();
  const duplicateParties = new Set<string>();
  for (const entry of entries) {
    if (seenParties.has(entry.partyId)) duplicateParties.add(entry.partyId);
    seenParties.add(entry.partyId);
  }
  if (duplicateParties.size) issues.push(`Duplicate party entries: ${[...duplicateParties].sort().join(", ")}.`);

  if (options.partyIds) {
    const unknownParties = [...new Set(entries.map((entry) => entry.partyId).filter((id) => !options.partyIds?.has(id)))].sort();
    if (unknownParties.length) issues.push(`Unknown party ID(s): ${unknownParties.join(", ")}.`);
  }

  if (options.registeredVoters !== undefined) {
    if (!Number.isSafeInteger(options.registeredVoters) || options.registeredVoters < 0) {
      issues.push("Registered voters must be a non-negative integer.");
    } else {
      if (submission.totalVotesCast > options.registeredVoters) {
        issues.push(`Over-voting detected: total votes cast (${submission.totalVotesCast}) exceeds registered voters (${options.registeredVoters}).`);
      }
      if (submission.accreditation > options.registeredVoters) {
        issues.push(`Accreditation figure (${submission.accreditation}) exceeds registered voters (${options.registeredVoters}).`);
      }
    }
  }

  return issues;
}

type Ancestry = { wardId: string; lgaId: string; stateId: string };

export function isCurrentApprovedSubmission(submission: CollationSubmission) {
  return submission.status === "approved" && !submission.supersededAt && !submission.supersededById;
}

function correctionCollationIssues(d: CollationDataset, submissionsById: Map<string, CollationSubmission>) {
  const issues = new Map<string, string[]>();
  const add = (submissionId: string | undefined, message: string) => {
    if (!submissionId) return;
    const rows = issues.get(submissionId) ?? [];
    rows.push(message);
    issues.set(submissionId, rows);
  };
  const corrections = d.corrections ?? [];
  const bySubmission = new Map<string, CollationCorrection>();
  const duplicateSubmissionLinks = new Set<string>();
  const approvedByPrevious = new Map<string, CollationCorrection[]>();
  for (const correction of corrections) {
    if (correction.submissionId) {
      if (bySubmission.has(correction.submissionId)) duplicateSubmissionLinks.add(correction.submissionId);
      else bySubmission.set(correction.submissionId, correction);
    }
    if (correction.status === "approved" && correction.kind !== "correction_request") {
      const rows = approvedByPrevious.get(correction.previousSubmissionId) ?? [];
      rows.push(correction);
      approvedByPrevious.set(correction.previousSubmissionId, rows);
    }
  }

  for (const correction of corrections) {
    const previous = submissionsById.get(correction.previousSubmissionId);
    const original = submissionsById.get(correction.originalSubmissionId);
    const corrected = correction.submissionId ? submissionsById.get(correction.submissionId) : undefined;
    if (!previous || !original || (correction.submissionId && !corrected)) {
      add(previous?.id ?? correction.previousSubmissionId, "Correction link is invalid or incomplete; affected approved records are withheld.");
      add(corrected?.id, "Correction link is invalid or incomplete; affected approved records are withheld.");
      continue;
    }
    if (previous.pollingUnitId !== original.pollingUnitId || previous.electionId !== original.electionId) {
      add(previous.id, "Correction link crosses election or polling-unit boundaries.");
      add(corrected?.id, "Correction link crosses election or polling-unit boundaries.");
    }
    if (correction.kind !== "correction_request" && !correction.submissionId) {
      add(previous.id, "Correction record is missing its corrected submission; record withheld.");
    }
    if (correction.kind === "correction_request" && correction.submissionId) {
      add(corrected?.id ?? previous.id, "Correction request is incorrectly linked to a corrected submission.");
    }
    if (!corrected) continue;
    if (corrected.correctionOfId !== correction.previousSubmissionId) {
      add(corrected.id, "Corrected submission does not link to the correction's target record.");
    }
    if (corrected.pollingUnitId !== previous.pollingUnitId || corrected.electionId !== previous.electionId) {
      add(corrected.id, "Corrected submission crosses election or polling-unit boundaries.");
    }
    if (correction.status === "approved") {
      if (corrected.status !== "approved") {
        add(previous.id, "An approved correction is not backed by a current approved submission.");
      }
      if (previous.status !== "superseded" || previous.supersededById !== corrected.id || !previous.supersededAt) {
        add(previous.id, "Approved correction does not have matching supersession metadata on its target.");
        add(corrected.id, "Approved correction does not have matching supersession metadata on its target.");
      }
    }
    if ((correction.status === "pending" || correction.status === "rejected") && corrected.status === "approved") {
      add(corrected.id, "Correction submission is approved without an approved correction decision.");
    }
    if (correction.status === "superseded" && corrected.status !== "superseded") {
      add(corrected.id, "Superseded correction record has inconsistent submission metadata.");
    }
  }

  for (const submissionId of duplicateSubmissionLinks) {
    add(submissionId, "Multiple correction records link to the same corrected submission; ambiguity is withheld.");
    const correction = bySubmission.get(submissionId);
    if (correction) add(correction.previousSubmissionId, "Multiple correction records link to the same corrected submission; ambiguity is withheld.");
  }

  for (const [previousId, rows] of approvedByPrevious) {
    if (rows.length < 2) continue;
    add(previousId, "Multiple approved corrections target the same record; ambiguity is withheld.");
    for (const correction of rows) {
      const corrected = correction.submissionId ? submissionsById.get(correction.submissionId) : undefined;
      if (corrected?.status === "approved") add(corrected.id, "Multiple approved corrections target the same record; ambiguity is withheld.");
    }
  }

  for (const submission of d.submissions) {
    if (submission.status === "approved" && (submission.supersededAt || submission.supersededById)) {
      add(submission.id, "Approved status conflicts with supersession metadata; record withheld.");
    }
    if (submission.status === "approved" && submission.correctionOfId) {
      const correction = bySubmission.get(submission.id);
      if (!correction || correction.status !== "approved") {
        add(submission.id, "Approved correction submission has no approved linked correction record; record withheld.");
      }
    }
  }
  return issues;
}

function makeContext(d: CollationDataset) {
  const electionIds = new Set(d.submissions.map(s => s.electionId).filter((id): id is string => !!id));
  if (electionIds.size > 1) throw new Error("Collation requires a single election.");
  const pollingUnitsById = new Map(d.pollingUnits.map((pu) => [pu.id, pu]));
  const wardsById = new Map(d.wards.map((ward) => [ward.id, ward]));
  const lgAsById = new Map(d.lgas.map((lga) => [lga.id, lga]));
  const partyIds = new Set(d.parties.map((party) => party.id));
  const entriesBySubmission = new Map<string, CollationEntry[]>();
  for (const entry of d.entries) {
    const entries = entriesBySubmission.get(entry.submissionId) ?? [];
    entries.push(entry);
    entriesBySubmission.set(entry.submissionId, entries);
  }

  const submissionsById = new Map(d.submissions.map((submission) => [submission.id, submission]));
  const correctionIssues = correctionCollationIssues(d, submissionsById);
  const documented = new Set(d.documents.map(document => document.submissionId));
  const approvedByPollingUnit = new Map<string, CollationSubmission[]>();
  for (const submission of d.submissions) {
    if (submission.status !== "approved") continue;
    const rows = approvedByPollingUnit.get(submission.pollingUnitId) ?? [];
    rows.push(submission);
    approvedByPollingUnit.set(submission.pollingUnitId, rows);
  }

  const statesById = new Map(d.states.map((state) => [state.id, state]));
  const hierarchyIssuesByPu = new Map<string, string[]>();
  for (const pu of d.pollingUnits) {
    const ward = wardsById.get(pu.wardId);
    const lga = ward ? lgAsById.get(ward.lgaId) : undefined;
    const state = lga ? statesById.get(lga.stateId) : undefined;
    const issues: string[] = [];
    if (!ward) issues.push(`Ward '${pu.wardId}' is not registered.`);
    if (!lga) issues.push(`LGA for ward '${pu.wardId}' is not registered.`);
    if (!state) issues.push(`State for LGA '${lga?.id ?? pu.lgaId}' is not registered.`);
    if (ward && ward.lgaId !== pu.lgaId) issues.push("Polling unit and ward disagree on LGA.");
    if (lga && lga.stateId !== pu.stateId) issues.push("Polling unit and LGA disagree on state.");
    if (issues.length) hierarchyIssuesByPu.set(pu.id, issues);
  }

  const issuesBySubmission = new Map<string, string[]>();
  for (const submission of d.submissions) {
    if (submission.status !== "approved") continue;
    const pu = pollingUnitsById.get(submission.pollingUnitId);
    const issues: string[] = [...(correctionIssues.get(submission.id) ?? [])];
    if (!submission.documentAttached || !documented.has(submission.id)) issues.push("Original result sheet is missing; record withheld from collation.");
    if (!pu) {
      issues.push("Polling unit not found; approved result withheld from collation.");
    } else {
      issues.push(...(hierarchyIssuesByPu.get(pu.id) ?? []));
      issues.push(...resultArithmeticIssues(submission, entriesBySubmission.get(submission.id) ?? [], {
        registeredVoters: pu.registeredVoters,
        partyIds,
      }));
      if ((approvedByPollingUnit.get(submission.pollingUnitId)?.length ?? 0) > 1) {
        issues.push("Multiple approved submissions exist for this polling unit; all are withheld pending correction.");
      }
    }
    issuesBySubmission.set(submission.id, issues);
  }

  const ancestry = new Map<string, Ancestry>();
  for (const pu of d.pollingUnits) {
    const ward = wardsById.get(pu.wardId);
    const lgaId = ward?.lgaId ?? pu.lgaId;
    const lga = lgAsById.get(lgaId);
    ancestry.set(pu.id, {
      wardId: ward?.id ?? pu.wardId,
      lgaId: lga?.id ?? lgaId,
      stateId: lga?.stateId ?? pu.stateId,
    });
  }

  return { pollingUnitsById, entriesBySubmission, issuesBySubmission, ancestry };
}

/** Approved records that are safe to include in mathematical collation. */
export function aggregationSubmissions(d: CollationDataset): CollationSubmission[] {
  const context = makeContext(d);
  return d.submissions.filter((submission) =>
    isCurrentApprovedSubmission(submission) && (context.issuesBySubmission.get(submission.id)?.length ?? 0) === 0,
  );
}

/** Approved records withheld because of ambiguity or failed validation. */
export function aggregationIssues(d: CollationDataset): { submissionId: string; issues: string[] }[] {
  const context = makeContext(d);
  return d.submissions
    .filter((submission) => submission.status === "approved")
    .flatMap((submission) => {
      const issues = context.issuesBySubmission.get(submission.id) ?? [];
      return issues.length ? [{ submissionId: submission.id, issues }] : [];
    });
}

function percentage(numerator: number, denominator: number) {
  return denominator > 0 ? (numerator / denominator) * 100 : 0;
}

function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareRows(a: CollationRow, b: CollationRow) {
  return b.total - a.total || compareText(a.name, b.name) || compareText(a.id, b.id);
}

/**
 * Collate the approved EC8A entries through the canonical Ward → LGA → State
 * hierarchy. Every level starts from the same eligible PU records, so their
 * party sums reconcile exactly. Missing areas have no results; a recorded
 * zero-vote result remains a real zero and is not confused with missing data.
 */
export function aggregateCollation(d: CollationDataset, level: CollationLevel): CollationRow[] {
  const context = makeContext(d);
  const includedIds = new Set(
    d.submissions
      .filter((submission) => isCurrentApprovedSubmission(submission) && (context.issuesBySubmission.get(submission.id)?.length ?? 0) === 0)
      .map((submission) => submission.id),
  );
  const partyIds = new Set(d.parties.map((party) => party.id));
  const submissionsByPu = new Map<string, typeof d.submissions>();
  for (const submission of d.submissions) {
    const rows = submissionsByPu.get(submission.pollingUnitId) ?? [];
    rows.push(submission);
    submissionsByPu.set(submission.pollingUnitId, rows);
  }
  const byWard = new Map<string, typeof d.pollingUnits>();
  const byLga = new Map<string, typeof d.pollingUnits>();
  const byState = new Map<string, typeof d.pollingUnits>();
  const addPu = (map: Map<string, typeof d.pollingUnits>, key: string, pu: CollationDataset["pollingUnits"][number]) => {
    const rows = map.get(key) ?? [];
    rows.push(pu);
    map.set(key, rows);
  };
  for (const pu of d.pollingUnits) {
    const ancestry = context.ancestry.get(pu.id);
    if (!ancestry) continue;
    addPu(byWard, ancestry.wardId, pu);
    addPu(byLga, ancestry.lgaId, pu);
    addPu(byState, ancestry.stateId, pu);
  }

  const statesById = new Map(d.states.map((state) => [state.id, state]));
  const lgAsById = new Map(d.lgas.map((lga) => [lga.id, lga]));
  const stateName = (stateId: string | undefined) => statesById.get(stateId ?? "")?.name;
  type Area = { id: string; name: string; stateName?: string; pus: typeof d.pollingUnits };
  let areas: Area[];
  if (level === "national") {
    areas = [{ id: "NG", name: "Nigeria", pus: d.pollingUnits }];
  } else if (level === "polling-unit") {
    areas = d.pollingUnits.map((pu) => ({
      id: pu.id,
      name: pu.name,
      stateName: stateName(context.ancestry.get(pu.id)?.stateId),
      pus: [pu],
    }));
  } else if (level === "ward") {
    areas = d.wards.map((ward) => ({
      id: ward.id,
      name: ward.name,
      stateName: stateName(lgAsById.get(ward.lgaId)?.stateId),
      pus: byWard.get(ward.id) ?? [],
    }));
  } else if (level === "lga") {
    areas = d.lgas.map((lga) => ({
      id: lga.id,
      name: lga.name,
      stateName: stateName(lga.stateId),
      pus: byLga.get(lga.id) ?? [],
    }));
  } else {
    areas = d.states.map((state) => ({ id: state.id, name: state.name, pus: byState.get(state.id) ?? [] }));
  }

  const rows = areas.map((area): CollationRow => {
    const areaSubmissions = area.pus.flatMap((pu) => submissionsByPu.get(pu.id) ?? []);
    const approved = areaSubmissions.filter((submission) => submission.status === "approved");
    const included = areaSubmissions.filter((submission) => includedIds.has(submission.id));
    const votes: Record<string, number> = {};
    d.parties.forEach((party) => { votes[party.id] = 0; });
    for (const submission of included) {
      for (const entry of context.entriesBySubmission.get(submission.id) ?? []) {
        if (partyIds.has(entry.partyId)) votes[entry.partyId] = (votes[entry.partyId] ?? 0) + entry.votes;
      }
    }
    const total = Object.values(votes).reduce((sum, value) => sum + value, 0);
    const reporting = new Set(areaSubmissions.map((submission) => submission.pollingUnitId)).size;
    const approvedPUs = new Set(included.map((submission) => submission.pollingUnitId)).size;
    const hasResults = included.length > 0;
    const ranked = d.parties
      .map((party) => ({ party, votes: votes[party.id] ?? 0 }))
      .sort((a, b) => b.votes - a.votes || compareText(a.party.abbreviation, b.party.abbreviation));
    const leaders = ranked.filter((row) => row.votes === ranked[0]?.votes);
    const leader = hasResults && total > 0
      ? leaders.length === 1 ? leaders[0].party.abbreviation : "Tied"
      : "—";

    return {
      id: area.id,
      name: area.name,
      stateName: area.stateName,
      totalPUs: area.pus.length,
      reporting,
      approved: approvedPUs,
      approvedSubmissions: approved.length,
      includedSubmissions: included.length,
      withheldSubmissions: approved.length - included.length,
      missing: Math.max(0, area.pus.length - reporting),
      coverage: percentage(reporting, area.pus.length),
      votes,
      total,
      leader,
      hasResults,
    };
  });

  return rows.sort(compareRows);
}
