import { healthStatus } from "./types";

/** Helpers for the central owner dashboard. Only measured values; nothing is estimated. */

export type SiteSignals = {
  verified: boolean;
  score: number | null;
  criticalAlerts: number;
  highAlerts: number;
  availability: "ok" | "warning" | "failed" | "skipped" | null;
  availabilityDetail?: string | null;
  criticalIssues: number;
  googleError: boolean;
};

/** Why a website needs the owner's attention (empty = fine). */
export function attentionReasons(s: SiteSignals): string[] {
  const r: string[] = [];
  if (!s.verified) r.push("Ownership not verified: audits and security scans cannot run");
  if (s.availability === "warning" || s.availability === "failed") r.push(`Availability check: ${s.availabilityDetail ?? "problem"}`);
  if (s.criticalAlerts) r.push(`${s.criticalAlerts} critical security alert(s)`);
  else if (s.highAlerts) r.push(`${s.highAlerts} high security alert(s)`);
  const status = healthStatus(s.score);
  if (status === "Critical" || status === "Needs Improvement") r.push(`SEO health ${s.score}/100 (${status})`);
  if (s.criticalIssues) r.push(`${s.criticalIssues} critical SEO issue type(s)`);
  if (s.googleError) r.push("Google connection error: reconnect in Settings");
  return r;
}

/** Pages Google reports as indexed from the website's submitted sitemaps (Search Console), or null when unknown. */
export function googleIndexed(sitemaps: { indexed: number | null }[] | null | undefined): number | null {
  const known = (sitemaps ?? []).filter((m) => typeof m.indexed === "number");
  return known.length ? known.reduce((n, m) => n + (m.indexed as number), 0) : null;
}

export function priorityCounts(rows: { priority: string }[]) {
  const c = { critical: 0, high: 0, medium: 0, low: 0 } as Record<"critical" | "high" | "medium" | "low", number>;
  for (const r of rows) if (r.priority in c) c[r.priority as keyof typeof c]++;
  return c;
}
