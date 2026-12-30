import { desc } from "drizzle-orm";
import { db } from "@/db";
import { generatedReports } from "@/db/schema";
import { appendAudit, currentRole } from "@/lib/audit";
import { GET as exportGet } from "@/app/api/export/route";

export const dynamic = "force-dynamic";

const TYPES = [
  "overview",
  "results",
  "polling-units",
  "submissions",
  "incidents",
  "audit",
  "agents",
  "gps",
  "coverage",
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

const FORMATS = ["CSV"];

function countCsvRecords(csv: string) {
  let records = 0;
  let insideQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];

    if (char === '"') {
      if (insideQuotes && csv[i + 1] === '"') {
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === "\n" && !insideQuotes) {
      records++;
    }
  }

  if (csv.length > 0 && !csv.endsWith("\n")) {
    records++;
  }

  return Math.max(0, records - 1);
}

export async function GET() {
  try {
    const rows = await db
      .select()
      .from(generatedReports)
      .orderBy(desc(generatedReports.generatedAt))
      .limit(30);

    return Response.json({ ok: true, reports: rows });
  } catch (error) {
    console.error("Loading generated reports failed:", error);

    return Response.json(
      { ok: false, error: "Unable to load generated reports." },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json(
        { ok: false, error: "Invalid report request." },
        { status: 400 },
      );
    }

    const type = String(body.type ?? "");
    const scope = String(body.scope ?? "National");
    const format = String(body.format ?? "CSV");
    const title = String(body.title ?? "Situation room export").trim();

    if (!TYPES.includes(type)) {
      return Response.json(
        { ok: false, error: "Unknown report dataset." },
        { status: 400 },
      );
    }

    if (!SCOPES.includes(scope)) {
      return Response.json(
        { ok: false, error: "Unknown report scope." },
        { status: 400 },
      );
    }

    if (!FORMATS.includes(format)) {
      return Response.json(
        { ok: false, error: "Unsupported report format." },
        { status: 400 },
      );
    }

    if (!title || title.length > 150) {
      return Response.json(
        { ok: false, error: "Report title must contain 1–150 characters." },
        { status: 400 },
      );
    }

    if (type === "audit" && scope !== "National") {
      return Response.json(
        {
          ok: false,
          error: "Audit exports currently support National scope only.",
        },
        { status: 400 },
      );
    }

    const role = await currentRole();

    if (role === "auditor" || role === "field_agent") {
      return Response.json(
        {
          ok: false,
          error: "Report generation is not available for this role.",
        },
        { status: 403 },
      );
    }

    const download = `/api/export?type=${encodeURIComponent(type)}&scope=${encodeURIComponent(scope)}`;

    const exportUrl = new URL(download, req.url);
    const exportResponse = await exportGet(new Request(exportUrl));

    if (!exportResponse.ok) {
      const errorData = await exportResponse.json().catch(() => null);

      return Response.json(
        {
          ok: false,
          error: errorData?.error ?? "Unable to generate the report export.",
        },
        { status: exportResponse.status },
      );
    }

    const csv = await exportResponse.text();
    const rowCount = countCsvRecords(csv);

    const generatedBy = String(
      body.generatedBy ?? "Situation Room Operator",
    ).slice(0, 150);

    const [row] = await db
      .insert(generatedReports)
      .values({
        title,
        category: String(body.category ?? "Situation summary").slice(0, 100),
        format,
        scope,
        generatedBy,
        rowCount,
        status: "ready",
      })
      .returning();

    await appendAudit({
      actor: generatedBy,
      action: "REPORT_GENERATED",
      entityType: "report",
      entityId: row.id,
      detail: `${title} generated in ${format} format from the ${type} dataset for ${scope} scope. Export contains ${rowCount} data rows.`,
    });

    return Response.json({
      ok: true,
      id: row.id,
      rowCount,
      download,
    });
  } catch (error) {
    console.error("Report generation failed:", error);

    return Response.json(
      {
        ok: false,
        error: error instanceof Error
          ? error.message
          : "Report generation failed.",
      },
      { status: 500 },
    );
  }
}
