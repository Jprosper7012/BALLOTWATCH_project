import { SecurityError } from "../../auth-security/policy";
import type { Dataset } from "@/lib/data";

export type ReportScope =
  | `state:${string}`
  | "National"
  | "Lagos"
  | "Kano"
  | "Rivers"
  | "FCT Abuja"
  | "All LGAs"
  | "Open cases";

const OPEN_SUBMISSION_STATUSES = new Set([
  "received",
  "processing",
  "awaiting_verification",
  "disputed",
]);

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isReportScope(value: string): value is ReportScope {
  return ["National", "Lagos", "Kano", "Rivers", "FCT Abuja", "All LGAs", "Open cases"].includes(value) || /^state:[A-Za-z0-9_-]{1,100}$/.test(value);
}

function findStateId(d: Dataset, scope: string) {
  if (scope.startsWith("state:")) return d.states.find(item => item.id === scope.slice(6))?.id ?? null;
  const wanted = normalize(scope);

  const state = d.states.find((item) => {
    const name = normalize(item.name);

    if (wanted === "fctabuja") {
      return (
        name === "fctabuja" ||
        name === "fct" ||
        name === "abuja" ||
        name.includes("federalcapitalterritory")
      );
    }

    return name === wanted || name === `${wanted}state`;
  });

  return state?.id ?? null;
}

export function filterDatasetByScope(
  d: Dataset,
  scope: ReportScope,
): Dataset {
  if (scope === "National" || scope === "All LGAs") {
    return d;
  }

  if (scope === "Open cases") {
    const openSubmissions = d.submissions.filter((submission) =>
      OPEN_SUBMISSION_STATUSES.has(submission.status),
    );

    const openIncidents = d.incidents.filter(
      (incident) => incident.status !== "resolved",
    );

    const submissionIds = new Set(openSubmissions.map((item) => item.id));

    const pollingUnitIds = new Set([
      ...openSubmissions.map((item) => item.pollingUnitId),
      ...openIncidents
        .map((item) => item.pollingUnitId)
        .filter((id): id is string => Boolean(id)),
    ]);

    const pollingUnits = d.pollingUnits.filter((unit) =>
      pollingUnitIds.has(unit.id),
    );

    const stateIds = new Set(pollingUnits.map((unit) => unit.stateId));
    const lgaIds = new Set(pollingUnits.map((unit) => unit.lgaId));
    const wardIds = new Set(pollingUnits.map((unit) => unit.wardId));

    const agentIds = new Set([
      ...openSubmissions
        .map((item) => item.agentId)
        .filter((id): id is string => Boolean(id)),
      ...openIncidents
        .map((item) => item.agentId)
        .filter((id): id is string => Boolean(id)),
    ]);

    const assignments = d.assignments.filter((item) =>
      pollingUnitIds.has(item.pollingUnitId),
    );

    assignments.forEach((item) => agentIds.add(item.userId));

    const clientIds = new Set(
      openSubmissions
        .map((item) => item.clientId)
        .filter((id): id is string => Boolean(id)),
    );

    return {
      ...d,
      states: d.states.filter((item) => stateIds.has(item.id)),
      lgas: d.lgas.filter((item) => lgaIds.has(item.id)),
      wards: d.wards.filter((item) => wardIds.has(item.id)),
      pollingUnits,
      users: d.users.filter((item) => agentIds.has(item.id)),
      assignments,
      submissions: openSubmissions,
      entries: d.entries.filter((item) => submissionIds.has(item.submissionId)),
      documents: d.documents.filter((item) => submissionIds.has(item.submissionId)),
      ocrs: d.ocrs.filter((item) => submissionIds.has(item.submissionId)),
      verifications: d.verifications.filter((item) => submissionIds.has(item.submissionId)),
      gps: d.gps.filter(
        (item) => item.submissionId && submissionIds.has(item.submissionId),
      ),
      incidents: openIncidents,
      syncQueue: d.syncQueue.filter((item) => clientIds.has(item.clientId)),
      reports: d.reports.filter((item) => item.scope === "Open cases"),
    };
  }

  const stateId = findStateId(d, scope);

  if (!stateId) {
    throw new SecurityError(400, "State is outside the available scope.");
  }

  const lgas = d.lgas.filter((item) => item.stateId === stateId);
  const lgaIds = new Set(lgas.map((item) => item.id));

  const wards = d.wards.filter((item) => lgaIds.has(item.lgaId));
  const wardIds = new Set(wards.map((item) => item.id));

  const pollingUnits = d.pollingUnits.filter(
    (item) => item.stateId === stateId || lgaIds.has(item.lgaId),
  );

  const pollingUnitIds = new Set(pollingUnits.map((item) => item.id));

  const submissions = d.submissions.filter((item) =>
    pollingUnitIds.has(item.pollingUnitId),
  );

  const submissionIds = new Set(submissions.map((item) => item.id));

  const assignments = d.assignments.filter((item) =>
    pollingUnitIds.has(item.pollingUnitId),
  );

  const assignedUserIds = new Set(assignments.map((item) => item.userId));

  return {
    ...d,
    states: d.states.filter((item) => item.id === stateId),
    lgas,
    wards,
    pollingUnits,
    users: d.users.filter(
      (item) =>
        item.stateId === stateId ||
        (item.lgaId !== null && lgaIds.has(item.lgaId)) ||
        assignedUserIds.has(item.id),
    ),
    assignments,
    submissions,
    entries: d.entries.filter((item) => submissionIds.has(item.submissionId)),
    documents: d.documents.filter((item) => submissionIds.has(item.submissionId)),
    ocrs: d.ocrs.filter((item) => submissionIds.has(item.submissionId)),
    verifications: d.verifications.filter((item) => submissionIds.has(item.submissionId)),
    gps: d.gps.filter(
      (item) => item.submissionId && submissionIds.has(item.submissionId),
    ),
    incidents: d.incidents.filter(
      (item) => item.pollingUnitId && pollingUnitIds.has(item.pollingUnitId),
    ),
    syncQueue: d.syncQueue.filter((item) =>
      submissions.some(
        (submission) => submission.clientId === item.clientId,
      ),
    ),
    reports: d.reports.filter((item) => item.scope === scope),
  };
}
