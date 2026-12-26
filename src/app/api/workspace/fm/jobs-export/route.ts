import { NextResponse, type NextRequest } from "next/server";
import { TEMPLATE_COLUMNS } from "@/lib/fm/import";
import { departmentLabel, isDepartment } from "@/lib/fm/departments";
import { fmApi } from "@/lib/fm/server";
import { monthPeriod } from "@/lib/fm/kpi";
import { zonedLocalToUtc } from "@/lib/workspace/time";
import { fileResponse, writeCsv, writeXlsx, type Cell } from "@/lib/fm/xlsx";

/** The maintenance list in the same columns as the import template. */
export async function GET(request: NextRequest) {
  const api = await fmApi({ limit: { key: "export", max: 60, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { supabase, ws, timeZone } = api;
  const q = request.nextUrl.searchParams;
  const kind = q.get("kind");
  const department = q.get("department");
  const period = monthPeriod(q.get("month") ?? "");

  const stamp = (v: string | null) =>
    v ? new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(v)) : null;
  const rows: Cell[][] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    let query = supabase
      .from("fm_work_orders")
      .select("*, fm_equipment(tag), fm_contractors(name)")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + 999);
    if (kind === "ppm" || kind === "cm") query = query.eq("kind", kind);
    if (isDepartment(department)) query = query.eq("department", department);
    if (period) {
      const start = zonedLocalToUtc(`${period.from}T00:00`, timeZone)!.toISOString();
      const end = zonedLocalToUtc(`${period.to}T23:59`, timeZone)!.toISOString().replace(":00.000Z", ":59.999Z");
      query = query.or(`and(kind.eq.ppm,planned_date.gte.${period.from},planned_date.lte.${period.to}),and(kind.eq.cm,reported_at.gte.${start},reported_at.lte.${end})`);
    }
    const { data, error } = await query;
    if (error) {
      console.error("[fm-export]", error.message);
      return NextResponse.json({ error: "error" }, { status: 500 });
    }
    for (const w of data) {
      rows.push([
        w.kind.toUpperCase(), w.reference, w.title, w.department ? departmentLabel(w.department, "en") : null, w.fm_equipment?.tag, w.fm_contractors?.name, w.location,
        w.priority, w.status, w.planned_date, stamp(w.reported_at), stamp(w.responded_at), stamp(w.completed_at),
        w.downtime_hours === null ? null : Number(w.downtime_hours), w.sla_hours === null ? null : Number(w.sla_hours), w.findings,
      ]);
    }
    if (data.length < 1000) break;
  }
  const table = [TEMPLATE_COLUMNS, ...rows];
  const name = `maintenance${period ? `-${q.get("month")}` : ""}`;
  if (q.get("format") === "csv") return fileResponse(writeCsv(table), `${name}.csv`);
  return fileResponse(await writeXlsx([{ name: "Maintenance", rows: table, widths: TEMPLATE_COLUMNS.map((c) => (c === "Title" || c === "Findings" ? 40 : 17)) }]), `${name}.xlsx`);
}
