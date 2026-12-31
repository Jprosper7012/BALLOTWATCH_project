import { getDataset, fmt } from "@/lib/data";
import { summary } from "@/lib/analytics";
import { PageHeader, Stat, Note } from "@/components/ui";
import { getElectionPreference } from "@/lib/election";
import { principal } from "../../../auth-security/security";
import { FieldConsole } from "@/components/field-console";

export const dynamic = "force-dynamic";

export default async function FieldPage() {
  const d = await getDataset();
  const s = summary(d);
  const p=await principal();
  const units = d.pollingUnits.map((p) => ({
    id: p.id, code: p.code, name: p.name,
    lga: d.lgas.find((x) => x.id === p.lgaId)?.name ?? "", state: d.states.find((x) => x.id === p.stateId)?.name ?? "",
    lat: p.latitude, lon: p.longitude,
    electionIds: d.assignments.filter(a => a.pollingUnitId === p.id && a.status === "active").map(a => a.electionId),
  }));
  const preference = await getElectionPreference();
  const agents = p ? [{id:p.id,name:p.name}] : [];
  return (
    <>
      <PageHeader eyebrow="Application A · Field agent application" title="Field console" description="Offline-first polling unit data collection, GPS capture, result sheet ingestion, incident reporting and idempotent synchronisation." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-4">
        <Stat label="Assigned agents" value={fmt(agents.length)} meta="Active field accounts" />
        <Stat label="Available units" value={fmt(units.length)} meta="Cached assignment subset" />
        <Stat label="Synced submissions" value={fmt(s.syncRecords)} meta="Offline queue acknowledgements" tone="good" />
        <Stat label="Reporting interface" value="Web" meta="USSD / SMS coming soon" />
      </div>
      <div className="mb-4"><Note tone="accent">This console emulates the mobile application in the browser. The browser queues report data while offline and attempts to sync when connectivity returns. In production, unsent reports are held in memory only. Keep this page open until synced. Documents require a connection.</Note></div>
      <FieldConsole units={units} selectedElectionId={preference.selectedElectionId} elections={d.elections.map(e => ({ id: e.id, title: e.title, active: e.isActive }))} unrestricted={p?.role === "super_administrator"} agents={agents} parties={d.parties.map((p) => ({ id: p.id, abbreviation: p.abbreviation }))} />
    </>
  );
}
