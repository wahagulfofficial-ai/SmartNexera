import "server-only";
import { getServiceClient } from "@/lib/supabase/admin";
import { checkAvailability, checkBacklinks, notify, recoverInterruptedJobs, runPerformance, runSecurityAudit, runSeoAudit, syncGoogle, syncProviders, syncRepoSecurity } from "./jobs";
import { buildSecurityReport, buildSeoReport, type ReportPeriod } from "./report";
import { fetchUrl } from "./net";
import { extractPage } from "./html";
import { parseRobots } from "./robots";
import { gscChanges, movers, technicalProblems, type Row, type Totals } from "./monitoring";
import { strikingDistance } from "./keywords";
import { generateStrategy, isAiConfigured, observeSite, SEO_MODEL, suggestPageChanges, websiteContext } from "./ai";

/**
 * Scheduled automation, per website, driven by /api/seo/cron (once a day).
 * Each website chooses which schedules run, the weekday for weekly jobs, the day of
 * the month for monthly jobs, and can switch off individual tasks. Each website runs
 * at most once per UTC day; websites not reached before the time budget runs out are
 * picked up first by the next run.
 */

export type Schedule = "daily" | "weekly" | "monthly";
export const AUTOMATION_TASKS: { key: string; schedule: Schedule; label: string; needs?: string }[] = [
  { key: "availability", schedule: "daily", label: "Website availability" },
  { key: "technical_check", schedule: "daily", label: "Critical technical errors (homepage, noindex, robots.txt, sitemap, key pages)", needs: "verified" },
  { key: "google_data", schedule: "daily", label: "Search Console changes, traffic drops and indexing problems", needs: "Google" },
  { key: "security_quick_check", schedule: "daily", label: "Critical security alerts, SSL expiry and unexpected changes", needs: "verified" },
  { key: "repo_security", schedule: "daily", label: "Exposed secrets and dependency alerts in the authorized repository", needs: "GitHub" },
  { key: "alerts_summary", schedule: "daily", label: "Notification summary of the day's warnings" },
  { key: "daily_report", schedule: "daily", label: "Daily SEO and security reports (PDF and Excel)" },
  { key: "keyword_rankings", schedule: "weekly", label: "Keyword ranking report (position movers)", needs: "Search Console" },
  { key: "competitor_monitoring", schedule: "weekly", label: "Competitor monitoring (public pages, provider metrics)" },
  { key: "content_performance", schedule: "weekly", label: "Content performance (pages gaining and losing clicks)", needs: "Search Console" },
  { key: "seo_audit", schedule: "weekly", label: "Technical SEO health (site audit)", needs: "verified" },
  { key: "pagespeed", schedule: "weekly", label: "PageSpeed and Core Web Vitals", needs: "verified" },
  { key: "backlink_check", schedule: "weekly", label: "Backlink monitoring" },
  { key: "keyword_opportunities", schedule: "weekly", label: "Keyword opportunities (positions 4-20)", needs: "Search Console" },
  { key: "recommendations", schedule: "weekly", label: "SEO improvement recommendations" },
  { key: "optimization_suggestions", schedule: "weekly", label: "Auto-optimization: metadata and heading drafts for weak pages (sent to Approvals; Mode B auto-approves the low-risk types you allow)", needs: "AI" },
  { key: "weekly_report", schedule: "weekly", label: "Weekly SEO and security reports" },
  { key: "full_audit", schedule: "monthly", label: "Full SEO audit", needs: "verified" },
  { key: "competitor_comparison", schedule: "monthly", label: "Competitor comparison" },
  { key: "traffic_analysis", schedule: "monthly", label: "Organic traffic analysis (month over month)", needs: "Google" },
  { key: "strategy_update", schedule: "monthly", label: "Content and keyword strategy update with next-month action plan", needs: "AI" },
  { key: "performance_report", schedule: "monthly", label: "Website performance report (PageSpeed)", needs: "verified" },
  { key: "security_audit", schedule: "monthly", label: "Security audit and summary", needs: "verified" },
  { key: "monthly_report", schedule: "monthly", label: "Monthly SEO and security reports" },
];
export const TASK_KEYS = AUTOMATION_TASKS.map((t) => t.key);

type ScheduleSettings = { daily_enabled: boolean; weekly_enabled: boolean; monthly_enabled: boolean; weekly_day?: number | null; monthly_day?: number | null };
export type ScheduleKinds = { daily: boolean; weekly: boolean; monthly: boolean };

export function dueSchedules(now: Date, s: ScheduleSettings): ScheduleKinds {
  return {
    daily: s.daily_enabled,
    weekly: s.weekly_enabled && now.getUTCDay() === (s.weekly_day ?? 1),
    monthly: s.monthly_enabled && now.getUTCDate() === (s.monthly_day ?? 1),
  };
}

export const taskEnabled = (s: { disabled_tasks?: string[] | null }, key: string) => !(s.disabled_tasks ?? []).includes(key);

type Db = NonNullable<ReturnType<typeof getServiceClient>>;
type Site = { id: string; org_id: string; name: string; url: string; verified_at: string | null };
type Result = string | { detail: string; data?: unknown; status?: "ok" | "warning" | "skipped" } | void;

async function record(db: Db, site: Site, schedule: string, task: string, status: string, detail: string, started: string, data?: unknown) {
  await db.from("seo_automation_runs").insert({ org_id: site.org_id, website_id: site.id, schedule, task, status, detail: detail.slice(0, 1000), data: data ?? null, started_at: started, finished_at: new Date().toISOString() });
}

async function step(db: Db, site: Site, schedule: string, task: string, fn: () => Promise<Result>) {
  const started = new Date().toISOString();
  try {
    const r = (await fn()) ?? "ok";
    const detail = typeof r === "string" ? r : r.detail;
    const status = typeof r === "string" ? (/down|drop|critical|failing|blocks/i.test(r) ? "warning" : r.startsWith("skipped") ? "skipped" : "ok") : r.status ?? "ok";
    await record(db, site, schedule, task, status, detail, started, typeof r === "string" ? undefined : r.data);
  } catch (err) {
    await record(db, site, schedule, task, "failed", err instanceof Error ? err.message : "failed", started);
  }
}

export async function saveReport(db: Db, site: { id: string; org_id: string }, kind: "seo" | "security", period: ReportPeriod, userId: string | null) {
  const data = kind === "seo" ? await buildSeoReport(db, site.id, period) : await buildSecurityReport(db, site.id, period);
  const { data: row, error } = await db.from("seo_reports").insert({ org_id: site.org_id, website_id: site.id, kind, period, period_start: data.period.start, period_end: data.period.end, data, generated_by: userId }).select("id").single();
  if (error) throw error;
  return row.id as string;
}

type GscSnap = { totals: Totals; by_page: Row[]; by_query: Row[]; fetched_at: string; start_date: string; end_date: string };
const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();

async function gscPair(db: Db, siteId: string, olderThanDays: number) {
  const cols = "totals, by_page, by_query, fetched_at, start_date, end_date";
  const [{ data: cur }, { data: prev }] = await Promise.all([
    db.from("seo_gsc_snapshots").select(cols).eq("website_id", siteId).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("seo_gsc_snapshots").select(cols).eq("website_id", siteId).lte("fetched_at", daysAgo(olderThanDays)).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return { cur: cur as GscSnap | null, prev: prev as GscSnap | null };
}

const PRIO: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/** Pages from the latest audit whose title, description or H1 is missing or outside the usual length. */
export function weakPages<T extends { url: string; title: string | null; meta_description: string | null; h1: string | null }>(pages: T[], skip: Set<string>, limit: number): T[] {
  const titles = new Map<string, number>();
  for (const p of pages) if (p.title) titles.set(p.title, (titles.get(p.title) ?? 0) + 1);
  const score = (p: T) => (!p.title ? 3 : 0) + (!p.meta_description ? 2 : 0) + (!p.h1 ? 1 : 0) + (p.title && (p.title.length > 65 || p.title.length < 15) ? 1 : 0) + (p.meta_description && (p.meta_description.length > 170 || p.meta_description.length < 50) ? 1 : 0) + (p.title && titles.get(p.title)! > 1 ? 2 : 0);
  return pages.filter((p) => !skip.has(p.url) && score(p) > 0).sort((a, b) => score(b) - score(a)).slice(0, limit);
}

/**
 * Mode A and B: drafts metadata and heading changes for the weakest pages and sends them to Approvals.
 * The database decides: in controlled mode, allowed low-risk types are approved automatically;
 * everything else waits for a person. Nothing is changed on the website here.
 */
async function optimizationSuggestions(db: Db, site: Site, limit: number) {
  const { data: audit } = await db.from("seo_audits").select("id").eq("website_id", site.id).eq("status", "completed").order("finished_at", { ascending: false }).limit(1).maybeSingle();
  if (!audit) return { pages: 0, created: 0, auto: 0 };
  const [{ data: pages }, { data: recent }] = await Promise.all([
    db.from("seo_pages").select("url, title, meta_description, h1, word_count, data").eq("audit_id", audit.id).eq("status_code", 200).limit(500),
    db.from("seo_approvals").select("target_url").eq("website_id", site.id).gte("created_at", daysAgo(30)).in("status", ["pending", "approved", "applied"]),
  ]);
  const indexable = (pages ?? []).filter((p) => !((p.data as { noindex?: boolean } | null)?.noindex));
  const picks = weakPages(indexable, new Set((recent ?? []).map((r) => r.target_url ?? "")), limit);
  if (!picks.length) return { pages: 0, created: 0, auto: 0 };
  const ctx = await websiteContext(db, site.id);
  let created = 0, auto = 0;
  for (const page of picks) {
    const suggestions = await suggestPageChanges(ctx, page);
    for (const sug of suggestions) {
      const { data: row, error } = await db.from("seo_approvals").insert({
        website_id: site.id, org_id: site.org_id, title: `${sug.change_type.replace("meta_", "").replace("_", " ")} for ${new URL(page.url).pathname}`, change_type: sug.change_type,
        agent: "On-Page SEO Specialist (weekly automation)", target_url: page.url, before_value: sug.before, after_value: sug.after, reason: sug.reason, evidence: "Latest SEO audit and Search Console data",
      }).select("auto_approved").single();
      if (error) throw error;
      created++;
      if (row?.auto_approved) auto++;
    }
  }
  if (created) await notify(site, "info", `${created} SEO change(s) proposed`, `${auto} were auto-approved under controlled automation; ${created - auto} wait for your approval. Nothing on the website changes until a person applies it.`, `/seo/w/${site.id}/approvals`);
  return { pages: picks.length, created, auto };
}

/** Daily technical check: homepage, robots.txt, sitemap and the most important pages of the last audit. */
async function technicalCheck(db: Db, site: Site) {
  const origin = new URL(site.url).origin;
  const home = await fetchUrl(site.url, { maxBytes: 1_000_000, timeoutMs: 20000 });
  const page = home.status === 200 ? extractPage(home.body, home.finalUrl) : null;
  const noindex = /noindex/i.test(page?.robotsMeta ?? "") || /noindex/i.test(home.headers.get("x-robots-tag") ?? "");
  const robotsRes = await fetchUrl(`${origin}/robots.txt`, { maxBytes: 200_000 });
  const robots = parseRobots(robotsRes.status === 200 ? robotsRes.body : "", "*", robotsRes.status === 200);
  const smUrl = robots.sitemaps[0] ?? `${origin}/sitemap.xml`;
  const sm = await fetchUrl(smUrl, { maxBytes: 5_000_000 });
  const { data: audit } = await db.from("seo_audits").select("id").eq("website_id", site.id).eq("status", "completed").order("finished_at", { ascending: false }).limit(1).maybeSingle();
  const { data: top } = audit ? await db.from("seo_pages").select("url, status_code, inlinks").eq("audit_id", audit.id).eq("status_code", 200).order("inlinks", { ascending: false, nullsFirst: false }).limit(8) : { data: [] };
  const pages: { url: string; status: number; was: number }[] = [];
  for (const p of (top ?? []).filter((x) => x.url !== site.url)) {
    const r = await fetchUrl(p.url, { method: "GET", maxBytes: 100_000, timeoutMs: 15000 });
    pages.push({ url: p.url, status: r.status, was: p.status_code ?? 200 });
    await new Promise((res) => setTimeout(res, 500));
  }
  const check = {
    home: { status: home.status, noindex, ms: home.ms ?? null },
    robots: { status: robotsRes.status, disallowAll: robots.found && robots.disallow.includes("/") && !robots.allow.length },
    sitemap: robotsRes.status === 200 || sm.status ? { status: sm.status, isXml: /<(urlset|sitemapindex)[\s>]/i.test(sm.body) } : null,
    pages,
  };
  const problems = technicalProblems(check);
  const critical = problems.filter((p) => p.severity === "critical");
  if (critical.length) await notify(site, "critical", "Critical technical SEO problem", critical.map((p) => p.message).join("\n"), `/seo/w/${site.id}/technical`);
  else if (problems.length) await notify(site, "warning", "Technical SEO warning", problems.map((p) => p.message).join("\n"), `/seo/w/${site.id}/technical`);
  return { detail: problems.length ? problems.map((p) => p.message).join(" ") : `no critical problems (${pages.length + 3} URLs checked)`, data: { check, problems }, status: problems.length ? "warning" as const : "ok" as const };
}

export async function runAutomationForSite(siteId: string, now: Date, budgetMs: number) {
  const db = getServiceClient();
  if (!db) throw new Error("not_configured");
  const { data: site } = await db.from("seo_websites").select("id, org_id, name, url, verified_at, status, seo_organizations!inner(status)").eq("id", siteId).single();
  const { data: s } = await db.from("seo_website_settings").select("*").eq("website_id", siteId).single();
  if (!site || !s || !s.monitoring_approved_at) return; // onboarding step 11: only approved monitoring runs
  const org = site.seo_organizations as unknown as { status: string } | { status: string }[] | null;
  if ((Array.isArray(org) ? org[0]?.status : org?.status) !== "active") return; // §16: a suspended organization is not monitored
  const due = dueSchedules(now, s);
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();
  const on = (k: string) => taskEnabled(s, k);
  const verified = Boolean(site.verified_at);
  const run = (schedule: Schedule, task: string, fn: () => Promise<Result>, minMs = 20_000) => {
    if (!on(task)) return Promise.resolve();
    if (left() < minMs) return record(db, site, schedule, task, "skipped", "skipped: time budget used; it runs on the next scheduled day.", new Date().toISOString());
    return step(db, site, schedule, task, fn);
  };
  const needVerified = (fn: () => Promise<Result>) => async (): Promise<Result> => (verified ? fn() : "skipped: website not verified yet");
  let gscSynced = false;
  let providersSynced = false;

  if (due.daily) {
    await run("daily", "availability", async () => {
      const r = await checkAvailability(site.id);
      return r.up ? `up (HTTP ${r.status}, ${r.ms} ms)` : `down (${r.status || r.error})`;
    });
    await run("daily", "technical_check", needVerified(() => technicalCheck(db, site)));
    await run("daily", "google_data", async () => {
      const before = await db.from("seo_gsc_snapshots").select("totals, by_page").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle();
      const r = await syncGoogle(site.id, { thresholdPct: s.traffic_drop_pct });
      if (!r.gsc && !r.ga4 && !r.gbp) return "skipped: Google not connected";
      gscSynced = r.gsc;
      const after = await db.from("seo_gsc_snapshots").select("totals, by_page, index_status").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle();
      const changes = r.gsc && after.data ? gscChanges(before.data as { totals: Totals; by_page: Row[] } | null, after.data as { totals: Totals; by_page: Row[] }) : null;
      if (changes?.significant) await notify(site, "warning", "Search Console changes", changes.messages.join("\n"), `/seo/w/${site.id}/search-console`);
      const notIndexed = ((after.data?.index_status ?? []) as { verdict: string | null }[]).filter((x) => x.verdict && x.verdict !== "PASS").length;
      const parts = [`synced (${[r.gsc && "Search Console", r.ga4 && "Analytics", r.gbp && "Business Profile"].filter(Boolean).join(", ")})`, ...r.alerts, ...(changes?.messages ?? []), notIndexed ? `${notIndexed} inspected page(s) not indexed` : ""].filter(Boolean);
      return { detail: parts.join(" "), data: { alerts: r.alerts, changes, not_indexed: notIndexed }, status: r.alerts.length || changes?.significant ? "warning" : "ok" };
    });
    await run("daily", "security_quick_check", needVerified(async () => {
      const r = await runSecurityAudit(site.id, "daily", true);
      return `score ${r.score}, ${r.newAlerts} new alert(s)${r.newAlerts ? " (critical ones are emailed)" : ""}`;
    }));
    await run("daily", "repo_security", async () => {
      const r = await syncRepoSecurity(site.id);
      if (!r) return "skipped: no GitHub repository connected";
      return { detail: `${r.secrets ? `${r.secrets.open} open secret alert(s)` : "secret scanning not available"}; ${r.dependencies ? `${r.dependencies.open} open Dependabot alert(s)` : "Dependabot not available"}`, status: r.secrets?.open || r.dependencies?.bySeverity.critical ? "warning" : "ok" };
    });
  }

  if (due.weekly) {
    await run("weekly", "keyword_rankings", async () => {
      if (!gscSynced && !due.daily) await syncGoogle(site.id).catch(() => null);
      const { cur, prev } = await gscPair(db, site.id, 6);
      if (!cur) return "skipped: Search Console not connected";
      if (!prev) return "skipped: needs a Search Console snapshot from last week (first run)";
      const m = movers(prev.by_query, cur.by_query, "query");
      return { detail: `${m.compared} keywords compared: ${m.up.length} improved, ${m.down.length} declined, ${m.new.length} new with impressions`, data: m };
    });
    await run("weekly", "competitor_monitoring", async () => {
      const { data: comps } = await db.from("seo_competitors").select("id, name, url, analysis").eq("website_id", site.id).limit(10);
      if (!comps?.length) return "skipped: no competitors added";
      const seen: unknown[] = [];
      for (const c of comps) {
        if (left() < 40_000) break;
        const o = await observeSite(c.url).catch(() => null);
        if (!o || o.blocked) { seen.push({ name: c.name, blocked: Boolean(o?.blocked) }); continue; }
        const prevObs = (c.analysis as { observed?: { word_count?: number; sitemap_entries?: number | null } } | null)?.observed;
        seen.push({ name: c.name, url: c.url, word_count: (o.observed as { word_count?: number }).word_count, sitemap_entries: (o.observed as { sitemap_entries?: number | null }).sitemap_entries, before: prevObs ? { word_count: prevObs.word_count, sitemap_entries: prevObs.sitemap_entries } : null });
        await db.from("seo_competitors").update({ analysis: { ...((c.analysis as object | null) ?? { comparison: "", opportunities: [] }), observed: { ...o.observed, sitemap_paths: o.sitemapPaths }, fetched_at: new Date().toISOString() } }).eq("id", c.id);
      }
      const p = await syncProviders(site.id).catch(() => ({ done: [] as string[], errors: [] as string[] }));
      providersSynced = true;
      return { detail: `${seen.length} competitor homepage(s) observed${p.done.length ? `; provider metrics refreshed (${p.done.join(", ")})` : ""}${p.errors.length ? `; ${p.errors.join("; ")}` : ""}`, data: { competitors: seen, providers: p } };
    });
    await run("weekly", "content_performance", async () => {
      const { cur, prev } = await gscPair(db, site.id, 6);
      if (!cur) return "skipped: Search Console not connected";
      if (!prev) return "skipped: needs a Search Console snapshot from last week (first run)";
      const m = movers(prev.by_page, cur.by_page, "page", { minImpressions: 50 });
      return { detail: `${m.compared} pages compared: ${m.up.length} gaining clicks, ${m.down.length} losing clicks`, data: m, status: m.down.length >= 5 ? "warning" : "ok" };
    });
    await run("weekly", "seo_audit", needVerified(async () => {
      const r = await runSeoAudit(site.id, "weekly", null, Math.min(150_000, left() - 30_000));
      return `score ${r.score}, ${r.pages} pages, ${r.issues} issue types`;
    }), 60_000);
    await run("weekly", "pagespeed", needVerified(async () => { await runPerformance(site.id); return "mobile and desktop measured"; }), 100_000);
    await run("weekly", "backlink_check", async () => { const r = await checkBacklinks(site.id, Math.min(60_000, left() - 30_000), 40); return `${r.checked} linking pages checked, ${r.lost} newly lost`; }, 90_000);
    await run("weekly", "keyword_opportunities", async () => {
      const { cur } = await gscPair(db, site.id, 0);
      if (!cur) return "skipped: Search Console not connected";
      const q = strikingDistance(cur.by_query, 20, 15);
      if (q.length) await notify(site, "info", `${q.length} keyword opportunities this week`, q.slice(0, 8).map((k) => `${k.keyword}: position ${k.position}, ${k.impressions} impressions`).join("\n"), `/seo/w/${site.id}/keywords`);
      return { detail: `${q.length} keywords in positions 4-20 with real impressions`, data: q };
    });
    await run("weekly", "recommendations", async () => {
      const { data: audit } = await db.from("seo_audits").select("id").eq("website_id", site.id).eq("status", "completed").order("finished_at", { ascending: false }).limit(1).maybeSingle();
      if (!audit) return "skipped: no completed audit yet";
      const { data: issues } = await db.from("seo_issues").select("title, priority, affected_count, recommendation").eq("audit_id", audit.id).eq("status", "open").limit(200);
      const top = (issues ?? []).sort((a, b) => (PRIO[a.priority] ?? 9) - (PRIO[b.priority] ?? 9) || b.affected_count - a.affected_count).slice(0, 5);
      if (top.length) await notify(site, "info", "This week's top SEO recommendations", top.map((i, n) => `${n + 1}. ${i.title} (${i.priority}, ${i.affected_count} URL(s)): ${i.recommendation ?? ""}`).join("\n"), `/seo/w/${site.id}/audit`);
      return { detail: top.length ? `${top.length} priority recommendations sent` : "no open issues", data: top };
    });
    await run("weekly", "optimization_suggestions", async () => {
      if (!isAiConfigured()) return "skipped: AI provider not configured";
      const r = await optimizationSuggestions(db, site, 3);
      return { detail: r.pages ? `${r.created} change(s) proposed for ${r.pages} page(s): ${r.auto} auto-approved (controlled mode), ${r.created - r.auto} waiting for approval` : "no pages need metadata changes", data: r };
    }, 90_000);
    await run("weekly", "weekly_report", async () => {
      await saveReport(db, site, "seo", "weekly", null);
      if (verified) await saveReport(db, site, "security", "weekly", null);
      return `weekly SEO${verified ? " and security" : ""} report generated`;
    });
  }

  if (due.monthly) {
    await run("monthly", "full_audit", needVerified(async () => {
      const r = await runSeoAudit(site.id, "monthly", null, Math.min(200_000, left() - 30_000));
      return `score ${r.score}, ${r.pages} pages, ${r.issues} issue types`;
    }), 90_000);
    await run("monthly", "competitor_comparison", async () => {
      // Provider API units cost money: refresh once a day at most.
      const p = providersSynced ? { done: ["refreshed earlier today"], errors: [] as string[] } : await syncProviders(site.id).catch(() => ({ done: [] as string[], errors: [] as string[] }));
      const { data: comps } = await db.from("seo_competitors").select("name, url, metrics, metrics_source, analysis").eq("website_id", site.id).limit(10);
      if (!comps?.length) return "skipped: no competitors added";
      const table = comps.map((c) => ({ name: c.name, url: c.url, metrics: c.metrics, source: c.metrics_source, observed: (c.analysis as { observed?: unknown } | null)?.observed ?? null }));
      return { detail: `${comps.length} competitors compared${p.done.length ? ` with ${p.done.join(", ")} metrics` : " (no provider connected: metrics are only those recorded by the team)"}`, data: table };
    });
    await run("monthly", "traffic_analysis", async () => {
      const { cur, prev } = await gscPair(db, site.id, 27);
      const [{ data: gaCur }, { data: gaPrev }] = await Promise.all([
        db.from("seo_ga_snapshots").select("totals, start_date, end_date").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
        db.from("seo_ga_snapshots").select("totals, start_date, end_date").eq("website_id", site.id).lte("fetched_at", daysAgo(27)).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!cur && !gaCur) return "skipped: Google not connected";
      const change = (a?: number, b?: number) => (a !== undefined && b ? Math.round(((a - b) / b) * 1000) / 10 : null);
      const gt = (x: unknown, k: string) => Number((x as Record<string, unknown> | undefined)?.[k] ?? 0);
      const data = {
        search_console: cur ? { now: cur.totals, before: prev?.totals ?? null, clicks_change_pct: change(cur.totals.clicks, prev?.totals.clicks), period: `${cur.start_date} to ${cur.end_date}` } : null,
        analytics: gaCur ? { now: gaCur.totals, before: gaPrev?.totals ?? null, sessions_change_pct: change(gt(gaCur.totals, "sessions"), gaPrev ? gt(gaPrev.totals, "sessions") : undefined), period: `${gaCur.start_date} to ${gaCur.end_date}` } : null,
      };
      const parts = [data.search_console && `Search clicks ${data.search_console.clicks_change_pct === null ? "(no previous month yet)" : `${data.search_console.clicks_change_pct}% vs previous 28 days`}`, data.analytics && `organic sessions ${data.analytics.sessions_change_pct === null ? "(no previous month yet)" : `${data.analytics.sessions_change_pct}% vs previous 28 days`}`].filter(Boolean);
      return { detail: parts.join("; "), data };
    });
    await run("monthly", "strategy_update", async () => {
      if (!isAiConfigured()) return "skipped: AI provider not configured";
      const ctx = await websiteContext(db, site.id);
      const plan = await generateStrategy(ctx);
      await db.from("seo_strategies").insert({ org_id: site.org_id, website_id: site.id, plan, model: SEO_MODEL, created_by: null });
      await notify(site, "info", "Monthly SEO strategy updated", "The content strategy, keyword strategy and next-month action plan were refreshed. Every proposed change still needs approval.", `/seo/w/${site.id}/overview`);
      return "content and keyword strategy and next-month action plan updated";
    }, 90_000);
    await run("monthly", "performance_report", needVerified(async () => { await runPerformance(site.id); return "mobile and desktop measured for the monthly report"; }), 100_000);
    await run("monthly", "security_audit", needVerified(async () => { const r = await runSecurityAudit(site.id, "monthly"); return `score ${r.score}, ${r.findings} finding(s)`; }), 40_000);
    await run("monthly", "monthly_report", async () => {
      await saveReport(db, site, "seo", "monthly", null);
      if (verified) await saveReport(db, site, "security", "monthly", null);
      return `monthly SEO${verified ? " and security" : ""} report generated`;
    });
  }

  if (due.daily) {
    await run("daily", "daily_report", async () => {
      await saveReport(db, site, "seo", "daily", null);
      if (verified) await saveReport(db, site, "security", "daily", null);
      return `daily SEO${verified ? " and security" : ""} report generated`;
    }, 15_000);
    await run("daily", "alerts_summary", async () => {
      const { data: rows } = await db.from("seo_automation_runs").select("task, status, detail").eq("website_id", site.id).gte("started_at", `${now.toISOString().slice(0, 10)}T00:00:00Z`).in("status", ["warning", "failed"]).neq("schedule", "manual");
      if (!rows?.length) return "nothing to report";
      await notify(site, "info", `Automation summary: ${rows.length} item(s) need attention`, rows.slice(0, 10).map((r) => `${r.task.replace(/_/g, " ")} (${r.status}): ${r.detail ?? ""}`).join("\n"), `/seo/w/${site.id}/automation`);
      return `${rows.length} warning(s) or failure(s) summarized`;
    }, 5_000);
  }
}

/** Picks websites not yet processed today, stalest first, until the budget is used. */
export async function runAutomation(now = new Date(), budgetMs = 270_000) {
  const db = getServiceClient();
  if (!db) throw new Error("not_configured");
  const start = Date.now();
  const today = now.toISOString().slice(0, 10);
  await recoverInterruptedJobs(now).catch(() => null);
  const { data: sites } = await db.from("seo_websites").select("id, seo_website_settings!inner(monitoring_approved_at), seo_organizations!inner(status)").eq("status", "active").eq("seo_organizations.status", "active").not("seo_website_settings.monitoring_approved_at", "is", null);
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
