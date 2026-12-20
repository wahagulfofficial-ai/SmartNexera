import "server-only";
import { getServiceClient } from "@/lib/supabase/admin";
import { checkAvailability, checkBacklinks, runPerformance, runSecurityAudit, runSeoAudit, syncGoogle } from "./jobs";
import { buildSecurityReport, buildSeoReport, type ReportPeriod } from "./report";

/**
 * Scheduled automation, per website, driven by /api/seo/cron.
 * Daily: availability, Google data + traffic-drop check, quick security check.
 * Weekly (Mondays, UTC): SEO audit, PageSpeed, weekly SEO report.
 * Monthly (1st, UTC): full security audit, monthly SEO and security reports.
 * Each website runs at most once per UTC day; websites not reached before the
 * time budget runs out are picked up first by the next run.
 */

export type ScheduleKinds = { daily: boolean; weekly: boolean; monthly: boolean };

export function dueSchedules(now: Date, s: { daily_enabled: boolean; weekly_enabled: boolean; monthly_enabled: boolean }): ScheduleKinds {
  return { daily: s.daily_enabled, weekly: s.weekly_enabled && now.getUTCDay() === 1, monthly: s.monthly_enabled && now.getUTCDate() === 1 };
}

type Db = NonNullable<ReturnType<typeof getServiceClient>>;

async function step(db: Db, site: { id: string; org_id: string }, schedule: string, task: string, fn: () => Promise<string | void>) {
  const started = new Date().toISOString();
  try {
    const detail = (await fn()) ?? "ok";
    const warning = /down|drop|critical/i.test(detail);
    await db.from("seo_automation_runs").insert({ org_id: site.org_id, website_id: site.id, schedule, task, status: warning ? "warning" : "ok", detail: detail.slice(0, 1000), started_at: started, finished_at: new Date().toISOString() });
  } catch (err) {
    await db.from("seo_automation_runs").insert({ org_id: site.org_id, website_id: site.id, schedule, task, status: "failed", detail: err instanceof Error ? err.message.slice(0, 1000) : "failed", started_at: started, finished_at: new Date().toISOString() });
  }
}

export async function saveReport(db: Db, site: { id: string; org_id: string }, kind: "seo" | "security", period: ReportPeriod, userId: string | null) {
  const data = kind === "seo" ? await buildSeoReport(db, site.id, period) : await buildSecurityReport(db, site.id, period);
  const { data: row, error } = await db.from("seo_reports").insert({ org_id: site.org_id, website_id: site.id, kind, period, period_start: data.period.start, period_end: data.period.end, data, generated_by: userId }).select("id").single();
  if (error) throw error;
  return row.id as string;
}

export async function runAutomationForSite(siteId: string, now: Date, budgetMs: number) {
  const db = getServiceClient();
  if (!db) throw new Error("not_configured");
  const { data: site } = await db.from("seo_websites").select("id, org_id, url, verified_at, status").eq("id", siteId).single();
  const { data: s } = await db.from("seo_website_settings").select("*").eq("website_id", siteId).single();
  if (!site || !s) return;
  const due = dueSchedules(now, s);
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();

  if (due.daily) {
    await step(db, site, "daily", "availability", async () => {
      const r = await checkAvailability(site.id);
      return r.up ? `up (HTTP ${r.status}, ${r.ms} ms)` : `down (${r.status || r.error})`;
    });
    await step(db, site, "daily", "google_data", async () => {
      const r = await syncGoogle(site.id, { thresholdPct: s.traffic_drop_pct });
      if (!r.gsc && !r.ga4) return "skipped: Google not connected";
      return r.alerts.length ? `traffic drop: ${r.alerts.join(" ")}` : `synced (${[r.gsc && "Search Console", r.ga4 && "Analytics"].filter(Boolean).join(", ")})`;
    });
    if (site.verified_at) {
      await step(db, site, "daily", "security_quick_check", async () => {
        const r = await runSecurityAudit(site.id, "daily", true);
        return `score ${r.score}, ${r.newAlerts} new alert(s)${r.newAlerts ? " (critical ones are emailed)" : ""}`;
      });
    }
  }
  if (due.weekly && site.verified_at && left() > 60_000) {
    await step(db, site, "weekly", "seo_audit", async () => {
      const r = await runSeoAudit(site.id, "weekly", null, Math.min(150_000, left() - 30_000));
      return `score ${r.score}, ${r.pages} pages, ${r.issues} issue types`;
    });
    if (left() > 100_000) await step(db, site, "weekly", "pagespeed", async () => { await runPerformance(site.id); return "mobile and desktop measured"; });
    await step(db, site, "weekly", "seo_report", async () => { await saveReport(db, site, "seo", "weekly", null); return "weekly SEO report generated"; });
    if (left() > 90_000) await step(db, site, "weekly", "backlink_check", async () => { const r = await checkBacklinks(site.id, Math.min(60_000, left() - 30_000), 40); return `${r.checked} linking pages checked, ${r.lost} newly lost`; });
  }
  if (due.monthly && site.verified_at && left() > 40_000) {
    await step(db, site, "monthly", "security_audit", async () => { const r = await runSecurityAudit(site.id, "monthly"); return `score ${r.score}, ${r.findings} finding(s)`; });
    await step(db, site, "monthly", "seo_report", async () => { await saveReport(db, site, "seo", "monthly", null); return "monthly SEO report generated"; });
    await step(db, site, "monthly", "security_report", async () => { await saveReport(db, site, "security", "monthly", null); return "monthly security report generated"; });
  }
}

/** Picks websites not yet processed today, stalest first, until the budget is used. */
export async function runAutomation(now = new Date(), budgetMs = 270_000) {
  const db = getServiceClient();
  if (!db) throw new Error("not_configured");
  const start = Date.now();
  const today = now.toISOString().slice(0, 10);
  const { data: sites } = await db.from("seo_websites").select("id").eq("status", "active");
  const { data: ran } = await db.from("seo_automation_runs").select("website_id, started_at").gte("started_at", `${today}T00:00:00Z`).neq("schedule", "manual");
  const done = new Set((ran ?? []).map((r) => r.website_id));
  const todo = (sites ?? []).map((s) => s.id).filter((id) => !done.has(id));
  const processed: string[] = [];
  for (const id of todo) {
    const left = budgetMs - (Date.now() - start);
    if (left < 45_000) break;
    await runAutomationForSite(id, now, left - 10_000);
    processed.push(id);
  }
  return { processed: processed.length, remaining: todo.length - processed.length };
}
