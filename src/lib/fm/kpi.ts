/**
 * Maintenance KPI calculations. The database counts (fm_kpi_rows); this file
 * adds them up and divides. Missing data stays missing: a KPI with nothing
 * to measure is null and shown as "no data", never 0%.
 */
export type KpiRow = {
  department: string | null;
  contractor_id: string | null;
  ppm_planned: number;
  ppm_completed: number;
  ppm_on_time: number;
  ppm_overdue: number;
  cm_total: number;
  cm_closed: number;
  cm_open: number;
  response_hours: number | null;
  response_n: number;
  resolution_hours: number | null;
  resolution_n: number;
  downtime_hours: number | null;
  downtime_n: number;
  sla_met: number;
  sla_n: number;
};

export type Kpis = {
  ppmPlanned: number;
  ppmCompleted: number;
  ppmOverdue: number;
  /** Completed PPM / Planned PPM x 100 */
  ppmCompliance: number | null;
  /** Completed on or before the planned date / Planned PPM x 100 */
  ppmOnTime: number | null;
  cmTotal: number;
  cmClosed: number;
  cmOpen: number;
  /** Closed CM / Total CM x 100 */
  cmClosureRate: number | null;
  avgResponseHours: number | null;
  avgResolutionHours: number | null;
  /** Sum of recorded downtime only; downtimeRecorded says on how many jobs. */
  downtimeHours: number | null;
  downtimeRecorded: number;
  slaCompliance: number | null;
  slaMeasured: number;
};

const n = (v: unknown) => Number(v ?? 0) || 0;
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
export const pct = (part: number, whole: number): number | null => (whole > 0 ? round((part / whole) * 100) : null);

export function sumKpis(rows: KpiRow[]): Kpis {
  const t = (k: keyof KpiRow) => rows.reduce((a, r) => a + n(r[k]), 0);
  const avg = (sum: number, count: number) => (count > 0 ? round(sum / count) : null);
  const planned = t("ppm_planned");
  const total = t("cm_total");
  const downtimeN = t("downtime_n");
  return {
    ppmPlanned: planned,
    ppmCompleted: t("ppm_completed"),
    ppmOverdue: t("ppm_overdue"),
    ppmCompliance: pct(t("ppm_completed"), planned),
    ppmOnTime: pct(t("ppm_on_time"), planned),
    cmTotal: total,
    cmClosed: t("cm_closed"),
    cmOpen: t("cm_open"),
    cmClosureRate: pct(t("cm_closed"), total),
    avgResponseHours: avg(t("response_hours"), t("response_n")),
    avgResolutionHours: avg(t("resolution_hours"), t("resolution_n")),
    downtimeHours: downtimeN > 0 ? round(t("downtime_hours"), 2) : null,
    downtimeRecorded: downtimeN,
    slaCompliance: pct(t("sla_met"), t("sla_n")),
    slaMeasured: t("sla_n"),
  };
}

export function groupKpis<K extends "department" | "contractor_id">(rows: KpiRow[], key: K): Map<string | null, Kpis> {
  const groups = new Map<string | null, KpiRow[]>();
  for (const r of rows) groups.set(r[key], [...(groups.get(r[key]) ?? []), r]);
  return new Map([...groups].map(([k, v]) => [k, sumKpis(v)]));
}

/* ------------------------------- Periods ------------------------------- */

export type Period = { from: string; to: string };
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** First and last day of a month given as "2026-11". Null when invalid. */
export function monthPeriod(month: string): Period | null {
  const m = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  return { from: `${month}-01`, to: iso(new Date(Date.UTC(+m[1], +m[2], 0))) };
}

/** "2026-11" for today in the given time zone. */
export function currentMonth(timeZone: string, now = new Date()): string {
  return today(timeZone, now).slice(0, 7);
}

export function today(timeZone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return iso(now);
  }
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m - 1 + by, 1))).slice(0, 7);
}
