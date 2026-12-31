import Link from "next/link";
import { getDataset, fmt, fmtDate, pct, STATUS_LABELS, STATUS_TONES } from "@/lib/data";
import { summary, partyTotals, progressTimeline, collationBy, incidentSummary } from "@/lib/analytics";
import { Card, Stat, Badge, Progress, Note, StatusBadge, LineChart, PartyBars, Sparkline } from "@/components/ui";
import { Icon } from "@/components/icons";
import { OverviewTabs } from "@/components/overview-tabs";
import { getElectionPreference } from "@/lib/election";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const d = await getDataset();
  const s = summary(d);
  const election = await getElectionPreference();
  const electionTitle = election.elections.find(e => e.id === election.selectedElectionId)?.title;
  const parties = partyTotals(d);
  const timeline = progressTimeline(d);
  const states = collationBy(d, "state");
  const inc = incidentSummary(d);
  const recent = [...d.submissions].sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()).slice(0, 7);
  const audit = [...d.auditLogs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 5);

  return (
    <>
      <section className="coverage-hero" aria-labelledby="overview-title">
        <div className="coverage-intro">
          <div className="coverage-context"><span className="coverage-context-mark" />{electionTitle ?? "No active election selected"}</div>
          <h1 id="overview-title">Election overview</h1>
          <p>Independent reporting and verification for your authorised scope.</p>
          <div className="coverage-actions">
            <Link href="/api/export?type=overview" className="btn"><Icon name="download" size={15} /> Export summary</Link>
            <Badge tone="info" dot>Independent monitoring</Badge>
          </div>
        </div>
        <div className="coverage-readout">
          <div className="coverage-heading"><span>Reporting coverage</span><span className="coverage-percent">{s.coverage.toFixed(1)}%</span></div>
          <div className="coverage-track" role="progressbar" aria-label="Reporting coverage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(s.coverage.toFixed(1))}>
            <div className="coverage-fill" style={{ width: Math.max(0, Math.min(100, s.coverage)) + "%" }} />
          </div>
          <div className="coverage-legend">
            <span><i className="coverage-key reported" />{fmt(s.reportingPUs)} reported</span>
            <span><i className="coverage-key waiting" />{fmt(s.missingPUs)} awaiting report</span>
          </div>
          <div className="coverage-total">Of {fmt(s.totalPUs)} registered polling units</div>
        </div>
      </section>
      <OverviewTabs />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <Stat label="Approved for aggregation" value={fmt(s.includedApproved)} tone="good" meta={`${fmt(s.verified)} human-verified submissions`} detail={<Sparkline values={timeline.map(r => Number(r.approved))} color="#ff7626" label="Cumulative approvals" />} />
        <Stat label="Pending verification" value={fmt(s.pending)} tone="warn" meta={`${s.documents} result sheet documents ingested`} />
        <Stat label="Open incidents" value={fmt(s.openIncidents)} tone={inc.critical > 0 ? "bad" : "warn"} meta={`${inc.critical} critical · ${s.totalIncidents} reports total`} />
        <Stat label="Verified votes counted" value={fmt(s.votes)} meta={`${fmt(s.rejectedVotes)} rejected · ${fmt(s.totalVotesCast)} cast`} />
      </div>

      <div className="mb-5"><Note tone="accent"><strong>Data provenance.</strong> Verified result totals include only submissions <em>approved for aggregation</em> after human review. Submitted, processing, disputed and statistically projected figures are held separately and never presented as certified outcomes.</Note></div>

      <div id="reporting" className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-4 scroll-mt-24">
        <Card className="xl:col-span-2" title="Reporting progress" sub="Cumulative submissions received and approved for aggregation over the reporting window" actions={<Badge tone="neutral">12 intervals</Badge>}>
          <LineChart data={timeline} series={[{ key: "received", label: "Submissions received", color: "#76b4ef" }, { key: "approved", label: "Approved for aggregation", color: "#ff7626" }]} height={190} />
        </Card>
        <div id="results" className="scroll-mt-24"><Card title="Verified results by party" sub="Deterministic sum of approved submissions only" actions={<Link href="/results" className="text-[11px] font-semibold text-[var(--accent)] flex items-center gap-1">Collation <Icon name="arrow" size={13} /></Link>}>
          <PartyBars rows={parties} />
          <div className="hairline my-5" />
          <div className="flex justify-between text-[11.5px]"><span className="text-[var(--ink-2)]">Total approved valid votes</span><span className="font-semibold tnum">{fmt(s.votes)}</span></div>
          <div className="flex justify-between text-[11.5px] mt-2"><span className="text-[var(--ink-2)]">Approved polling units</span><span className="font-semibold tnum">{s.aggregatedPUs} / {s.totalPUs}</span></div>
        </Card></div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-4">
        <Card className="xl:col-span-2" title="Reporting coverage by state" sub="Polling units with a submission, approved units and coverage of the registered universe" bodyClass="p-0" actions={<Link href="/polling-units" className="text-[11px] font-semibold text-[var(--accent)]">Directory →</Link>}>
          <div className="overflow-x-auto scroll-thin">
            <table className="table">
              <thead><tr><th>State / FCT</th><th className="num">Polling units</th><th className="num">Reported</th><th className="num">Approved</th><th style={{ width: 160 }}>Coverage</th></tr></thead>
              <tbody>
                {states.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold text-[var(--ink)]">{r.name}</td>
                    <td className="num">{r.totalPUs}</td>
                    <td className="num">{r.reporting}</td>
                    <td className="num">{r.approved}</td>
                    <td><div className="flex items-center gap-2"><Progress value={r.coverage} /><span className="text-[11px] tnum w-10 text-right">{r.coverage.toFixed(0)}%</span></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Verification pipeline" sub="Submission lifecycle — original records are never overwritten">
          <div className="space-y-3.5">
            {Object.keys(STATUS_LABELS).filter((k) => (s.counts[k] ?? 0) > 0).map((k) => (
              <div key={k}>
                <div className="flex items-center justify-between text-[11.5px] mb-1.5">
                  <span className="text-[var(--ink-2)]">{STATUS_LABELS[k]}</span>
                  <span className="font-semibold tnum">{s.counts[k]}</span>
                </div>
                <Progress value={pct(s.counts[k] ?? 0, s.submissionCount)} color={STATUS_TONES[k] === "bad" ? "var(--red)" : STATUS_TONES[k] === "warn" ? "var(--amber)" : "var(--accent)"} />
              </div>
            ))}
          </div>
          <div className="hairline my-5" />
          <div className="grid grid-cols-2 gap-3 text-center">
            <div><div className="text-[18px] font-semibold tnum">{s.gpsRecords}</div><div className="text-[10.5px] text-[var(--muted)] mt-1">GPS observations</div></div>
            <div><div className="text-[18px] font-semibold tnum">{s.ocrCount}</div><div className="text-[10.5px] text-[var(--muted)] mt-1">OCR extractions</div></div>
          </div>
        </Card>
      </div>

      <div id="submissions" className="grid grid-cols-1 xl:grid-cols-3 gap-4 scroll-mt-24">
        <Card className="xl:col-span-2" title="Latest submissions" sub="Incoming results from field agents, observers and alternative channels" bodyClass="p-0" actions={<Link href="/submissions" className="text-[11px] font-semibold text-[var(--accent)]">View all →</Link>}>
          <div className="overflow-x-auto scroll-thin">
            <table className="table">
              <thead><tr><th>Reference</th><th>Polling unit</th><th>Status</th><th>Channel</th><th className="num">Valid votes</th><th>Submitted</th></tr></thead>
              <tbody>
                {recent.map((r) => {
                  const pu = d.pollingUnits.find((p) => p.id === r.pollingUnitId);
                  return (
                    <tr key={r.id}>
                      <td className="mono font-semibold text-[var(--ink)]">{r.reference}</td>
                      <td>{pu?.name ?? r.pollingUnitId}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td className="capitalize">{r.source}</td>
                      <td className="num">{fmt(r.totalValidVotes)}</td>
                      <td className="text-[11.5px] whitespace-nowrap">{fmtDate(r.submittedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-4">
          <div id="incidents" className="scroll-mt-24"><Card title="Incident watch" sub="Aggregated statistics only — sensitive locations restricted" actions={<Link href="/incidents" className="text-[11px] font-semibold text-[var(--accent)]">Open →</Link>}>
            <div className="flex items-center gap-4 mb-4">
              <div><div className="text-[24px] font-semibold tnum">{inc.open}</div><div className="text-[10.5px] text-[var(--muted)]">Open cases</div></div>
              <div className="h-8 w-px bg-[var(--line)]" />
              <div><div className="text-[24px] font-semibold tnum text-[var(--red)]">{inc.critical}</div><div className="text-[10.5px] text-[var(--muted)]">Critical</div></div>
            </div>
            <div className="space-y-2.5">
              {inc.byCategory.slice(0, 4).map((c) => (
                <div key={c.name} className="flex items-center justify-between text-[11.5px]"><span className="text-[var(--ink-2)] truncate pr-3">{c.name}</span><span className="font-semibold tnum">{c.count}</span></div>
              ))}
            </div>
          </Card></div>
          <Card title="Audit activity" sub="Append-only, hash-chained platform events">
            <div className="space-y-3">
              {audit.map((a) => (
                <div key={a.id} className="flex gap-2.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-1.5 shrink-0" />
                  <div className="min-w-0"><div className="text-[11.5px] font-medium text-[var(--ink)] truncate">{a.action.replaceAll("_", " ")}</div><div className="text-[10.5px] text-[var(--muted)] truncate">{a.actor} · {a.entityId}</div></div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
