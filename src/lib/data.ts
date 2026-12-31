import { principal } from "../../auth-security/security";
import { scopedDataset } from "../../auth-security/scoped-data";
import { SecurityError } from "../../auth-security/policy";
import { db } from "@/db";
import * as s from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";
import { getElectionPreference } from "@/lib/election";

export type Dataset = {
  roles: (typeof s.roles.$inferSelect)[];
  users: (typeof s.users.$inferSelect)[];
  elections: (typeof s.elections.$inferSelect)[];
  parties: (typeof s.parties.$inferSelect)[];
  candidates: (typeof s.candidates.$inferSelect)[];
  states: (typeof s.states.$inferSelect)[];
  lgas: (typeof s.lgas.$inferSelect)[];
  wards: (typeof s.wards.$inferSelect)[];
  pollingUnits: (typeof s.pollingUnits.$inferSelect)[];
  assignments: (typeof s.agentAssignments.$inferSelect)[];
  submissions: (typeof s.resultSubmissions.$inferSelect)[];
  entries: (typeof s.resultEntries.$inferSelect)[];
  documents: (typeof s.resultDocuments.$inferSelect)[];
  ocrs: (typeof s.ocrExtractions.$inferSelect)[];
  verifications: (typeof s.verificationRecords.$inferSelect)[];
  corrections: (typeof s.correctionRecords.$inferSelect)[];
  correctionEvents: (typeof s.correctionEvents.$inferSelect)[];
  gps: (typeof s.gpsObservations.$inferSelect)[];
  incidents: (typeof s.incidentReports.$inferSelect)[];
  incidentUpdates: (typeof s.incidentUpdates.$inferSelect)[];
  notifications: (typeof s.notifications.$inferSelect)[];
  syncQueue: (typeof s.syncQueue.$inferSelect)[];
  auditLogs: (typeof s.auditLogs.$inferSelect)[];
  snapshots: (typeof s.aggregationSnapshots.$inferSelect)[];
  reports: (typeof s.generatedReports.$inferSelect)[];
  settings: (typeof s.settings.$inferSelect)[];
};

export async function getDataset(): Promise<Dataset> {
  const p=await principal();
  if(!p) throw new SecurityError(401,"Sign in required");
  await ensureSeeded();
  const [
    roles, users, elections, parties, candidates, states, lgas, wards, pollingUnits,
    assignments, submissions, entries, documents, ocrs, verifications, corrections, correctionEvents, gps, incidents,
    incidentUpdates, notifications, syncQueue, auditLogs, snapshots, reports, settings,
  ] = await Promise.all([
    db.select().from(s.roles), db.select().from(s.users), db.select().from(s.elections),
    db.select().from(s.parties), db.select().from(s.candidates), db.select().from(s.states),
    db.select().from(s.lgas), db.select().from(s.wards), db.select().from(s.pollingUnits),
    db.select().from(s.agentAssignments), db.select().from(s.resultSubmissions),
    db.select().from(s.resultEntries), db.select().from(s.resultDocuments),
    db.select().from(s.ocrExtractions), db.select().from(s.verificationRecords),
    db.select().from(s.correctionRecords), db.select().from(s.correctionEvents),
    db.select().from(s.gpsObservations), db.select().from(s.incidentReports),
    db.select().from(s.incidentUpdates), db.select().from(s.notifications),
    db.select().from(s.syncQueue), db.select().from(s.auditLogs),
    db.select().from(s.aggregationSnapshots), db.select().from(s.generatedReports),
    db.select().from(s.settings),
  ]);
  const data: Dataset = {
    roles, users, elections, parties, candidates, states, lgas, wards, pollingUnits,
    assignments, submissions, entries, documents, ocrs, verifications, corrections, correctionEvents, gps, incidents,
    incidentUpdates, notifications, syncQueue, auditLogs, snapshots, reports, settings,
  };
  const { selectedElectionId } = await getElectionPreference();
  const submissionsForElection = data.submissions.filter(row => row.electionId === selectedElectionId);
  const submissionIds = new Set(submissionsForElection.map(row => row.id));
  const incidentsForElection = data.incidents.filter(row => row.electionId === selectedElectionId && selectedElectionId !== null);
  const incidentIds = new Set(incidentsForElection.map(row => row.id));
  const correctionsForElection = data.corrections.filter(row => submissionIds.has(row.originalSubmissionId));
  const correctionIds = new Set(correctionsForElection.map(row => row.id));
  const clientIds = new Set([...submissionsForElection.map(row => row.clientId), ...incidentsForElection.map(row => row.clientId)].filter(Boolean));
  return scopedDataset({
    ...data,
    candidates: data.candidates.filter(row => row.electionId === selectedElectionId),
    assignments: data.assignments.filter(row => row.electionId === selectedElectionId),
    submissions: submissionsForElection,
    entries: data.entries.filter(row => submissionIds.has(row.submissionId)),
    documents: data.documents.filter(row => submissionIds.has(row.submissionId)),
    ocrs: data.ocrs.filter(row => submissionIds.has(row.submissionId)),
    verifications: data.verifications.filter(row => submissionIds.has(row.submissionId)),
    corrections: correctionsForElection,
    correctionEvents: data.correctionEvents.filter(row => correctionIds.has(row.correctionId)),
    gps: data.gps.filter(row => row.submissionId !== null && submissionIds.has(row.submissionId)),
    incidents: incidentsForElection,
    incidentUpdates: data.incidentUpdates.filter(row => incidentIds.has(row.incidentId)),
    syncQueue: data.syncQueue.filter(row => clientIds.has(row.clientId)),
    snapshots: data.snapshots.filter(row => row.electionId === selectedElectionId),
    reports: data.reports.filter(row => row.electionId === selectedElectionId && selectedElectionId !== null),
  }, p);
}

export { STATUS_LABELS, STATUS_TONES, APPROVED, fmt, pct, fmtDate, timeAgo } from "@/lib/format";
