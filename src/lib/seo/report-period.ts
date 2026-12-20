/**
 * Period figures for daily, weekly and monthly reports, cut from the daily rows that
 * Search Console and GA4 snapshots already store. Measured data only: a previous
 * period is shown only when the rows (or an older snapshot) really cover it.
 */

export type GscDay = { keys: string[]; clicks: number; impressions: number; ctr?: number; position: number };
export type GaDay = Record<string, string | number>;

export const PERIOD_DAYS = { daily: 1, weekly: 7, monthly: 28, custom: 28 } as const;

const sortByDate = <T,>(rows: T[], key: (r: T) => string) => [...rows].sort((a, b) => key(a).localeCompare(key(b)));

export function gscTotals(rows: GscDay[]) {
  const clicks = rows.reduce((n, r) => n + (r.clicks ?? 0), 0);
  const impressions = rows.reduce((n, r) => n + (r.impressions ?? 0), 0);
  const position = impressions ? Math.round((rows.reduce((n, r) => n + r.position * r.impressions, 0) / impressions) * 10) / 10 : null;
  return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position };
}

/** The last `days` days of Search Console data and the `days` before them (null when not covered). */
export function gscWindow(byDate: GscDay[] | null | undefined, days: number) {
  const rows = sortByDate(byDate ?? [], (r) => r.keys[0]);
  if (!rows.length) return null;
  const cur = rows.slice(-days);
  const prev = rows.length >= days * 2 ? rows.slice(-days * 2, -days) : null;
  return { from: cur[0].keys[0], to: cur[cur.length - 1].keys[0], current: gscTotals(cur), previous: prev ? gscTotals(prev) : null, prevFrom: prev?.[0].keys[0] ?? null };
}

const GA_SUM = ["sessions", "totalUsers", "engagedSessions", "keyEvents", "totalRevenue"] as const;
export function gaTotals(rows: GaDay[]) {
  const t: Record<string, number> = {};
  for (const k of GA_SUM) t[k] = rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);
  t.engagementRate = t.sessions ? t.engagedSessions / t.sessions : 0;
  return t;
}
const gaDate = (r: GaDay) => String(r.date ?? "");
const isoDay = (d: string) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d);

/** The last `days` days of organic GA4 data and the `days` before them (null when not covered). */
export function gaWindow(byDate: GaDay[] | null | undefined, days: number) {
  const rows = sortByDate(byDate ?? [], gaDate);
  if (!rows.length) return null;
  const cur = rows.slice(-days);
  const prev = rows.length >= days * 2 ? rows.slice(-days * 2, -days) : null;
  return { from: isoDay(gaDate(cur[0])), to: isoDay(gaDate(cur[cur.length - 1])), current: gaTotals(cur), previous: prev ? gaTotals(prev) : null };
}

/** Percentage change, rounded to one decimal; null without a base. */
export function change(cur: number | null | undefined, prev: number | null | undefined) {
  if (cur === null || cur === undefined || prev === null || prev === undefined || prev === 0) return null;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

/** Which month of a 90-day plan is "next month", from the plan's age (1-3, or null when the plan is used up). */
export function nextPlanMonth(createdAt: string, now = new Date()) {
  const ageMonths = Math.floor((now.getTime() - new Date(createdAt).getTime()) / (30 * 86_400_000));
  const m = ageMonths + 2; // month 1 is the current month when the plan is new
  return m <= 3 ? m : null;
}
