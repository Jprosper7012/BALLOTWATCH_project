export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const VERIFICATION_ROLES = [
  "super_administrator",
  "verification_officer",
  "national_administrator",
  "lga_coordinator",
  "state_administrator",
] as const;

// Agency and other-agency monitors must also be registered field agents or
// observers. A job title or technical-support role is not sufficient.
export const FIELD_ACTOR_ROLES = [
  "field_agent",
  "observer",
  "party_agent",
  "agency_monitor",
  "other_agency_monitor",
] as const;

export type CorrectionChainSubmission = {
  id: string;
  electionId: string;
  pollingUnitId: string;
  agentId?: string | null;
  status: string;
  correctionOfId?: string | null;
  supersededById?: string | null;
  supersededAt?: unknown;
};

export type CorrectionChainRecord = {
  id: string;
  originalSubmissionId: string;
  previousSubmissionId: string;
  submissionId: string | null;
  kind?: string;
  status: string;
  actorId?: string;
};

export function isCurrentApprovedCorrectionTarget(submission: CorrectionChainSubmission) {
  return submission.status === "approved" && !submission.supersededAt && !submission.supersededById;
}

/**
 * Validate that a correction targets the current approved record in one
 * uninterrupted chain rooted at the supplied original submission.
 */
export function correctionChainIssues(
  original: CorrectionChainSubmission | undefined,
  previous: CorrectionChainSubmission | undefined,
  submissions: CorrectionChainSubmission[],
  corrections: CorrectionChainRecord[],
) {
  const issues: string[] = [];
  if (!original) return ["The original submission does not exist."];
  if (!previous) return ["The correction target does not exist."];
  if (original.correctionOfId) issues.push("originalSubmissionId must identify the root original submission, not a correction.");
  if (original.pollingUnitId !== previous.pollingUnitId || original.electionId !== previous.electionId) {
    issues.push("The original and correction target must belong to the same election and polling unit.");
  }
  if (!isCurrentApprovedCorrectionTarget(previous)) {
    issues.push("The correction target must be the current approved record; pending, rejected and superseded records cannot be corrected.");
  }

  const byId = new Map(submissions.map((submission) => [submission.id, submission]));
  let current = previous;
  const visited = new Set<string>();
  while (current.id !== original.id) {
    if (visited.has(current.id)) {
      issues.push("The correction chain contains a cycle.");
      break;
    }
    visited.add(current.id);
    const parentId = current.correctionOfId;
    if (!parentId) {
      issues.push("The correction target is not linked to the original submission.");
      break;
    }
    const parent = byId.get(parentId);
    if (!parent) {
      issues.push(`Correction link ${parentId} does not exist.`);
      break;
    }
    if (parent.pollingUnitId !== original.pollingUnitId || parent.electionId !== original.electionId) {
      issues.push("Every record in the correction chain must belong to the same election and polling unit.");
      break;
    }
    if (parent.id === current.id || visited.has(parent.id)) {
      issues.push("The correction chain contains a cycle.");
      break;
    }
    const linked = corrections.some((correction) =>
      correction.submissionId === current.id
      && correction.originalSubmissionId === original.id
      && correction.previousSubmissionId === parent.id
      && (current.id === previous.id ? correction.status === "approved" : correction.status === "superseded"));
    if (!linked) {
      issues.push(`Correction link for '${current.id}' is missing or has not been approved.`);
      break;
    }
    if (current.id !== previous.id && current.status !== "superseded") {
      issues.push("An earlier correction in the chain is not marked superseded.");
      break;
    }
    if (parent.id !== original.id && parent.status !== "superseded") {
      issues.push("An earlier correction in the chain is not marked superseded.");
      break;
    }
    if (parent.id === original.id && parent.status !== "superseded") {
      issues.push("The root original is not marked superseded after an approved correction.");
      break;
    }
    if (parent.supersededById !== current.id || !parent.supersededAt) {
      issues.push("The correction chain has inconsistent supersession metadata.");
      break;
    }
    current = parent;
  }

  return [...new Set(issues)];
}

export function fieldActorHasPollingUnitScope(
  actor: { stateId?: string | null; lgaId?: string | null },
  pollingUnit: { stateId: string; lgaId: string },
  hasActiveAssignment: boolean,
) {
  return hasActiveAssignment && (!actor.stateId || actor.stateId === pollingUnit.stateId) && (!actor.lgaId || actor.lgaId === pollingUnit.lgaId);
}
