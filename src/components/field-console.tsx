
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Note } from "@/components/ui";
import { Icon } from "@/components/icons";

type Unit = {
  id: string;
  code: string;
  name: string;
  lga: string;
  state: string;
  lat: number;
  lon: number;
  electionIds: string[];
};

type Agent = { id: string; name: string };
type Queued = { clientId: string; kind: "result" | "incident"; payload: Record<string, unknown>; createdAt: string; status: "pending" | "synced" | "error"; message?: string; label: string };
type SyncResponse = Record<string, unknown> & { id?: string; reference?: string; duplicate?: boolean };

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

type GpsPermissionStatus =
  | "unknown"
  | "granted"
  | "denied"
  | "unavailable"
  | "timeout";

const CATEGORIES = [
  "Material irregularity",
  "Polling disruption",
  "Intimidation",
  "Violence",
  "Result sheet irregularity",
  "Accreditation irregularity",
  "Communication failure",
  "Other observation",
];

const KEY = "ballotwatch_offline_queue_v1";
const DURABLE_QUEUE = process.env.NODE_ENV !== "production";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
];

export function FieldConsole({
  units,
  elections,
  selectedElectionId,
  unrestricted,
  agents,
  parties,
}: {
  units: Unit[];
  elections: { id: string; title: string; active: boolean }[];
  selectedElectionId: string | null;
  unrestricted: boolean;
  agents: Agent[];
  parties: { id: string; abbreviation: string }[];
}) {
  const router = useRouter();

  const [tab, setTab] = useState<"result" | "incident">("result");
  const [online, setOnline] = useState(true);
  const syncOnReconnect = useRef<() => Promise<void>>(async () => {});
  const [queue, setQueue] = useState<Queued[]>([]);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  const electionId = selectedElectionId;
  const election = elections.find(e => e.id === electionId);
  const availableUnits = units.filter(u => unrestricted || (electionId !== null && u.electionIds.includes(electionId)));
  const [unitId, setUnitId] = useState(availableUnits[0]?.id ?? "");

  const [votes, setVotes] = useState<Record<string, string>>({});
  const [accreditation, setAccreditation] = useState("");
  const [declaredValid, setDeclaredValid] = useState("");
  const [rejected, setRejected] = useState("0");
  const [observations, setObservations] = useState("");

  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentStatus, setDocumentStatus] = useState("");
  const [pendingDocumentId, setPendingDocumentId] = useState<string | null>(null);

  const [gps, setGps] = useState<{
    lat: number;
    lon: number;
    accuracy: number;
  } | null>(null);

  const [gpsPermissionStatus, setGpsPermissionStatus] =
    useState<GpsPermissionStatus>("unknown");

  const [category, setCategory] = useState(CATEGORIES[0]);
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");
  const [locationShared, setLocationShared] = useState(false);

const storageKey = agents[0]?.id
  ? `${KEY}:${agents[0].id}`
  : null;

useEffect(() => {
  const timeout = window.setTimeout(() => {
    try {
      const stored = DURABLE_QUEUE && storageKey
        ? JSON.parse(localStorage.getItem(storageKey) ?? "[]")
        : [];

      setQueue(normalizeQueue(stored));
    } catch {
      setQueue([]);
    }
  }, 0);

  return () => window.clearTimeout(timeout);
}, [storageKey]);

const persist = (q: Queued[]) => {
  if (!storageKey) {
    setToast("Sign in before saving the local queue.");
    return false;
  }

  const normalized = normalizeQueue(q);
  setQueue(normalized);
  if (!DURABLE_QUEUE) return true;
  try {
    localStorage.setItem(storageKey, JSON.stringify(normalized));
    return true;
  } catch {
    setToast("Browser storage failed. The queue is only held in memory; keep this page open.");
    return false;
  }
};
  const unit = availableUnits.find((u) => u.id === unitId) ?? availableUnits[0];

  const total = Object.values(votes).reduce(
    (a, b) => a + (Number(b) || 0),
    0
  );

  const isCount = (value: string) => value !== "" && Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 10000000;
  const validResult = isCount(accreditation) && isCount(declaredValid) && isCount(rejected)
    && Object.values(votes).every(value => value === "" || isCount(value)) && Number.isSafeInteger(total);

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGps(null);
      setGpsPermissionStatus("unavailable");
      setToast("GPS is not supported by this browser.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGps({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });

        setGpsPermissionStatus("granted");
        setToast("GPS location captured successfully.");
      },
      (error) => {
        setGps(null);

        if (error.code === error.PERMISSION_DENIED) {
          setGpsPermissionStatus("denied");
          setToast(
            "GPS permission was denied. No location was recorded."
          );
        } else if (error.code === error.TIMEOUT) {
          setGpsPermissionStatus("timeout");
          setToast(
            "GPS request timed out. Try capturing the location again."
          );
        } else {
          setGpsPermissionStatus("unavailable");
          setToast(
            "GPS location is unavailable. No location was recorded."
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  const handleDocumentChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0] ?? null;

    if (!file) {
      setDocumentFile(null);
      setDocumentStatus("");
      return;
    }

    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
      setDocumentFile(null);
      setDocumentStatus("");
      event.target.value = "";
      setToast("Unsupported document. Select a JPEG, PNG or PDF file.");
      return;
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      setDocumentFile(null);
      setDocumentStatus("");
      event.target.value = "";
      setToast("The document must be between 1 byte and 5 MB.");
      return;
    }

    setDocumentFile(file);
    setDocumentStatus("Selected · awaiting upload");
    setToast(`Selected document: ${file.name}`);
  };

  const buildResult = (): Queued => {
    const clientId = `client-${crypto.randomUUID()}`;
    return {
  clientId,
  kind: "result" as const,
  label: `${unit.code} · result entry`,
  createdAt: new Date().toISOString(),
  status: "pending" as const,
  payload: {
    clientId,
    electionId,
    pollingUnitId: unit?.id ?? unitId,
    votes: Object.fromEntries(
      parties.map((p) => [p.id, Number(votes[p.id] ?? 0) || 0])
    ),
    totalValidVotes: Number(declaredValid),
    accreditation: Number(accreditation),
    rejectedVotes: Number(rejected) || 0,
    observations,
    documentAttached: false,
    capturedOffline: !online,
    submittedAt: new Date().toISOString(),
    source: "mobile",
    latitude: gps?.lat,
    longitude: gps?.lon,
    accuracyM: gps?.accuracy,
  },
};

  };

  const buildIncident = (): Queued => {
    const clientId = `incident-${crypto.randomUUID()}`;
    return { clientId, kind: "incident" as const, label: `${category} · ${unit.code}`, createdAt: new Date().toISOString(), status: "pending" as const,
      payload: {
        clientId,
        electionId,
        pollingUnitId: unit?.id ?? unitId,
        category,
        severity,
        description,
        locationShared,
        latitude: locationShared ? gps?.lat : undefined,
        longitude: locationShared ? gps?.lon : undefined,
        capturedOffline: !online,
        occurredAt: new Date().toISOString(),
      },
    };
  };

  const send = async (item: Queued): Promise<SyncResponse> => {
    const url =
      item.kind === "result"
        ? "/api/submissions"
        : "/api/incidents";

    let lastError: unknown = new Error("Transmission failed");

    for (let attempt = 0; attempt < MAX_SYNC_ATTEMPTS; attempt += 1) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item.payload),
        });

        const parsed: unknown = await res.json().catch(() => null);

        const data =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as SyncResponse)
            : {};

        if (!res.ok) {
          throw new SyncRequestError(
            String(data.error ?? `Transmission failed (HTTP ${res.status})`),
            res.status,
            typeof data.code === "string" ? data.code : null,
            typeof data.reference === "string" ? data.reference : null,
            RETRYABLE_STATUSES.has(res.status),
          );
        }

        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new SyncRequestError(
            "Server returned an invalid acknowledgement.",
            res.status,
            null,
            null,
            true,
          );
        }

        return data;
      } catch (error) {
        const syncError =
          error instanceof SyncRequestError
            ? error
            : new SyncRequestError(
                error instanceof Error ? error.message : String(error),
                0,
                null,
                null,
                true,
              );

        if (!syncError.retryable || attempt === MAX_SYNC_ATTEMPTS - 1) {
          throw syncError;
        }

        lastError = syncError;
      }

      await new Promise((resolve) =>
        window.setTimeout(resolve, 250 * 2 ** attempt),
      );
    }

    throw lastError;
  };

  const uploadDocument = async (
    file: File,
    submissionId: string
  ) => {
    const formData = new FormData();

    formData.append("file", file);
    formData.append("submissionId", submissionId);

    const res = await fetch("/api/documents", {
      method: "POST",
      body: formData,
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error ?? "Document upload failed");
    }

    return data;
  };

  const retryDocument = async () => {
    if (!pendingDocumentId || !documentFile) return;
    setBusy(true);
    try {
      await uploadDocument(documentFile, pendingDocumentId);
      setPendingDocumentId(null);
      setDocumentFile(null);
      setDocumentStatus("Uploaded successfully");
      setToast("Document uploaded to the existing submission.");
      const input = document.getElementById("ec8a-document") as HTMLInputElement | null;
      if (input) input.value = "";
      router.refresh();
    } catch (error) {
      setToast(`Document upload failed: ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const submitNow = async (item: Queued) => {
    if (item.kind === "result" && documentFile && !online) {
      setToast(
        "A document cannot be queued by the current offline storage. Reconnect before submitting this result with its document."
      );
      return;
    }

    setBusy(true);
try {
  const data = await send(item);

  if (item.kind === "result" && documentFile) {
    if (!data.id) {
      setDocumentStatus("Upload not completed");
      setToast(
        "The result was acknowledged, but its submission ID was not returned. The document was not uploaded."
      );
      router.refresh();
      return;
    }

    setDocumentStatus("Uploading document...");

    try {
      await uploadDocument(documentFile, data.id);

      setDocumentStatus("Uploaded successfully");
      setToast(
        `Result ${data.reference ?? "acknowledged"} transmitted and document uploaded successfully.`
      );

      setDocumentFile(null);

      const input = document.getElementById(
        "ec8a-document"
      ) as HTMLInputElement | null;

      if (input) input.value = "";
    } catch (error) {
      setDocumentStatus("Upload failed · retry required");
      setPendingDocumentId(data.id);
      setToast(
        `Result ${data.reference ?? "acknowledged"} was submitted, but the document upload failed: ${errorMessage(error)}. Use Retry document upload below.`
      );
    }
  } else {
    setToast(
      `${item.kind === "result" ? "Result" : "Incident"} transmitted · ${data.reference ?? "acknowledged"}`
    );
  }

  router.refresh();
} catch (error) {
  const message = errorMessage(error);

  persist([
    { ...item, status: "error", message },
    ...queue.filter((queued) => queued.clientId !== item.clientId),
  ]);

  setToast(`Transmission failed. The report remains in this page’s queue: ${message}`);
} finally {
      setBusy(false);
    }
  };
  const saveOffline = (item: Queued) => {
    const saved = persist([item, ...queue.filter((queued) => queued.clientId !== item.clientId)]);
    if (saved) setToast(DURABLE_QUEUE ? "Queued in browser storage. Sync is required for server acknowledgement." : "Queued in memory only. Keep this page open until sync is acknowledged.");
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

  useEffect(() => {
    if (DURABLE_QUEUE || !queue.some(q => q.status !== "synced")) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const confirmNavigation = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (link.href === window.location.href) return;
      if (!window.confirm("Unsent reports are held in memory. Leave this page and discard them?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", confirmNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", confirmNavigation, true);
    };
  }, [queue]);
  useEffect(() => { syncOnReconnect.current = syncAll; });
  useEffect(() => {
    const connected = () => { setOnline(true); void syncOnReconnect.current(); };
    const disconnected = () => setOnline(false);
    const initial = window.setTimeout(() => setOnline(navigator.onLine), 0);
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
    };
  }, []);

  if (!unit || !electionId) {
    return (
      <div className="card card-pad">
        <Note tone="warn">
          No polling units are assigned for the selected election. Choose another election or contact your coordinator.
        </Note>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
      <div className="xl:col-span-3 space-y-4">
        <div className="card">
          <div className="card-head flex-wrap">
            <div>
              <div className="card-title">Field agent console</div>
              <div className="card-sub">
                Mobile-first data collection, offline queue and synchronisation
              </div>
            </div>

            <Badge tone={online ? "good" : "warn"} dot>{online ? "Browser online" : "Browser offline"}</Badge>
          </div>

          <div className="flex gap-1 px-5 pt-4 border-b border-[var(--line)]">
            {(["result", "incident"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-4 py-2 text-[12px] font-semibold border-b-2 -mb-px ${
                  tab === t
                    ? "border-[var(--accent)] text-[var(--accent)]"
                    : "border-transparent text-[var(--muted)]"
                }`}
              >
                {t === "result"
                  ? "Polling unit results"
                  : "Incident report"}
              </button>
            ))}
          </div>

          <div className="card-pad space-y-5">
            {!DURABLE_QUEUE && <Note tone="warn">Unsent reports are held in memory only. Keep this page open until they sync. Closing or reloading the page can discard them. Use the secured mobile app for durable offline collection.</Note>}
            {toast && (
              <div role="status" className="note note-accent text-[11.5px]">
                {toast}
              </div>
            )}

            <div className="help">Reporting for <strong>{election?.title ?? "selected election"}</strong>. Change the election using the context selector above.</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label htmlFor="field-unit" className="field-label">Assigned polling unit</label><select id="field-unit" className="select" value={unit?.id ?? ""} onChange={(e) => { setUnitId(e.target.value); setGps(null); }}>{availableUnits.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}</select><div className="help mt-1.5">{unit.state} / {unit.lga} · registered {unit.lat.toFixed(4)}, {unit.lon.toFixed(4)}</div></div>
              <div><label className="field-label">Reporting account</label><div className="help">{agents[0]?.name ?? "Authenticated account"}</div></div>
            </div>
            {tab === "result" ? (
              <>
                <div>
                  <div className="eyebrow mb-3">
                    Party / candidate result figures
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {parties.map((p) => (
                      <div key={p.id}>
                        <label className="field-label">
                          {p.abbreviation} votes
                        </label>

                        <input
                          className="input tnum"
                          type="number"
                          min="0"
                          value={votes[p.id] ?? ""}
                          placeholder="0"
                          onChange={(e) =>
                            setVotes((v) => ({
                              ...v,
                              [p.id]: e.target.value,
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>

                  <div className="text-[11px] text-[var(--muted)] mt-2">
                    Party totals:{" "}
                    <strong className="tnum text-[var(--ink)]">
                      {total.toLocaleString()}
                    </strong>{" "}
                    — compared with the declared valid votes on review.
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="field-label">
                      Accreditation figure
                    </label>

                    <input
                      className="input tnum"
                      type="number"
                      min="0"
                      value={accreditation}
                      onChange={(e) =>
                        setAccreditation(e.target.value)
                      }
                      placeholder="Enter figure on result sheet"
                    />
                  </div>

                  <div>
                    <label className="field-label">
                      Rejected votes
                    </label>

                    <input
                      className="input tnum"
                      type="number"
                      min="0"
                      value={rejected}
                      onChange={(e) =>
                        setRejected(e.target.value)
                      }
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="declared-valid" className="field-label">Declared valid votes</label>
                  <input id="declared-valid" className="input tnum" type="number" min="0" max="10000000" step="1" value={declaredValid} onChange={e => setDeclaredValid(e.target.value)} placeholder="Enter figure on result sheet" />
                  {declaredValid !== "" && Number(declaredValid) !== total && <p className="help text-[var(--amber)] mt-1">Party totals differ from the declared figure. The discrepancy will require review.</p>}
                </div>
                <div>
                  <label className="field-label">
                    Observations
                  </label>

                  <textarea
                    className="input min-h-[70px]"
                    placeholder="Polling conditions, materials, procedural notes…"
                    value={observations}
                    onChange={(e) =>
                      setObservations(e.target.value)
                    }
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <label className="field-label">
                      Result sheet (EC8A)
                    </label>

                    <input
                      id="ec8a-document"
                      className="input text-[11px]"
                      type="file"
                      accept="image/jpeg,image/png,application/pdf"
                      onChange={handleDocumentChange}
                      disabled={busy || Boolean(pendingDocumentId)}
                    />

                    <div className="text-[10.5px] text-[var(--muted)]">
                      JPEG, PNG or PDF · Maximum 5 MB
                    </div>

                    {documentFile && (
                      <div className="text-[11px] text-[var(--ink-2)] break-all">
                        Selected: {documentFile.name}
                        {" · "}
                        {(documentFile.size / 1024).toFixed(1)} KB
                      </div>
                    )}

                    {documentStatus && (
                      <Badge
                        tone={
                          documentStatus === "Uploaded successfully"
                            ? "good"
                            : documentStatus.startsWith("Upload failed")
                              ? "bad"
                              : "neutral"
                        }
                      >
                        {documentStatus}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="field-label">
                      GPS location
                    </label>

                    <button
                      onClick={captureGps}
                      className={`btn justify-between w-full ${
                        gps
                          ? "!border-[var(--accent)] !text-[var(--accent)]"
                          : ""
                      }`}
                      disabled={busy}
                    >
                      <span className="flex items-center gap-2">
                        <Icon name="units" size={14} />
                        Capture GPS
                      </span>

                      <Badge tone={gps ? "good" : "neutral"}>
                        {gps
                          ? `±${Math.round(gps.accuracy)} m`
                          : gpsPermissionStatus}
                      </Badge>
                    </button>

                    <div className="text-[10.5px] text-[var(--muted)]">
                      Location is recorded only when the browser provides
                      actual coordinates with permission. Permission outcome
                      is sent separately from the coordinates.
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    className="btn btn-primary"
                    disabled={busy || !validResult || Boolean(pendingDocumentId)}
                    onClick={() => {
                      const item = buildResult();

                      if (online) {
                        submitNow(item);
                      } else if (documentFile) {
                        setToast(
                          "Reconnect before submitting with a document. The current offline queue stores result data only."
                        );
                      } else {
                        saveOffline(item);
                      }
                    }}
                  >
                    <Icon name="arrow" size={14} />
                    {online ? "Transmit now" : "Save offline"}
                  </button>

                  <button
                    className="btn"
                    disabled={busy || Boolean(documentFile) || !validResult || Boolean(pendingDocumentId)}
                    onClick={() => saveOffline(buildResult())}
                  >
                    Queue for later sync
                  </button>
                </div>

                {pendingDocumentId && <button className="btn btn-primary" disabled={busy || !online} onClick={retryDocument}>Retry document upload</button>}
                {documentFile && (
                  <Note tone="warn">
                    The selected document is not included in the offline
                    queue. Upload it while connected to the server.
                  </Note>
                )}
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="field-label">
                      Incident category
                    </label>

                    <select
                      className="select"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="field-label">
                      Severity
                    </label>

                    <select
                      className="select"
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value)}
                    >
                      {["low", "medium", "high", "critical"].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="field-label">
                    Description
                  </label>

                  <textarea
                    className="input min-h-[90px]"
                    placeholder="Describe only what was directly observed…"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <label className="flex items-center gap-2 text-[12px] text-[var(--ink-2)]">
                  <input
                    type="checkbox"
                    checked={locationShared}
                    onChange={(e) =>
                      setLocationShared(e.target.checked)
                    }
                  />
                  Voluntarily share captured reporting location for safety follow-up
                </label>

                {locationShared && <button className="btn" onClick={captureGps}>{gps ? "Refresh location" : "Capture location"}</button>}

                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn btn-primary"
                    disabled={busy || !description.trim() || (locationShared && !gps)}
                    onClick={() => {
                      const item = buildIncident();
                      online ? submitNow(item) : saveOffline(item);
                    }}
                  >
                    <Icon name="arrow" size={14} />
                    {online ? "Transmit alert now" : "Save offline"}
                  </button>

                  <button
                    className="btn"
                    disabled={busy || !description.trim() || (locationShared && !gps)}
                    onClick={() => saveOffline(buildIncident())}
                  >
                    Queue incident locally
                  </button>
                </div>

                <Note tone="warn">
                  Locally saved reports are distinct from alerts successfully
                  transmitted to the response team. Evidence is collected
                  only when safe to do so.
                </Note>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="xl:col-span-2 space-y-4">
        <div className="card">
          <div className="card-head"><div><div className="card-title">Synchronisation queue</div><div className="card-sub">{DURABLE_QUEUE ? "Local browser storage" : "Memory only"} · unique submission IDs</div></div><Badge tone={queue.filter((q) => q.status !== "synced").length ? "warn" : "good"}>{queue.filter((q) => q.status !== "synced").length} pending</Badge></div>
          <div className="card-pad">
            <button className="btn btn-primary w-full mb-3" onClick={syncAll} disabled={busy || !online || queue.filter((q) => q.status !== "synced").length === 0}><Icon name="check" size={14} />Sync pending submissions</button>
            {queue.length === 0 && <div className="text-[11.5px] text-[var(--muted)] text-center py-5">Queue empty. Offline entries will appear here.</div>}
            <div className="space-y-2 max-h-[330px] overflow-y-auto scroll-thin">{queue.map((q) => <div key={q.clientId} className="border border-[var(--line)] rounded-md p-3"><div className="flex items-center justify-between gap-2"><span className="text-[11.5px] font-semibold truncate">{q.label}</span><Badge tone={q.status === "synced" ? "good" : q.status === "error" ? "bad" : "warn"}>{q.status}</Badge></div><div className="mono text-[9.5px] text-[var(--muted)] mt-1.5 truncate">{q.clientId}</div><div className="text-[10.5px] text-[var(--ink-2)] mt-1">{q.message ?? (q.status === "pending" ? "Locally saved · not yet transmitted" : "")}</div>{q.status === "error" && <button className="btn btn-sm mt-2" onClick={() => persist(queue.filter((queued) => queued.clientId !== q.clientId))}>Discard queued item</button>}</div>)}</div>
            {queue.length > 0 && <button className="btn btn-sm w-full mt-3" onClick={() => { if (window.confirm("Discard all queued reports? Unsent reports cannot be recovered.")) persist([]); }}>Clear local queue</button>}
          </div>
        </div>
        <div className="card card-pad"><div className="eyebrow mb-3">Offline-first architecture</div><div className="space-y-2.5 text-[11.5px] text-[var(--ink-2)]">{[DURABLE_QUEUE ? "Development browser storage is not encrypted at rest" : "Production queue is held in memory only", "Assigned polling unit directory cached in the page", "Unique client IDs and canonical payload fingerprints", "Idempotent retries with explicit conflict responses", "Server acknowledgement recorded before status update", "Manual retry and discard controls for failed items", "Use the mobile app for durable offline storage"].map((x) => <div key={x} className="flex gap-2"><Icon name="check" size={13} className="text-[var(--accent)] mt-0.5 shrink-0" />{x}</div>)}</div></div>
        <div className="p-1"><Note>USSD and SMS gateway integration is coming soon. Results received through any channel require independent review.</Note></div>
      </div>
    </div>
  );
}
