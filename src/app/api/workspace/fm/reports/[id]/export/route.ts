import { NextResponse, type NextRequest } from "next/server";
import { fmApi, isUuid } from "@/lib/fm/server";
import { loadReport } from "@/lib/fm/report-data";
import { reportDocx } from "@/lib/fm/report-docx";
import { getFmDictionary } from "@/lib/fm/i18n";
import { fileResponse, writeXlsx, type Cell, type Sheet } from "@/lib/fm/xlsx";

/** The client report as Word or Excel. PDF comes from the print view. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/workspace/fm/reports/[id]/export">) {
  const { id } = await ctx.params;
  const api = await fmApi({ limit: { key: "export", max: 60, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const report = isUuid(id) ? await loadReport(api.supabase, id, api.timeZone) : null;
  if (!report) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { row } = report;
  const name = `${row.title}${row.report_no ? ` ${row.report_no}` : ""}`.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim().slice(0, 100) || "report";
  if (request.nextUrl.searchParams.get("format") !== "xlsx") return fileResponse(await reportDocx(report), `${name}.docx`);

  const f = getFmDictionary(row.language);
  const rtl = row.language === "ar";
  // Whole numbers and percentages become real Excel numbers.
  const cell = (s: string): Cell => (/^\d+(\.\d+)?$/.test(s) ? Number(s) : s);
  const cover: Sheet = {
    name: f.reports.sections.executive_summary,
    rtl,
    widths: [30, 100],
    rows: [
      [row.title, row.status === "approved" ? "" : f.reports.notApproved],
      ...report.cover,
      ...report.signatures.map((s) => [s.label, [s.name, s.date].filter(Boolean).join(" · ")]),
      ...report.sections.map((s) => [s.title, s.body]),
      ...report.notes.map((n) => [f.reports.dataNotes, n]),
    ],
  };
  const sheets = report.sections.flatMap((s): Sheet[] =>
    s.table ? [{ name: s.title, rtl, widths: s.table.headers.map((_, i) => (i === 0 ? 30 : 22)), rows: [s.table.headers, ...s.table.rows.map((r) => r.map(cell))] }] : [],
  );
  return fileResponse(await writeXlsx([cover, ...sheets]), `${name}.xlsx`);
}
