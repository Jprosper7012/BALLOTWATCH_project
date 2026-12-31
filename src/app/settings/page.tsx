import { getDataset } from "@/lib/data";
import { PageHeader, Card, Stat, Badge, Note } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const d = await getDataset();
  const groups = [...new Set(d.settings.map((x) => x.category))];
  const controls = [
    ["Encryption in transit and at rest", "Configure and verify TLS, encrypted storage and encrypted backups in the deployment environment."],
    ["Role-based access control", "Server-side permissions and geographic scope checks are implemented."],
    ["Multi-factor authentication", "Web sign-in requires a second factor or recovery code."],
    ["Session expiration", "Web and mobile sessions expire after eight hours."],
    ["Device registration", "Device binding and remote device management are coming soon."],
    ["Evidence storage", "Production requires a private storage bucket and appropriate access controls."],
    ["Rate limiting", "Login limits are implemented. Configure edge protection before production."],
    ["Audit trail", "Security events are hash-chained. Maintain independent checkpoints and backups."],
    ["Data protection review", "Complete a privacy and regulatory review before processing real data."],
    ["Independent security testing", "Schedule penetration testing and disaster recovery exercises before production."],
  ];
  return (
    <>
      <PageHeader eyebrow="System configuration" title="Settings" description="Platform configuration, election setup, geospatial tolerances, security posture and compliance notes." />
      <div className="mb-4"><Note tone="warn"><strong>Platform status.</strong> This is an independent, technically auditable election information management and monitoring environment. It is not an official INEC system and does not replace official result transmission, declaration or certification.</Note></div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-4">
        <Stat label="Configured elections" value={d.elections.length} meta={`${d.elections.filter(e => e.isActive).length} active`} />
        <Stat label="Configuration keys" value={d.settings.length} meta={`${groups.length} categories`} />
        <Stat label="Security controls" value={controls.length} meta="Deployment checklist" />
        <Stat label="Snapshot versions" value={d.snapshots.length} meta="Versioned aggregations" />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-4">
        <Card title="Election configuration" sub="Multiple elections and election types supported" bodyClass="p-0">
          <div className="divide-y divide-[var(--line)]">{d.elections.map((e) => <div key={e.id} className="px-5 py-4"><div className="flex items-center justify-between gap-2"><span className="text-[12.5px] font-semibold">{e.title}</span><Badge tone={e.isActive ? "good" : "neutral"} dot>{e.isActive ? "Active" : e.status}</Badge></div><div className="text-[11.5px] text-[var(--ink-2)] mt-1">{e.type} · {e.electionDate}</div><div className="text-[11px] text-[var(--muted)] mt-1.5">{e.description}</div></div>)}</div>
        </Card>
        <Card title="Configuration values" sub="Stored reference values. Changes require an approved configuration process." bodyClass="p-0">
          <div className="divide-y divide-[var(--line)]">{d.settings.map((x) => <div key={x.key} className="px-5 py-3 flex items-center justify-between gap-3"><div><div className="text-[12px] font-medium">{x.label}</div><div className="eyebrow text-[9px] mt-1">{x.category} · {x.key}</div>{x.description && <div className="text-[10.5px] text-[var(--muted)] mt-1">{x.description}</div>}</div><span className="mono text-[11.5px] font-semibold text-[var(--accent)] whitespace-nowrap">{String(x.value)}</span></div>)}</div>
        </Card>
      </div>
      <Card title="Security & compliance baseline" sub="Deployment checklist. Infrastructure controls require independent verification before production.">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-4">{controls.map(([title, detail]) => <div key={title} className="flex gap-3"><span className="mt-1 w-4 h-4 shrink-0 rounded-full border border-[var(--line-strong)] text-[var(--muted)] flex items-center justify-center text-[9px] font-bold">i</span><div><div className="text-[12px] font-semibold">{title}</div><div className="text-[11px] text-[var(--ink-2)] mt-0.5 leading-relaxed">{detail}</div></div></div>)}</div>
      </Card>
    </>
  );
}
