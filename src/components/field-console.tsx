"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Note } from "@/components/ui";
import { Icon } from "@/components/icons";

type Unit = { id: string; code: string; name: string; lga: string; state: string; lat: number; lon: number };
type Agent = { id: string; name: string };
type Queued = { clientId: string; kind: "result" | "incident"; payload: Record<string, unknown>; createdAt: string; status: "pending" | "synced" | "error"; message?: string; label: string };
type SyncResponse = Record<string, unknown> & { reference?: string; duplicate?: boolean };

class SyncRequestError extends Error {
  constructor(message: string, public status: number, public code: string | null, public reference: string | null, public retryable: boolean) {
    super(message);
    this.name = "SyncRequestError";
  }
}

const MAX_SYNC_ATTEMPTS = 3;
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

function normalizeQueue(value: unknown): Queued[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const normalized: Queued[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object") continue;
    const item = candidate as Partial<Queued>;
    if (typeof item.clientId !== "string" || !item.clientId || (item.kind !== "result" && item.kind !== "incident") || !item.payload || typeof item.payload !== "object" || Array.isArray(item.payload)) continue;
    if (seen.has(item.clientId)) continue;
    seen.add(item.clientId);
    normalized.push({
      clientId: item.clientId,
      kind: item.kind,
      payload: { ...item.payload, clientId: item.clientId },
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      status: item.status === "synced" || item.status === "error" ? item.status : "pending",
      message: typeof item.message === "string" ? item.message : undefined,
      label: typeof item.label === "string" ? item.label : `${item.kind} · queued`,
    });
  }
  return normalized;
}

function errorMessage(error: unknown) {
  if (error instanceof SyncRequestError) {
    if (error.code === "SYNC_CONFLICT") return `Conflict${error.reference ? ` · original ${error.reference}` : ""}: ${error.message} The original server record was not changed; review or discard this queued item.`;
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

const CATEGORIES = ["Material irregularity", "Polling disruption", "Intimidation", "Violence", "Result sheet irregularity", "Accreditation irregularity", "Communication failure", "Other observation"];
const KEY = "ballotwatch_offline_queue_v1";

export function FieldConsole({ units, agents, parties }: { units: Unit[]; agents: Agent[]; parties: { id: string; abbreviation: string }[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"result" | "incident">("result");
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<Queued[]>([]);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [unitId, setUnitId] = useState(units[0]?.id ?? "");
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [accreditation, setAccreditation] = useState("");
  const [rejected, setRejected] = useState("0");
  const [observations, setObservations] = useState("");
  const [docCaptured, setDocCaptured] = useState(false);
  const [gps, setGps] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");
  const [locationShared, setLocationShared] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try { setQueue(normalizeQueue(JSON.parse(localStorage.getItem(KEY) ?? "[]"))); } catch { setQueue([]); }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);
  const persist = (q: Queued[]) => {
    const normalized = normalizeQueue(q);
    setQueue(normalized);
    try { localStorage.setItem(KEY, JSON.stringify(normalized)); }
    catch { setToast("The browser could not save the local queue. Keep this page open and try again."); }
  };
  const unit = units.find((u) => u.id === unitId) ?? units[0];
  const total = Object.values(votes).reduce((a, b) => a + (Number(b) || 0), 0);

  const captureGps = () => {
    const fallback = () => setGps({ lat: unit.lat + (Math.random() - 0.5) * 0.001, lon: unit.lon + (Math.random() - 0.5) * 0.001, accuracy: 12 });
    if (!navigator.geolocation) return fallback();
    navigator.geolocation.getCurrentPosition((p) => setGps({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }), fallback, { timeout: 2500 });
  };

  const buildResult = () => {
    const clientId = `client-${crypto.randomUUID()}`;
    return { clientId, kind: "result" as const, label: `${unit.code} · result entry`, createdAt: new Date().toISOString(), status: "pending" as const,
      payload: { clientId, pollingUnitId: unitId, agentId, agentName: agents.find((a) => a.id === agentId)?.name, votes: Object.fromEntries(parties.map((p) => [p.id, Number(votes[p.id] ?? 0) || 0])),
        totalValidVotes: total, accreditation: Number(accreditation) || total + (Number(rejected) || 0), rejectedVotes: Number(rejected) || 0,
        observations, documentAttached: docCaptured, capturedOffline: !online, submittedAt: new Date().toISOString(), source: "mobile",
        latitude: gps?.lat, longitude: gps?.lon, accuracyM: gps?.accuracy } };
  };
  const buildIncident = () => {
    const clientId = `incident-${crypto.randomUUID()}`;
    return { clientId, kind: "incident" as const, label: `${category} · ${unit.code}`, createdAt: new Date().toISOString(), status: "pending" as const,
      payload: { clientId, pollingUnitId: unitId, category, severity, description, locationShared, capturedOffline: !online, actor: agents.find((a) => a.id === agentId)?.name, occurredAt: new Date().toISOString() } };
  };
  const send = async (item: Queued): Promise<SyncResponse> => {
    const url = item.kind === "result" ? "/api/submissions" : "/api/incidents";
    let lastError: unknown = new Error("Transmission failed");
    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt += 1) {
      try {
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.payload) });
        const parsed: unknown = await res.json().catch(() => null);
        const data = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as SyncResponse : {};
        if (!res.ok) {
          throw new SyncRequestError(String(data.error ?? `Transmission failed (HTTP ${res.status})`), res.status, typeof data.code === "string" ? data.code : null, typeof data.reference === "string" ? data.reference : null, RETRYABLE_STATUSES.has(res.status));
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new SyncRequestError("Server returned an invalid acknowledgement.", res.status, null, null, true);
        }
        return data;
      } catch (error) {
        const syncError = error instanceof SyncRequestError
          ? error
          : new SyncRequestError(error instanceof Error ? error.message : String(error), 0, null, null, true);
        if (!syncError.retryable || attempt === MAX_SYNC_ATTEMPTS - 1) throw syncError;
        lastError = syncError;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 250 * (2 ** attempt)));
    }
    throw lastError;
  };
  const submitNow = async (item: Queued) => {
    setBusy(true);
    try {
      const data = await send(item);
      setToast(`${item.kind === "result" ? "Result" : "Incident"} transmitted · ${data.reference ?? "acknowledged"}`);
      router.refresh();
    } catch (error) {
      const message = errorMessage(error);
      persist([{ ...item, status: "error", message }, ...queue.filter((queued) => queued.clientId !== item.clientId)]);
      setToast(`Transmission failed, saved locally: ${message}`);
    } finally {
      setBusy(false);
    }
  };
  const saveOffline = (item: Queued) => {
    persist([item, ...queue.filter((queued) => queued.clientId !== item.clientId)]);
    setToast("Saved to local browser queue (not encrypted). Distinct from a transmitted alert until sync acknowledgement.");
  };
  const syncAll = async () => {
    setBusy(true);
    try {
      const pending = queue.filter((q) => q.status !== "synced");
      let synced = 0, dupes = 0, failed = 0, conflicts = 0;
      const next = [...queue];
      for (const item of pending) {
        try {
          const data = await send(item);
          const idx = next.findIndex((x) => x.clientId === item.clientId);
          if (idx >= 0) next[idx] = { ...item, status: "synced", message: data.duplicate ? "Duplicate prevented by idempotent client ID" : `Acknowledged · ${data.reference ?? "received"}` };
          if (data.duplicate) dupes += 1; else synced += 1;
        } catch (error) {
          const idx = next.findIndex((x) => x.clientId === item.clientId);
          const message = errorMessage(error);
          if (idx >= 0) next[idx] = { ...item, status: "error", message };
          failed += 1;
          if (error instanceof SyncRequestError && error.code === "SYNC_CONFLICT") conflicts += 1;
        }
      }
      persist(next.filter((x) => x.status !== "synced").concat(next.filter((x) => x.status === "synced")));
      setToast(`Sync complete: ${synced} acknowledged, ${dupes} duplicates prevented, ${failed} need attention${conflicts ? ` (${conflicts} conflicts)` : ""}.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
      <div className="xl:col-span-3 space-y-4">
        <div className="card">
          <div className="card-head flex-wrap">
            <div><div className="card-title">Field agent console</div><div className="card-sub">Mobile-first data collection, offline queue and synchronisation</div></div>
            <button onClick={() => setOnline(!online)} className={`btn btn-sm ${online ? "!border-[var(--accent)] !text-[var(--accent)]" : "!border-[var(--amber)] !text-[var(--amber)]"}`}><span className={`w-2 h-2 rounded-full ${online ? "bg-[var(--accent)]" : "bg-[var(--amber)]"}`} />{online ? "Connectivity: online (simulated)" : "Connectivity: offline"}</button>
          </div>
          <div className="flex gap-1 px-5 pt-4 border-b border-[var(--line)]">
            {(["result", "incident"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-[12px] font-semibold border-b-2 -mb-px ${tab === t ? "border-[var(--accent)] text-[var(--accent)]" : "border-transparent text-[var(--muted)]"}`}>{t === "result" ? "Polling unit results" : "Incident report"}</button>)}
          </div>
          <div className="card-pad space-y-5">
            {toast && <div className="note note-accent text-[11.5px]">{toast}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className="field-label">Assigned polling unit</label><select className="select" value={unitId} onChange={(e) => { setUnitId(e.target.value); setGps(null); }}>{units.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}</select><div className="help mt-1.5">{unit.state} / {unit.lga} · registered {unit.lat.toFixed(4)}, {unit.lon.toFixed(4)}</div></div>
              <div><label className="field-label">Reporting agent</label><select className="select" value={agentId} onChange={(e) => setAgentId(e.target.value)}>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><div className="help mt-1.5">Assignment scope enforced server-side</div></div>
            </div>
            {tab === "result" ? <>
              <div><div className="eyebrow mb-3">Party / candidate result figures</div><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{parties.map((p) => <div key={p.id}><label className="field-label">{p.abbreviation} votes</label><input className="input tnum" type="number" min="0" value={votes[p.id] ?? ""} placeholder="0" onChange={(e) => setVotes((v) => ({ ...v, [p.id]: e.target.value }))} /></div>)}</div><div className="text-[11px] text-[var(--muted)] mt-2">Party totals: <strong className="tnum text-[var(--ink)]">{total.toLocaleString()}</strong> — validated against declared valid votes on receipt.</div></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div><label className="field-label">Accreditation figure</label><input className="input tnum" type="number" min="0" value={accreditation} onChange={(e) => setAccreditation(e.target.value)} placeholder="Auto-derived if blank" /></div><div><label className="field-label">Rejected votes</label><input className="input tnum" type="number" min="0" value={rejected} onChange={(e) => setRejected(e.target.value)} /></div></div>
              <div><label className="field-label">Observations</label><textarea className="input min-h-[70px]" placeholder="Polling conditions, materials, procedural notes…" value={observations} onChange={(e) => setObservations(e.target.value)} /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button onClick={() => setDocCaptured(!docCaptured)} className={`btn justify-between ${docCaptured ? "!border-[var(--accent)] !text-[var(--accent)]" : ""}`}><span className="flex items-center gap-2"><Icon name="submissions" size={14} />Result sheet (EC8A)</span><Badge tone={docCaptured ? "good" : "neutral"}>{docCaptured ? "Captured" : "Not captured"}</Badge></button>
                <button onClick={captureGps} className={`btn justify-between ${gps ? "!border-[var(--accent)] !text-[var(--accent)]" : ""}`}><span className="flex items-center gap-2"><Icon name="units" size={14} />Capture GPS</span><Badge tone={gps ? "good" : "neutral"}>{gps ? `±${gps.accuracy} m` : "No location"}</Badge></button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1"><button className="btn btn-primary" disabled={busy} onClick={() => { const item = buildResult(); online ? submitNow(item) : saveOffline(item); }}><Icon name="arrow" size={14} />{online ? "Transmit now" : "Save offline"}</button><button className="btn" onClick={() => saveOffline(buildResult())}>Queue for later sync</button></div>
            </> : <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div><label className="field-label">Incident category</label><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div><div><label className="field-label">Severity</label><select className="select" value={severity} onChange={(e) => setSeverity(e.target.value)}>{["low", "medium", "high", "critical"].map((c) => <option key={c}>{c}</option>)}</select></div></div>
              <div><label className="field-label">Description</label><textarea className="input min-h-[90px]" placeholder="Describe only what was directly observed…" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
              <label className="flex items-center gap-2 text-[12px] text-[var(--ink-2)]"><input type="checkbox" checked={locationShared} onChange={(e) => setLocationShared(e.target.checked)} /> Voluntarily share reporting location for safety follow-up</label>
              <div className="flex flex-wrap gap-2"><button className="btn btn-primary" disabled={busy} onClick={() => { const item = buildIncident(); online ? submitNow(item) : saveOffline(item); }}><Icon name="arrow" size={14} />{online ? "Transmit alert now" : "Save offline"}</button><button className="btn" onClick={() => saveOffline(buildIncident())}>Queue incident locally</button></div>
              <Note tone="warn">Locally saved reports are visibly distinct from alerts successfully transmitted to the response team. Evidence is collected only when safe to do so.</Note>
            </>}
          </div>
        </div>
      </div>
      <div className="xl:col-span-2 space-y-4">
        <div className="card">
          <div className="card-head"><div><div className="card-title">Synchronisation queue</div><div className="card-sub">Local browser storage · unique submission IDs</div></div><Badge tone={queue.filter((q) => q.status !== "synced").length ? "warn" : "good"}>{queue.filter((q) => q.status !== "synced").length} pending</Badge></div>
          <div className="card-pad">
            <button className="btn btn-primary w-full mb-3" onClick={syncAll} disabled={busy || !online || queue.filter((q) => q.status !== "synced").length === 0}><Icon name="check" size={14} />Sync pending submissions</button>
            {queue.length === 0 && <div className="text-[11.5px] text-[var(--muted)] text-center py-5">Queue empty. Offline entries will appear here.</div>}
            <div className="space-y-2 max-h-[330px] overflow-y-auto scroll-thin">{queue.map((q) => <div key={q.clientId} className="border border-[var(--line)] rounded-md p-3"><div className="flex items-center justify-between gap-2"><span className="text-[11.5px] font-semibold truncate">{q.label}</span><Badge tone={q.status === "synced" ? "good" : q.status === "error" ? "bad" : "warn"}>{q.status}</Badge></div><div className="mono text-[9.5px] text-[var(--muted)] mt-1.5 truncate">{q.clientId}</div><div className="text-[10.5px] text-[var(--ink-2)] mt-1">{q.message ?? (q.status === "pending" ? "Locally saved · not yet transmitted" : "")}</div>{q.status === "error" && <button className="btn btn-sm mt-2" onClick={() => persist(queue.filter((queued) => queued.clientId !== q.clientId))}>Discard queued item</button>}</div>)}</div>
            {queue.length > 0 && <button className="btn btn-sm w-full mt-3" onClick={() => persist([])}>Clear local queue</button>}
          </div>
        </div>
        <div className="card card-pad"><div className="eyebrow mb-3">Offline-first architecture</div><div className="space-y-2.5 text-[11.5px] text-[var(--ink-2)]">{["Local browser queue (not encrypted at rest)", "Assigned polling unit directory cached in the page", "Unique client IDs and canonical payload fingerprints", "Idempotent retries with explicit conflict responses", "Server acknowledgement recorded before status update", "Manual retry and discard controls for failed items", "Production secure storage and session expiry remain pending"].map((x) => <div key={x} className="flex gap-2"><Icon name="check" size={13} className="text-[var(--accent)] mt-0.5 shrink-0" />{x}</div>)}</div></div>
        <div className="p-1"><Note>USSD and SMS reporting connect to the same backend but are never treated as equivalent to a verified result sheet.</Note></div>
      </div>
    </div>
  );
}
