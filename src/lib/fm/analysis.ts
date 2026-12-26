import { pct } from "./kpi";
import type { ReportAnalysis } from "./ingest";

export type { ReportAnalysis };
export type ReportedKpis = { ppmCompliance: number | null; cmClosureRate: number | null; ppm: [number, number] | null; cm: [number, number] | null; downtimeHours: number | null };

/** Percentages from the counts stated in a contractor's report, with the same formula as our own KPIs. */
export function reportedKpis(a: ReportAnalysis): ReportedKpis {
  const v = (k: keyof ReportAnalysis["figures"]) => a.figures[k].value;
  const pair = (part: number | null, whole: number | null): [number, number] | null => (part !== null && whole !== null && whole > 0 ? [part, whole] : null);
  const ppm = pair(v("ppm_completed"), v("ppm_planned"));
  const cm = pair(v("cm_closed"), v("cm_total"));
  return { ppm, cm, ppmCompliance: ppm && pct(...ppm), cmClosureRate: cm && pct(...cm), downtimeHours: v("downtime_hours") };
}

/** Share of the expected contents that the report has; "partly" counts half. */
export function completeness(a: ReportAnalysis): number | null {
  const score = a.checks.reduce((n, c) => n + (c.present === "yes" ? 1 : c.present === "partial" ? 0.5 : 0), 0);
  return pct(score, a.checks.length);
}
