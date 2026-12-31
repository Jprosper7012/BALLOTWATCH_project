import type { Dataset } from "@/lib/data";
import type { Principal } from "./security";
import { inScope } from "./scope";
export function scopedDataset(d:Dataset,p:Principal):Dataset {
 const scoped=["state_administrator","lga_coordinator","ward_coordinator","field_agent"].includes(p.role);
 if(!scoped) return d;
 const assigned=new Set(d.assignments.filter(a=>a.userId===p.id && a.status==="active").map(a=>a.pollingUnitId));
 const units=d.pollingUnits.filter(u=>p.role==="field_agent"?assigned.has(u.id):inScope(p,u));
 const unitIds=new Set(units.map(u=>u.id)), subIds=new Set(d.submissions.filter(s=>unitIds.has(s.pollingUnitId)).map(s=>s.id));
 const incidentIds=new Set(d.incidents.filter(i=>i.pollingUnitId && unitIds.has(i.pollingUnitId)).map(i=>i.id));
 const lgaIds=new Set(units.map(u=>u.lgaId)), wardIds=new Set(units.map(u=>u.wardId)), stateIds=new Set(units.map(u=>u.stateId));
 return {...d,
  users:d.users.filter(u=>u.id===p.id),pollingUnits:units,
  states:d.states.filter(s=>stateIds.has(s.id)),lgas:d.lgas.filter(l=>lgaIds.has(l.id)),wards:d.wards.filter(w=>wardIds.has(w.id)),
  assignments:d.assignments.filter(a=>a.userId===p.id && unitIds.has(a.pollingUnitId)),
  corrections:d.corrections.filter(c=>subIds.has(c.originalSubmissionId)),
  correctionEvents:d.correctionEvents.filter(e=>d.corrections.some(c=>c.id===e.correctionId && subIds.has(c.originalSubmissionId))),
  submissions:d.submissions.filter(s=>subIds.has(s.id)),entries:d.entries.filter(e=>subIds.has(e.submissionId)),
  documents:d.documents.filter(x=>subIds.has(x.submissionId)),ocrs:d.ocrs.filter(x=>subIds.has(x.submissionId)),
  verifications:d.verifications.filter(x=>subIds.has(x.submissionId)),gps:d.gps.filter(x=>x.submissionId && subIds.has(x.submissionId)),
  incidents:d.incidents.filter(i=>incidentIds.has(i.id)),incidentUpdates:d.incidentUpdates.filter(i=>incidentIds.has(i.incidentId)),
  notifications:[],syncQueue:[],auditLogs:[],snapshots:[],reports:d.reports.filter(r=>r.generatedBy===p.id)
 };
}
