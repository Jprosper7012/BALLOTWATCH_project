"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Note } from "@/components/ui";
import { Icon } from "@/components/icons";

const DATASETS = [
  { type: "overview", label: "Election situation room summary", category: "Situation summary", rows: "KPI summary" },
  { type: "results", label: "Verified results collation", category: "Results collation", rows: "Party totals" },
  { type: "coverage", label: "Reporting coverage by LGA", category: "Reporting progress", rows: "All LGAs" },
  { type: "polling-units", label: "Polling unit directory", category: "Geographical", rows: "Polling units" },
  { type: "submissions", label: "Submission & validation register", category: "Verification", rows: "All submissions" },
  { type: "incidents", label: "Election incident report", category: "Incident", rows: "All incidents" },
  { type: "gps", label: "GPS location verification", category: "Geospatial", rows: "GPS observations" },
  { type: "agents", label: "Agent performance & assignments", category: "Agents", rows: "All users" },
  { type: "audit", label: "Audit trail integrity export", category: "Audit", rows: "All events" },
];

const SCOPES = [
  "National",
  "Lagos",
  "Kano",
  "Rivers",
  "FCT Abuja",
  "All LGAs",
  "Open cases",
];

type Report = {
  id: string;
  title: string;
  category: string;
  format: string;
  scope: string;
  generatedBy: string;
  rowCount: number;
  generatedAt: string;
};

export function ReportsClient({
  reports,
  readOnly,
  role,
}: {
  reports: Report[];
  readOnly: boolean;
  role: string;
}) {
  const available = DATASETS.filter((d) =>
    d.type === "audit"
      ? ["super_administrator", "national_administrator"].includes(role)
      : d.type === "agents"
        ? role === "super_administrator"
        : true
  );
  const router = useRouter();

  const [type, setType] = useState("overview");
  const [title, setTitle] = useState("Daily Situation Room Summary");
  const [scope, setScope] = useState("National");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const generate = async () => {
    if (readOnly) {
      setToast("Your current role cannot generate reports.");
      return;
    }

    if (type === "audit" && scope !== "National") {
      setToast("Audit exports currently support National scope only.");
      return;
    }

    if (!title.trim()) {
      setToast("Please enter a report title.");
      return;
    }

    setBusy(true);
const generate = async () => {
  if (readOnly) {
    setToast("Your current role cannot generate reports.");
    return;
  }

  setBusy(true);
  setToast("");

  try {
    const dataset = available.find((item) => item.type === type);

    if (!dataset) {
      throw new Error("Please select a valid report dataset.");
    }

    const response = await fetch("/api/reports", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type,
        title: title.trim(),
        category: dataset.category,
        format: "CSV",
        scope,
      }),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.error ?? "Report generation failed.");
    }

    if (!data?.download) {
      throw new Error("No download URL was returned.");
    }

    setToast(
      `${title.trim()} generated successfully. ${data.rowCount ?? 0} data rows registered.`
    );

    router.refresh();
    window.location.href = data.download;
  } catch (error) {
    setToast(
      error instanceof Error
        ? error.message
        : "An unexpected error occurred while generating the report."
    );
  } finally {
    setBusy(false);
  }
};
  return (
    <>
      {toast && (
        <div className="mb-4 card card-pad !py-3 text-[12px] text-[var(--accent)] flex items-center justify-between">
          <span className="flex gap-2 items-center">
            <Icon name="check" size={15} />
            {toast}
          </span>
          <button
            onClick={() => setToast("")}
            className="text-[var(--muted)]"
            aria-label="Dismiss message"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-4">
        <div className="card xl:col-span-1">
          <div className="card-head">
            <div>
              <div className="card-title">Generate report</div>
              <div className="card-sub">
                Select a controlled dataset and scope
              </div>
            </div>
          </div>

          <div className="card-pad space-y-4">
            <div>
              <label className="field-label">Report dataset</label>
              <select
                className="select"
                value={type}
                onChange={(event) => {
                  const nextType = event.target.value;
                  setType(nextType);
                  setTitle(
                    available.find((item) => item.type === nextType)?.label ??
                      "Report",
                  );
                  setToast("");
                }}
              >
               {available.map((item) => (
                  <option key={item.type} value={item.type}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">Report title</label>
              <input
                className="input"
                value={title}
                maxLength={150}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div>
              <label className="field-label">Geographical scope</label>
              <select
                className="select"
                value={scope}
                onChange={(event) => {
                  setScope(event.target.value);
                  setToast("");
                }}
              >
                {SCOPES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              {type === "audit" && scope !== "National" && (
                <p className="help mt-1.5">
                  Audit exports currently support National scope only.
                </p>
              )}
            </div>

            <div>
              <label className="field-label">Export format</label>
              <select className="select" value="CSV" disabled>
                <option value="CSV">CSV</option>
              </select>
              <div className="help mt-1.5">
                CSV is currently supported. PDF, XLSX and DOCX are not yet
                implemented.
              </div>
            </div>

            <button
              className="btn btn-primary w-full"
              onClick={generate}
              disabled={
                busy ||
                readOnly ||
                !title.trim() ||
                (type === "audit" && scope !== "National")
              }
            >
              <Icon name="download" size={14} />
              {busy ? "Generating..." : "Generate & download"}
            </button>

            <Note tone="accent">
              Reports identify their selected dataset and scope. Check each
              export&apos;s source and limitations before relying on its figures.
            </Note>
          </div>
        </div>

        <div className="card xl:col-span-2">
          <div className="card-head">
            <div>
              <div className="card-title">Report catalogue</div>
              <div className="card-sub">
                Available reporting categories and their underlying datasets
              </div>
            </div>
            <Badge tone="neutral">{DATASETS.length} categories</Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 card-pad">
            {DATASETS.map((item) => (
              <div
                key={item.type}
                className="border border-[var(--line)] rounded-md p-3 flex items-start gap-3"
              >
                <div className="w-7 h-7 rounded-md bg-[#f0f5f2] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Icon name="reports" size={15} />
                </div>

                <div className="min-w-0">
                  <div className="text-[12px] font-semibold">
                    {item.label}
                  </div>
                  <div className="text-[10.5px] text-[var(--muted)] mt-1">
                    {item.category} · {item.rows}
                  </div>
                  <a
                    href={`/api/export?type=${encodeURIComponent(item.type)}&scope=National`}
                    className="text-[10.5px] font-semibold text-[var(--accent)] mt-1.5 inline-flex items-center gap-1"
                  >
                    National CSV <Icon name="arrow" size={11} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="card-title">Generated reports</div>
            <div className="card-sub">
              Registered report versions with generation metadata
            </div>
          </div>
          <Badge tone="neutral">{reports.length} reports</Badge>
        </div>

        <div className="overflow-x-auto scroll-thin">
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Category</th>
                <th>Format</th>
                <th>Scope</th>
                <th>Generated by</th>
                <th className="num">Rows</th>
                <th>Generated (WAT)</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <tr key={report.id}>
                  <td className="font-semibold text-[var(--ink)]">
                    {report.title}
                  </td>
                  <td>{report.category}</td>
                  <td>
                    <Badge
                      tone={report.format === "CSV" ? "good" : "neutral"}
                    >
                      {report.format}
                    </Badge>
                  </td>
                  <td>{report.scope}</td>
                  <td>{report.generatedBy}</td>
                  <td className="num">{report.rowCount}</td>
                  <td className="text-[11px] whitespace-nowrap">
                    {new Date(report.generatedAt).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "Africa/Lagos",
                    })}
                  </td>
                </tr>
              ))}

              {reports.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center">
                    No reports have been generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
