/**
 * The consolidated client report. Every number is calculated here from the
 * records; the AI only writes text around these numbers.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEPARTMENTS, departmentLabel } from "./departments";
import type { FmDictionary as F } from "./i18n";
import { groupKpis, sumKpis, type KpiRow, type Kpis, type Period } from "./kpi";

export const SECTION_KEYS = [
  "executive_summary", "overall_performance", ...DEPARTMENTS, "ppm", "cm", "contractors", "kpi_sla",
  "outstanding", "observations", "repeat", "risks", "actions", "recommendations", "conclusion",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export type Section = { key: SectionKey; body: string };

type Job = { kind: string; reference: string | null; title: string; department: string | null; contractor: string | null; equipment: string | null; priority: string; status: string; date: string | null };
type Observation = { title: string; department: string | null; priority: string; status: string; action: string | null; responsible: string | null; target: string | null };
export type ReportMetrics = {
  overall: Kpis;
  previous: Kpis;
  previousPeriod: Period;
  departments: { department: string | null; kpis: Kpis }[];
  contractors: { name: string | null; kpis: Kpis }[];
  targets: { ppm: number | null; cm: number | null };
  outstanding: Job[];
  outstandingTotal: number;
  observations: Observation[];
  observationsTotal: number;
  repeat: { tag: string; name: string; department: string | null; failures: number; downtimeHours: number | null }[];
  undated: { ppm: number; cm: number };
  documents: { name: string; contractor: string | null; analysed: boolean }[];
};

export const LIST_LIMIT = 40;

/** The period of the same length just before. A whole month gives the whole month before. */
export function previousPeriod(p: Period): Period {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const from = d(p.from);
  const to = d(p.to);
  const lastDay = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0));
  if (from.getUTCDate() === 1 && lastDay.getTime() === to.getTime()) {
    const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth() + 1;
    return {
      from: iso(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - months, 1))),
      to: iso(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 0))),
    };
  }
  const days = (to.getTime() - from.getTime()) / 86_400_000 + 1;
  return { from: iso(new Date(from.getTime() - days * 86_400_000)), to: iso(new Date(from.getTime() - 86_400_000)) };
}

function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  // A failed query must stop the report, not appear as "no records".
  if (r.error || r.data === null) throw new Error(`report ${what}: ${r.error?.message ?? "no data"}`);
  return r.data;
}

export async function reportMetrics(supabase: SupabaseClient, ws: string, period: Period, periodEnd: string): Promise<ReportMetrics> {
  const before = previousPeriod(period);
  const args = (p: Period) => ({ ws, p_from: p.from, p_to: p.to });
  const [rowsR, prevR, repeatR, undatedR, jobsR, obsR, contractorsR, settingsR, docsR] = await Promise.all([
    supabase.rpc("fm_kpi_rows", args(period)),
    supabase.rpc("fm_kpi_rows", args(before)),
    supabase.rpc("fm_repeat_failures", args(period)),
    supabase.rpc("fm_undated", { ws }),
    supabase
      .from("fm_work_orders")
      .select("kind, reference, title, department, priority, status, planned_date, reported_at, fm_contractors(name), fm_equipment(tag)", { count: "exact" })
      .eq("workspace_id", ws)
      .in("status", ["open", "in_progress"])
      .or(`and(kind.eq.ppm,planned_date.lte.${period.to}),and(kind.eq.cm,reported_at.lte.${periodEnd})`)
      .order("planned_date", { ascending: true, nullsFirst: false })
      .order("reported_at", { ascending: true })
      .limit(500),
    supabase
      .from("fm_observations")
      .select("title, department, priority, status, corrective_action, responsible, target_date", { count: "exact" })
      .eq("workspace_id", ws)
      .neq("status", "closed")
      .lte("created_at", periodEnd)
      .order("target_date", { ascending: true, nullsFirst: false })
      .limit(500),
    supabase.from("fm_contractors").select("id, name").eq("workspace_id", ws),
    supabase.from("fm_settings").select("ppm_target, cm_target").eq("workspace_id", ws).maybeSingle(),
    supabase
      .from("fm_documents")
      .select("file_name, analysed_at, fm_contractors(name)")
      .eq("workspace_id", ws)
      .eq("doc_type", "contractor_report")
      .gte("period_month", `${period.from.slice(0, 7)}-01`)
      .lte("period_month", period.to)
      .limit(100),
  ]);
  const rows = must(rowsR, "kpis") as KpiRow[];
  const names = new Map((must(contractorsR, "contractors") as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  if (settingsR.error) throw new Error(`report settings: ${settingsR.error.message}`);
  const undated = (must(undatedR, "undated") as { ppm: number; cm: number }[])[0];
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const rank: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };
  type Named = { name: string } | null;

  return {
    overall: sumKpis(rows),
    previous: sumKpis(must(prevR, "previous") as KpiRow[]),
    previousPeriod: before,
    departments: [...groupKpis(rows, "department")].map(([department, kpis]) => ({ department, kpis })),
    contractors: [...groupKpis(rows, "contractor_id")].map(([id, kpis]) => ({ name: id ? names.get(id) ?? null : null, kpis })),
    targets: { ppm: num(settingsR.data?.ppm_target), cm: num(settingsR.data?.cm_target) },
    outstanding: must(jobsR, "jobs")
      .map((j) => ({
        kind: j.kind as string,
        reference: j.reference as string | null,
        title: j.title as string,
        department: j.department as string | null,
        contractor: (j.fm_contractors as unknown as Named)?.name ?? null,
        equipment: (j.fm_equipment as unknown as { tag: string } | null)?.tag ?? null,
        priority: j.priority as string,
        status: j.status as string,
        date: j.kind === "ppm" ? (j.planned_date as string | null) : ((j.reported_at as string | null)?.slice(0, 10) ?? null),
      }))
      .sort((a, b) => rank[a.priority] - rank[b.priority])
      .slice(0, LIST_LIMIT),
    outstandingTotal: jobsR.count ?? 0,
    observations: must(obsR, "observations")
      .map((o) => ({
        title: o.title as string,
        department: o.department as string | null,
        priority: o.priority as string,
        status: o.status as string,
        action: o.corrective_action as string | null,
        responsible: o.responsible as string | null,
        target: o.target_date as string | null,
      }))
      .sort((a, b) => rank[a.priority] - rank[b.priority])
      .slice(0, LIST_LIMIT),
    observationsTotal: obsR.count ?? 0,
    repeat: (must(repeatR, "repeat") as Record<string, unknown>[]).map((r) => ({
      tag: String(r.tag),
      name: String(r.name),
      department: r.department as string | null,
      failures: Number(r.failures),
      downtimeHours: num(r.downtime_hours),
    })),
    undated: { ppm: Number(undated?.ppm ?? 0), cm: Number(undated?.cm ?? 0) },
    documents: must(docsR, "documents").map((d) => ({
      name: d.file_name as string,
      contractor: (d.fm_contractors as unknown as Named)?.name ?? null,
      analysed: !!d.analysed_at,
    })),
  };
}

export const hasRecords = (m: ReportMetrics) => m.overall.ppmPlanned + m.overall.cmTotal > 0;

/**
 * Figures in the text that are not among the calculated numbers. Shown as a
 * warning to the person who reviews the draft.
 */
export function unverifiedNumbers(sections: Section[], metrics: ReportMetrics, allowed: string[] = []): string[] {
  const western = (s: string) =>
    s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/٫/g, ".").replace(/٬/g, ",").replace(/٪/g, "%");
  const numbers = (s: string) => (western(s).match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
  const known = new Set([...numbers(JSON.stringify(metrics)), ...allowed.flatMap(numbers)]);
  // Differences against the previous period or a target are fair calculations.
  const { overall: o, previous: p, targets: t } = metrics;
  for (const [a, b] of [
    [o.ppmCompliance, p.ppmCompliance], [o.cmClosureRate, p.cmClosureRate], [o.slaCompliance, p.slaCompliance], [o.ppmOnTime, p.ppmOnTime],
    [o.ppmCompliance, t.ppm], [o.cmClosureRate, t.cm], [o.avgResponseHours, p.avgResponseHours], [o.avgResolutionHours, p.avgResolutionHours],
    [o.ppmPlanned, o.ppmCompleted], [o.ppmPlanned, p.ppmPlanned], [o.cmTotal, p.cmTotal], [o.downtimeHours, p.downtimeHours],
  ]) {
    if (a !== null && b !== null) known.add(Math.round(Math.abs(a - b) * 100) / 100);
  }
  const out = new Set<string>();
  for (const s of sections) {
    // List numbering ("1. ...") is not a figure.
    const text = western(s.body).replace(/^\s*\d+[.)]\s/gm, "");
    for (const m of text.matchAll(/(\d+(?:,\d{3})*(?:\.\d+)?)\s?(%)?/g)) {
      if (!known.has(Number(m[1].replace(/,/g, "")))) out.add(`${m[1]}${m[2] ?? ""}`);
    }
  }
  return [...out].slice(0, 20);
}

/* ------------------------ Tables for all formats ------------------------ */

export type ReportTable = { key: SectionKey; headers: string[]; rows: string[][]; note?: string };

export const show = (v: number | null, suffix: string, none: string) => (v === null ? none : `${v}${suffix}`);

export function reportTables(m: ReportMetrics, f: F, locale: "en" | "ar"): ReportTable[] {
  const none = f.common.noData;
  const dept = (d: string | null) => departmentLabel(d, locale);
  const of = (a: number, b: number) => (b ? f.kpi.of(a, b) : none);
  const kpiCells = (k: Kpis) => [
    of(k.ppmCompleted, k.ppmPlanned), show(k.ppmCompliance, "%", none), of(k.cmClosed, k.cmTotal), show(k.cmClosureRate, "%", none), show(k.slaCompliance, "%", none),
  ];
  const kpiHeaders = [f.kpi.planned + " (PPM)", f.kpi.ppmCompliance, "CM", f.kpi.cmClosure, f.kpi.sla];
  const o = m.overall;
  const p = m.previous;
  const pr = (k: string) => f.priorities[k as keyof F["priorities"]] ?? k;
  const more = (shown: number, total: number) => (total > shown ? f.kpi.of(shown, total) : undefined);

  const tables: ReportTable[] = [
    {
      key: "overall_performance",
      headers: [f.reports.measure, f.reports.period, f.reports.previousPeriod],
      rows: [
        [f.kpi.ppmCompliance, show(o.ppmCompliance, "%", none), show(p.ppmCompliance, "%", none)],
        [f.kpi.cmClosure, show(o.cmClosureRate, "%", none), show(p.cmClosureRate, "%", none)],
        [f.kpi.sla, show(o.slaCompliance, "%", none), show(p.slaCompliance, "%", none)],
        [f.kpi.response, o.avgResponseHours === null ? none : f.kpi.hours(o.avgResponseHours), p.avgResponseHours === null ? none : f.kpi.hours(p.avgResponseHours)],
        [f.kpi.resolution, o.avgResolutionHours === null ? none : f.kpi.hours(o.avgResolutionHours), p.avgResolutionHours === null ? none : f.kpi.hours(p.avgResolutionHours)],
        [f.kpi.downtime, o.downtimeHours === null ? none : f.kpi.hours(o.downtimeHours), p.downtimeHours === null ? none : f.kpi.hours(p.downtimeHours)],
      ],
    },
    { key: "ppm", headers: [f.common.department, f.kpi.planned, f.kpi.completed, f.kpi.overdue, f.kpi.ppmCompliance], rows: m.departments.filter((d) => d.kpis.ppmPlanned).map((d) => [dept(d.department), String(d.kpis.ppmPlanned), String(d.kpis.ppmCompleted), String(d.kpis.ppmOverdue), show(d.kpis.ppmCompliance, "%", none)]) },
    { key: "cm", headers: [f.common.department, f.kpi.total, f.kpi.closed, f.kpi.openCm, f.kpi.cmClosure], rows: m.departments.filter((d) => d.kpis.cmTotal).map((d) => [dept(d.department), String(d.kpis.cmTotal), String(d.kpis.cmClosed), String(d.kpis.cmOpen), show(d.kpis.cmClosureRate, "%", none)]) },
    { key: "contractors", headers: [f.common.contractor, ...kpiHeaders], rows: m.contractors.map((c) => [c.name ?? f.common.unassigned, ...kpiCells(c.kpis)]) },
    {
      key: "kpi_sla",
      headers: [f.reports.measure, f.reports.period, f.reports.target],
      rows: [
        [f.kpi.ppmCompliance, show(o.ppmCompliance, "%", none), show(m.targets.ppm, "%", "—")],
        [f.kpi.cmClosure, show(o.cmClosureRate, "%", none), show(m.targets.cm, "%", "—")],
        [f.kpi.sla, o.slaMeasured ? `${o.slaCompliance}% (${f.kpi.jobs(o.slaMeasured)})` : none, "—"],
      ],
    },
    {
      key: "outstanding",
      headers: [f.maintenance.type, f.maintenance.reference, f.common.title, f.common.department, f.common.contractor, f.common.priority, f.overview.due],
      rows: m.outstanding.map((j) => [j.kind.toUpperCase(), j.reference ?? "—", j.title, dept(j.department), j.contractor ?? "—", pr(j.priority), j.date ?? "—"]),
      note: more(m.outstanding.length, m.outstandingTotal),
    },
    {
      key: "repeat",
      headers: [f.equipment.tag, f.equipment.name, f.common.department, f.overview.failures, f.kpi.downtime],
      rows: m.repeat.map((r) => [r.tag, r.name, dept(r.department), String(r.failures), r.downtimeHours === null ? none : f.kpi.hours(r.downtimeHours)]),
    },
    {
      key: "actions",
      headers: [f.common.title, f.common.department, f.observations.action, f.observations.responsible, f.observations.target, f.common.status],
      rows: m.observations.map((x) => [x.title, dept(x.department), x.action ?? "—", x.responsible ?? "—", x.target ?? "—", f.observationStatuses[x.status as "open"] ?? x.status]),
      note: more(m.observations.length, m.observationsTotal),
    },
  ];
  for (const d of DEPARTMENTS) {
    const k = m.departments.find((x) => x.department === d)?.kpis;
    if (k) tables.push({ key: d, headers: kpiHeaders, rows: [kpiCells(k)] });
  }
  return tables.filter((t) => t.rows.length);
}
