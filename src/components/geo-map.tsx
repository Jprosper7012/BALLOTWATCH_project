"use client";

import { useState } from "react";
import { Badge } from "@/components/ui";

export type GeoPoint = {
  id: string; name: string; code: string; x: number; y: number; state: string; lga: string;
  ward: string; status: string; gps: string | null; incidents: number; lat: number; lon: number;
};
export type GeoCluster = { id: string; name: string; x: number; y: number; coverage: number; reported: number; total: number; incidents: number };

const statusColor: Record<string, string> = { approved: "#0f6b57", verified: "#6bb79e", pending: "#d0a352", disputed: "#b4453e", none: "#bcc9c3" };

export function GeoMap({ points, clusters }: { points: GeoPoint[]; clusters: GeoCluster[] }) {
  const [layers, setLayers] = useState({ units: true, incidents: true, labels: true });
  const [selected, setSelected] = useState<GeoPoint | null>(null);
  const [state, setState] = useState("");
  const [lga, setLga] = useState("");
  const [ward, setWard] = useState("");
  const states = [...new Set(points.map(p => p.state))].sort();
  const lgas = [...new Set(points.filter(p => !state || p.state === state).map(p => p.lga))].sort();
  const wards = [...new Set(points.filter(p => (!state || p.state === state) && (!lga || p.lga === lga)).map(p => p.ward))].sort();
  const visible = points.filter(p => (!state || p.state === state) && (!lga || p.lga === lga) && (!ward || p.ward === ward));
  const toggle = (k: keyof typeof layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  return (
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
      <div className="xl:col-span-3 card overflow-hidden">
        <div className="card-head flex-wrap">
          <div><div className="card-title">Polling unit location map</div><div className="card-sub">Registered coordinates on a latitude and longitude grid. Boundaries are not shown.</div></div>
          <div className="flex flex-wrap gap-1.5">
            {([["units", "Registered units"], ["incidents", "Incident density"], ["labels", "State labels"]] as const).map(([k, label]) => <button key={k} aria-pressed={layers[k]} onClick={() => toggle(k)} className={`btn btn-sm ${layers[k] ? "!border-[var(--accent)] !text-[var(--accent)]" : ""}`}>{label}</button>)}
          </div>
        </div>
        <div className="px-4 py-3 flex flex-wrap gap-2 border-b border-[var(--line)]">
          <select aria-label="Filter by state" className="select max-w-44" value={state} onChange={e => { setState(e.target.value); setLga(""); setWard(""); setSelected(null); }}><option value="">All states</option>{states.map(s => <option key={s}>{s}</option>)}</select>
          <select aria-label="Filter by LGA" className="select max-w-44" value={lga} onChange={e => { setLga(e.target.value); setWard(""); setSelected(null); }}><option value="">All LGAs</option>{lgas.map(s => <option key={s}>{s}</option>)}</select>
          <select aria-label="Filter by ward" className="select max-w-44" value={ward} onChange={e => { setWard(e.target.value); setSelected(null); }}><option value="">All wards</option>{wards.map(s => <option key={s}>{s}</option>)}</select>
        </div>
        <div className="p-2 bg-[#161412]">
          <svg viewBox="0 0 1000 640" className="w-full" style={{ maxHeight: 520 }}>
            <defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.7" fill="#413a34" /></pattern></defs>
            <rect x="0" y="0" width="1000" height="640" fill="url(#dots)" />

            {clusters.filter(c => !state || c.name === state).map((c) => <g key={c.id}>
              {layers.incidents && c.incidents > 0 && <circle cx={c.x} cy={c.y} r={12 + Math.min(10, c.incidents)} fill="#b4453e" fillOpacity="0.14" stroke="#b4453e" strokeOpacity="0.45" />}
              {layers.labels && <text x={c.x} y={c.y - 17} textAnchor="middle" fontSize="15" fontWeight="650" fill="#c3bcb6">{c.name}</text>}
            </g>)}
            {layers.units && visible.map((p) => {
              const color = statusColor[p.status === "approved" || p.status === "verified" ? p.status : ["awaiting_verification", "processing", "received"].includes(p.status) ? "pending" : p.status === "none" ? "none" : "disputed"] ?? "#bcc9c3";
              return <circle key={p.id} cx={p.x} cy={p.y} r={selected?.id === p.id ? 8 : 5} fill={color} fillOpacity={p.status === "none" ? 0.55 : 0.9} stroke="#fff" strokeWidth="1.2" className="cursor-pointer" role="button" tabIndex={0} aria-label={p.name + " " + p.code} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(p); } }} onClick={() => setSelected(p)}><title>{p.name + " · " + p.status.replaceAll("_", " ")}</title></circle>;
            })}
          </svg>
        </div>
        <div className="px-5 py-3 border-t border-[var(--line)] flex flex-wrap gap-4 items-center text-[11px] text-[var(--ink-2)]">
          {[["#0f6b57", "Approved"], ["#6bb79e", "Verified"], ["#d0a352", "Awaiting review"], ["#b4453e", "Disputed / rejected"], ["#bcc9c3", "No submission"]].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />{l}</span>)}
          <span className="ml-auto text-[var(--muted)]">State incident totals shown as translucent circles</span>
        </div>
      </div>
      <div className="space-y-4">
        <div className="card card-pad">
          <div className="eyebrow mb-3">Location verification</div>
          {selected ? <>
            <div className="text-[14px] font-semibold leading-snug">{selected.name}</div>
            <div className="mono text-[10.5px] text-[var(--muted)] mt-1">{selected.code}</div>
            <div className="hairline my-4" />
            <div className="space-y-2.5 text-[11.5px]">
              <div className="flex justify-between"><span className="text-[var(--muted)]">Area</span><span className="font-medium">{selected.state} · {selected.lga}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">Reporting</span><Badge tone={selected.status === "approved" ? "good" : selected.status === "none" ? "neutral" : "warn"}>{selected.status.replaceAll("_", " ")}</Badge></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">GPS status</span><span className="font-medium capitalize">{selected.gps?.replaceAll("_", " ") ?? "No record"}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted)]">Incidents nearby</span><span className="font-medium tnum">{selected.incidents}</span></div>
              <div className="text-[10.5px] text-[var(--muted)] mono">{selected.lat.toFixed(4)}, {selected.lon.toFixed(4)}</div>
            </div>
            <button onClick={() => setSelected(null)} className="btn btn-sm mt-4 w-full">Clear selection</button>
          </> : <div className="text-[12px] text-[var(--ink-2)] leading-relaxed">Select a polling unit marker to inspect its reporting state and location verification status. Individual agent location records are restricted to authorised personnel.</div>}
        </div>
        <div className="card card-pad">
          <div className="eyebrow mb-3">Geospatial layers</div>
          <div className="space-y-2.5 text-[11.5px] text-[var(--ink-2)]">
            <div className="flex justify-between"><span>Registered unit locations</span><span className="font-semibold tnum">{points.length}</span></div>
            <div className="flex justify-between"><span>State / FCT clusters</span><span className="font-semibold tnum">{clusters.length}</span></div>
            <div className="flex justify-between"><span>Authorised agent submissions</span><span className="font-semibold tnum">{points.filter((p) => p.status !== "none").length}</span></div>
            <div className="flex justify-between"><span>Areas with incomplete reporting</span><span className="font-semibold tnum">{clusters.filter((c) => c.coverage < 100).length}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
