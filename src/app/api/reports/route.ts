import { isReportScope } from "@/lib/report-scope";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { getElectionPreference } from "@/lib/election";
import { generatedReports } from "@/db/schema";
import { GET as exportGet } from "@/app/api/export/route";

import { requireExport } from "../../../../auth-security/export-policy";
import { protectedRoute } from "../../../../auth-security/guard";
import {
  parseBody,
  reportSchema,
  SecurityError,
} from "../../../../auth-security/policy";
import { securityAudit } from "../../../../auth-security/security";

export const dynamic = "force-dynamic";

const mergedReportSchema = reportSchema.extend({
  scope: z.string().refine(isReportScope, "Invalid report scope").default("National"),
  title: z.string().trim().min(1).max(150),
});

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

export const GET = protectedRoute("report", async (_req, p) => {
  const { selectedElectionId } = await getElectionPreference();
  if (!selectedElectionId) return Response.json({ ok: true, reports: [] });
  const rows = await db
    .select()
    .from(generatedReports)
    .where(eq(generatedReports.electionId, selectedElectionId))
    .orderBy(desc(generatedReports.generatedAt))
    .limit(30);

  const scopedRoles = [
    "state_administrator",
    "lga_coordinator",
    "ward_coordinator",
  ];

  const reports = scopedRoles.includes(p.role)
    ? rows.filter((r) => r.generatedBy === p.id)
    : rows;

  return Response.json({ ok: true, reports });
});

export const POST = protectedRoute("report", async (req, p) => {
  const body = await parseBody(req, mergedReportSchema);

  await requireExport(body.type);

  if (body.type === "audit" && body.scope !== "National") {
    throw new SecurityError(
      400,
      "Audit exports currently support National scope only.",
    );
  }

  const params = new URLSearchParams({
    type: body.type,
    scope: body.scope,
  });

  const download = `/api/export?${params.toString()}`;
  const exportUrl = new URL(download, req.url);

  // Preserve the request headers for the authenticated export.
  const exportResponse = await exportGet(
    new Request(exportUrl, {
      headers: req.headers,
    }),
  );

  if (!exportResponse.ok) {
    return exportResponse;
  }

  const csv = await exportResponse.text();
  const rowCount = countCsvRecords(csv);

  const { selectedElectionId } = await getElectionPreference();
  if (!selectedElectionId) throw new SecurityError(409, "Select an active election first.");
  const row = await db.transaction(async (tx) => {
    const [report] = await tx
      .insert(generatedReports)
      .values({
        electionId: selectedElectionId,
        title: body.title,
        category: body.category,
        format: body.format,
        scope: body.scope,
        generatedBy: p.id,
        rowCount,
        status: "ready",
      })
      .returning();

    await securityAudit(tx, p.id, "REPORT_GENERATED", report.id);

    return report;
  });

  return Response.json({
    ok: true,
    id: row.id,
    rowCount,
    download,
  });
});