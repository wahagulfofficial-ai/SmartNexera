import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { change, gaWindow, gscWindow, nextPlanMonth, PERIOD_DAYS, type GaDay, type GscDay } from "./report-period";
import { movers, type Row as GscRow } from "./monitoring";
import { remediationPlan } from "./security";
import type { Priority } from "./types";

export type ReportPeriod = "daily" | "weekly" | "monthly" | "custom";

export function periodRange(period: ReportPeriod, now = new Date()): { start: string; end: string } {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = period === "daily" ? 1 : period === "weekly" ? 7 : 30;
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

type Section = { heading: string; rows?: (string | number | null)[][]; columns?: string[]; text?: string[] };
export type ReportData = {
  title: string;
  website: { name: string; url: string; business: string | null; country: string | null; languages: string };
  period: { kind: ReportPeriod; start: string; end: string };
  generated_at: string;
  data_sources: { name: string; status: string }[];
  limitations: string[];
  headline: { label: string; value: string }[];
  sections: Section[];
};

const n = (v: unknown) => (typeof v === "number" ? v : v === null || v === undefined ? null : Number(v));
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

/** SEO report data, snapshotted into seo_reports.data so the file can be re-downloaded unchanged. */
export async function buildSeoReport(db: SupabaseClient, websiteId: string, period: ReportPeriod): Promise<ReportData> {
  const { start, end } = periodRange(period);
  const days = PERIOD_DAYS[period];
  const monthAgo = new Date(Date.now() - 25 * 86_400_000).toISOString();
  const [{ data: w }, { data: audits }, { data: ints }, { data: gsc }, { data: ga }, { data: kws }, { data: ranks }, { data: comps }, { data: links }, { data: strat }, { data: perf }, { data: oldGsc }, { data: oldGa }, { data: content }, { data: provider }, { data: opps }] = await Promise.all([
    db.from("seo_websites").select("*").eq("id", websiteId).single(),
    db.from("seo_audits").select("id, score, score_breakdown, pages_crawled, finished_at, summary").eq("website_id", websiteId).eq("status", "completed").order("started_at", { ascending: false }).limit(2),
    db.from("seo_integrations").select("provider, status, last_sync_at").eq("website_id", websiteId),
    db.from("seo_gsc_snapshots").select("*").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("seo_ga_snapshots").select("*").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("seo_keywords").select("keyword, position, clicks, impressions, search_volume, metrics_source, priority, target_url, source").eq("website_id", websiteId).order("impressions", { ascending: false, nullsFirst: false }).limit(30),
    db.from("seo_keyword_rankings").select("keyword, date, position").eq("website_id", websiteId).gte("date", start).lte("date", end).order("date"),
    db.from("seo_competitors").select("name, url, analysis, analyzed_at").eq("website_id", websiteId),
    db.from("seo_backlinks").select("status, suspicious").eq("website_id", websiteId),
    db.from("seo_strategies").select("plan, created_at").eq("website_id", websiteId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("seo_performance_snapshots").select("strategy, scores, field_metrics, fetched_at").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(2),
    db.from("seo_gsc_snapshots").select("totals, by_page, start_date, end_date").eq("website_id", websiteId).lte("fetched_at", monthAgo).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("seo_ga_snapshots").select("totals, start_date, end_date").eq("website_id", websiteId).lte("fetched_at", monthAgo).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("seo_content").select("title, content_type, target_keyword, status, language, updated_at").eq("website_id", websiteId).order("updated_at", { ascending: false }).limit(200),
    db.from("seo_provider_snapshots").select("provider, kind, target, data, fetched_at").eq("website_id", websiteId).eq("kind", "domain_metrics").order("fetched_at", { ascending: false }).limit(20),
    db.from("seo_link_opportunities").select("status").eq("website_id", websiteId).limit(2000),
  ]);
  if (!w) throw new Error("website_not_found");
  const audit = audits?.[0];
  const prev = audits?.[1];
  const { data: issues } = audit
    ? await db.from("seo_issues").select("title, priority, affected_count, recommendation, agent").eq("audit_id", audit.id).eq("status", "open").order("priority").limit(25)
    : { data: [] };

  const status = (p: string) => ints?.find((i) => i.provider === p)?.status ?? "not_connected";
  const limitations: string[] = [];
  if (!gsc) limitations.push("Google Search Console is not connected: clicks, impressions, CTR, positions and ranking changes are not available.");
  if (!ga) limitations.push("Google Analytics 4 is not connected: organic traffic, engagement and conversions are not available.");
  if (!audit) limitations.push("No completed SEO audit yet.");
  limitations.push("Keyword search volume and difficulty are shown only where a keyword data provider supplied them.");
  const providerStatus = (p: string) => (status(p) === "connected" ? "connected" : "not connected");
  const backlinkProviders = ["ahrefs", "semrush", "moz"].filter((p) => status(p) === "connected");
  limitations.push(backlinkProviders.length ? `Domain authority and backlink totals come from ${backlinkProviders.join(", ")} and are third-party estimates.` : "No backlink provider is connected: backlink figures include only links entered, imported or verified by the team.");
  const gW = gscWindow(gsc?.by_date as GscDay[] | undefined, days);
  const aW = gaWindow(ga?.by_date as GaDay[] | undefined, days);
  if (gW) limitations.push(`Search Console figures cover ${gW.from} to ${gW.to}, the latest ${days === 1 ? "day" : `${days} days`} of final data (Google data lags 2-3 days).`);
  if (aW) limitations.push(`Organic traffic covers ${aW.from} to ${aW.to}.`);
  limitations.push("The SEO health score is SmartNexera's own checklist score, not a Google ranking score.");

  // Ranking change: first vs last recorded position in the period per keyword.
  const byKw = new Map<string, { first: number; last: number }>();
  for (const r of ranks ?? []) {
    const p = n(r.position);
    if (p === null) continue;
    const cur = byKw.get(r.keyword);
    byKw.set(r.keyword, { first: cur?.first ?? p, last: p });
  }
  const changes = [...byKw.entries()].map(([k, v]) => [k, v.first, v.last, Math.round((v.first - v.last) * 10) / 10] as (string | number)[]).sort((a, b) => Math.abs(Number(b[3])) - Math.abs(Number(a[3]))).slice(0, 20);

  // Period totals from the daily rows; monthly falls back to a snapshot about a month older for the comparison.
  const totals = (gW?.current ?? gsc?.totals ?? {}) as Record<string, number | null>;
  const prevTotals = (gW?.previous ?? (days >= 28 && oldGsc ? oldGsc.totals : null)) as Record<string, number | null> | null;
  const gaT = (aW?.current ?? ga?.totals ?? {}) as Record<string, number>;
  const gaPrev = (aW?.previous ?? (days >= 28 && oldGa ? oldGa.totals : null)) as Record<string, number> | null;
  const cmp = (label: string, cur: number | null, prev: number | null | undefined, fmt: (v: number | null) => string | number | null = (v) => v) =>
    [label, fmt(cur), prev === null || prev === undefined ? "—" : fmt(prev), (() => { const c = change(cur, prev ?? null); return c === null ? "—" : `${c > 0 ? "+" : ""}${c}%`; })()];
  const plan = strat?.plan as { months?: { month: number; theme: string; tasks: { title: string; priority: string; why?: string }[] }[] } | undefined;
  const nextMonth = strat ? nextPlanMonth(strat.created_at) : null;
  const planMonth = plan?.months?.find((m) => m.month === nextMonth);
  const linkList = links ?? [];
  const pageMovers = gsc && oldGsc ? movers((oldGsc.by_page ?? []) as GscRow[], (gsc.by_page ?? []) as GscRow[], "page", { minImpressions: 30, limit: 10 }) : null;
  const contentByStatus = (content ?? []).reduce<Record<string, number>>((m, c) => ((m[c.status] = (m[c.status] ?? 0) + 1), m), {});
  const seenProv = new Set<string>();
  const metrics = (provider ?? []).filter((p) => { const k = `${p.provider}:${p.target}`; if (seenProv.has(k)) return false; seenProv.add(k); return true; });
  const mVal = (d: unknown, ...keys: string[]) => { const o = (d ?? {}) as Record<string, unknown>; for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k] as number | string; return null; };

  const sections: Section[] = [
    { heading: "Website", rows: [["Name", w.name], ["URL", w.url], ["Business", w.business_name], ["Industry", w.industry], ["Country / locations", [w.country, ...(w.target_locations ?? [])].filter(Boolean).join(", ")], ["Languages", [w.primary_language, ...(w.secondary_languages ?? [])].join(", ")], ["Technology", [w.technology, ...(w.detected_technology ?? [])].filter(Boolean).join(", ")]], columns: ["Field", "Value"] },
    { heading: "SEO health", rows: audit ? [["Score", `${audit.score}/100`], ["Previous audit", prev ? `${prev.score}/100` : "—"], ["Pages crawled", audit.pages_crawled], ["Audit date", audit.finished_at?.slice(0, 10) ?? "—"], ...Object.entries(audit.score_breakdown ?? {}).map(([k, v]) => [`Category: ${k}`, `${v}/100`])] : [["Score", "No audit yet"]], columns: ["Metric", "Value"] },
    { heading: "Search impressions, clicks and CTR (Search Console)", columns: ["Metric", "This period", "Previous period", "Change"], rows: gsc ? [
      cmp("Clicks", n(totals.clicks), n(prevTotals?.clicks)),
      cmp("Impressions", n(totals.impressions), n(prevTotals?.impressions)),
      cmp("Click-through rate", n(totals.ctr), n(prevTotals?.ctr), pct),
      ["Average position (lower is better)", n(totals.position), prevTotals ? n(prevTotals.position) : "—", prevTotals && n(totals.position) !== null && n(prevTotals.position) !== null ? `${Math.round((n(prevTotals.position)! - n(totals.position)!) * 10) / 10} places better` : "—"],
    ] : [["Status", "NOT CONNECTED", null, null]] },
    { heading: "Organic traffic (Google Analytics 4)", columns: ["Metric", "This period", "Previous period", "Change"], rows: ga ? [
      cmp("Organic sessions", n(gaT.sessions), n(gaPrev?.sessions)),
      cmp("Users", n(gaT.totalUsers), n(gaPrev?.totalUsers)),
      cmp("Engaged sessions", n(gaT.engagedSessions), n(gaPrev?.engagedSessions)),
      cmp("Engagement rate", n(gaT.engagementRate), n(gaPrev?.engagementRate), pct),
      cmp("Key events (conversions)", n(gaT.keyEvents), n(gaPrev?.keyEvents)),
      cmp("Revenue", n(gaT.totalRevenue), n(gaPrev?.totalRevenue)),
    ] : [["Status", "NOT CONNECTED", null, null]] },
    { heading: "Keyword performance", columns: ["Keyword", "Avg. position", "Clicks", "Impressions", "Volume (source)", "Target URL"], rows: (kws ?? []).map((k) => [k.keyword, n(k.position), n(k.clicks), n(k.impressions), k.search_volume !== null ? `${k.search_volume} (${k.metrics_source ?? "?"})` : "not available", k.target_url]) },
    { heading: "Ranking changes in the period", columns: ["Keyword", "Start position", "End position", "Change (+ = better)"], rows: changes.length ? changes : [["No ranking history in this period", null, null, null]] },
    { heading: "Content performance: top pages in Google search (last 28 days)", columns: ["Page", "Clicks", "Impressions", "CTR", "Position"], rows: gsc ? ((gsc.by_page ?? []) as GscRow[]).slice(0, 15).map((p) => [p.keys[0], p.clicks, p.impressions, pct(p.ctr), Math.round(p.position * 10) / 10]) : [["Search Console NOT CONNECTED", null, null, null, null]] },
    { heading: "Content performance: pages gaining and losing clicks (vs about a month earlier)", columns: ["Page", "Clicks before", "Clicks now", "Change"], rows: pageMovers && (pageMovers.up.length || pageMovers.down.length) ? [...pageMovers.up, ...pageMovers.down].map((m) => [m.key, m.before, m.now, m.now - m.before]) : [["Needs two Search Console snapshots about a month apart", null, null, null]] },
    { heading: "Content performance: organic landing pages (Google Analytics 4)", columns: ["Landing page", "Sessions", "Engagement rate", "Key events"], rows: ga ? ((ga.by_landing_page ?? []) as GaDay[]).slice(0, 15).map((r) => [String(r.landingPage ?? ""), n(r.sessions), pct(n(r.engagementRate)), n(r.keyEvents)]) : [["GA4 NOT CONNECTED", null, null, null]] },
    { heading: "Content pipeline (Content Manager)", columns: ["Status", "Items"], rows: Object.keys(contentByStatus).length ? Object.entries(contentByStatus).map(([k, v]) => [k, v]) : [["No content items yet", null]] },
    { heading: "Technical and on-page issues (open)", columns: ["Priority", "Issue", "Pages", "Recommendation"], rows: (issues ?? []).map((i) => [i.priority, i.title, i.affected_count, i.recommendation]) },
    { heading: "Performance (PageSpeed Insights)", columns: ["Strategy", "Performance", "SEO", "Accessibility", "Best practices", "Fetched"], rows: (perf ?? []).map((p) => { const s = p.scores as Record<string, number | null>; return [p.strategy, s.performance, s.seo, s.accessibility, s["best-practices"], p.fetched_at.slice(0, 10)]; }) },
    { heading: "Competitor insights", columns: ["Competitor", "Summary"], rows: (comps ?? []).map((c) => [`${c.name} (${c.url})`, (c.analysis as { comparison?: string } | null)?.comparison?.slice(0, 600) ?? "Not analyzed yet"]) },
    { heading: "Backlink insights: tracked links", rows: [["Tracked links", linkList.length], ["Active", linkList.filter((l) => l.status === "active").length], ["Lost", linkList.filter((l) => l.status === "lost").length], ["Flagged suspicious (review, consider disavow)", linkList.filter((l) => l.suspicious).length], ["Link opportunities: new / outreach requested / won", `${(opps ?? []).filter((o) => o.status === "new").length} / ${(opps ?? []).filter((o) => o.status === "outreach_requested").length} / ${(opps ?? []).filter((o) => o.status === "won").length}`]], columns: ["Metric", "Value"] },
    { heading: "Backlink insights: domain metrics (third-party estimates)", columns: ["Domain", "Provider", "Authority", "Referring domains", "Backlinks", "Fetched"], rows: metrics.length ? metrics.map((m) => [m.target, m.provider, mVal(m.data, "authority", "domain_rating", "domain_authority"), mVal(m.data, "referring_domains", "refdomains"), mVal(m.data, "backlinks"), m.fetched_at.slice(0, 10)]) : [["No backlink provider connected", null, null, null, null, null]] },
    { heading: "Recommendations", text: (issues ?? []).filter((i) => i.priority === "critical" || i.priority === "high").slice(0, 10).map((i) => `[${i.priority.toUpperCase()}] ${i.title}: ${i.recommendation}`).concat((issues ?? []).some((i) => i.priority === "critical" || i.priority === "high") ? [] : ["No critical or high-priority issues are open."]) },
    { heading: "Next-month strategy", text: planMonth
      ? [`From the 90-day plan of ${strat!.created_at.slice(0, 10)}, month ${planMonth.month}: ${planMonth.theme}`, ...planMonth.tasks.slice(0, 8).map((t) => `• [${t.priority}] ${t.title}${t.why ? `: ${t.why}` : ""}`), "Every change still goes through Approvals. No ranking is guaranteed."]
      : [strat ? "The 90-day plan has run its course: regenerate the strategy (Overview tab) for next month's plan. It is also refreshed automatically each month." : "Generate a 90-day strategy in the Overview tab to include the next-month plan here."] },
  ];

  return {
    title: "SEO Report",
    website: { name: w.name, url: w.url, business: w.business_name, country: w.country, languages: [w.primary_language, ...(w.secondary_languages ?? [])].join(", ") },
    period: { kind: period, start, end },
    generated_at: new Date().toISOString(),
    data_sources: [
      { name: "SmartNexera crawler (SEO audit)", status: audit ? `audit ${audit.finished_at?.slice(0, 10)}` : "no audit" },
      { name: "Google Search Console", status: status("gsc") },
      { name: "Google Analytics 4", status: status("ga4") },
      { name: "Google PageSpeed Insights", status: status("psi") },
      { name: "Ahrefs", status: providerStatus("ahrefs") },
      { name: "SEMrush", status: providerStatus("semrush") },
      { name: "Moz", status: providerStatus("moz") },
      { name: "Bing Webmaster Tools", status: providerStatus("bing") },
    ],
    limitations,
    headline: [
      { label: "SEO health", value: audit ? `${audit.score}/100` : "—" },
      { label: "Clicks", value: gsc ? String(n(totals.clicks) ?? "—") : "N/C" },
      { label: "CTR", value: gsc ? pct(n(totals.ctr)) : "N/C" },
      { label: "Impressions", value: gsc ? String(n(totals.impressions) ?? "—") : "N/C" },
      { label: "Organic sessions", value: ga ? String(n(gaT.sessions) ?? "—") : "N/C" },
    ],
    sections,
  };
}

export async function buildSecurityReport(db: SupabaseClient, websiteId: string, period: ReportPeriod): Promise<ReportData> {
  const { start, end } = periodRange(period);
  const [{ data: w }, { data: audits }, { data: alerts }, { data: runs }, { data: ints }] = await Promise.all([
    db.from("seo_websites").select("*").eq("id", websiteId).single(),
    db.from("seo_security_audits").select("score, status, trigger, summary, finished_at").eq("website_id", websiteId).order("started_at", { ascending: false }).limit(60),
    db.from("seo_security_alerts").select("title, severity, component, evidence, remediation, status, created_at, resolved_at").eq("website_id", websiteId).order("created_at", { ascending: false }).limit(300),
    db.from("seo_automation_runs").select("task, status, detail, started_at").eq("website_id", websiteId).in("task", ["availability", "security_quick_check", "repo_security", "security_audit"]).gte("started_at", `${start}T00:00:00Z`).order("started_at", { ascending: false }).limit(200),
    db.from("seo_integrations").select("provider, status").eq("website_id", websiteId).eq("provider", "github"),
  ]);
  if (!w) throw new Error("website_not_found");
  const latest = audits?.find((a) => a.status === "completed");
  const relevant = (alerts ?? []).filter((a) => a.status === "open" || (a.resolved_at && a.resolved_at.slice(0, 10) >= start));
  const checklist = await db.from("seo_website_settings").select("security_checklist").eq("website_id", websiteId).single();
  const cl = (checklist.data?.security_checklist ?? {}) as Record<string, string>;
  const sum = (latest?.summary ?? {}) as { tls?: { validTo?: string; daysLeft?: number; issuer?: string }; components?: { name: string; version: string; ecosystem: string; source: string }[]; counts?: Record<string, number> };
  const tls = sum.tls;
  const open = relevant.filter((a) => a.status === "open");
  const resolvedInPeriod = relevant.filter((a) => a.status !== "open");
  const repoConnected = ints?.some((i) => i.status === "connected");
  const affected = [...new Set(open.map((a) => a.component).filter(Boolean))];
  return {
    title: "Security Report",
    website: { name: w.name, url: w.url, business: w.business_name, country: w.country, languages: w.primary_language },
    period: { kind: period, start, end },
    generated_at: new Date().toISOString(),
    data_sources: [{ name: "SmartNexera passive security audit (TLS, headers, public files, public code)", status: latest ? `audit ${latest.finished_at?.slice(0, 10)}` : "no audit" }, { name: "Owner security checklist", status: Object.keys(cl).length ? "partially completed" : "not completed" }, { name: "GitHub secret scanning and Dependabot", status: repoConnected ? "connected" : "not connected" }, { name: "Daily availability and quick security checks", status: runs?.length ? `${runs.length} check(s) in the period` : "none in the period" }],
    limitations: [
      "The audit is passive and external: it reads only what a browser can see. It is not a penetration test.",
      "Passwords, MFA, permissions, backups, server configuration and dependencies are covered by the owner checklist, not by scanning.",
      repoConnected ? "Exposed secrets and vulnerable dependencies come from GitHub's own alerts for the authorized repository." : "No code repository is connected: exposed secrets in code and dependency alerts are not covered (Settings > GitHub).",
      "Login activity and server file integrity need server access and are not monitored.",
    ],
    headline: [
      { label: "Security score", value: latest ? `${latest.score}/100` : "—" },
      { label: "Open alerts", value: String(open.length) },
      { label: "Resolved in period", value: String(resolvedInPeriod.length) },
      { label: "Critical open", value: String(relevant.filter((a) => a.status === "open" && a.severity === "critical").length) },
      { label: "TLS expires", value: tls?.validTo ? tls.validTo.slice(0, 10) : "—" },
    ],
    sections: [
      { heading: "Security audit results", columns: ["Metric", "Value"], rows: [["Latest score", latest ? `${latest.score}/100 (100 − 25 per critical, 12 per high, 6 per medium, 2 per low finding)` : "No audit yet"], ["Audit date", latest?.finished_at?.slice(0, 10) ?? "—"], ["Findings by severity", sum.counts ? ["critical", "high", "medium", "low"].map((k) => `${k} ${sum.counts![k] ?? 0}`).join(" · ") : "—"], ["TLS certificate", tls ? `${tls.issuer ?? ""} · expires ${tls.validTo?.slice(0, 10)} (${tls.daysLeft} days)` : "—"]] },
      { heading: "Vulnerabilities and misconfigurations", columns: ["Severity", "Finding", "Affected component", "Evidence", "Recommended solution", "Remediation status"], rows: relevant.length ? relevant.map((a) => [a.severity, a.title, a.component, a.evidence, a.remediation, a.status === "open" ? `open since ${a.created_at.slice(0, 10)}` : `${a.status}${a.resolved_at ? ` ${a.resolved_at.slice(0, 10)}` : ""}`]) : [["—", "No open findings and none resolved in this period", null, null, null, null]] },
      { heading: "Remediation status", columns: ["Status", "Count"], rows: [["Open: critical", open.filter((a) => a.severity === "critical").length], ["Open: high", open.filter((a) => a.severity === "high").length], ["Open: medium", open.filter((a) => a.severity === "medium").length], ["Open: low", open.filter((a) => a.severity === "low").length], ["Resolved or dismissed in the period", resolvedInPeriod.length]] },
      { heading: "Affected components", columns: ["Component", "Open findings"], rows: affected.length ? affected.map((c) => [c, open.filter((a) => a.component === c).length]) : [["None", null]] },
      { heading: "Detected software (public versions)", columns: ["Software", "Version", "Type", "Seen in"], rows: sum.components?.length ? sum.components.map((c) => [c.name, c.version, c.ecosystem, c.source]) : [["No versioned software detected from public pages", null, null, null]] },
      { heading: "Safe remediation plan (nothing is changed automatically)", text: open.length ? remediationPlan(open.map((a) => ({ title: a.title, severity: a.severity as Priority, component: a.component ?? "website", remediation: a.remediation ?? "" }))) : ["No open findings."] },
      { heading: "Owner checklist", columns: ["Control", "Status"], rows: Object.entries(cl).map(([k, v]) => [k, v]) },
      { heading: "Security monitoring history: audits", columns: ["Date", "Type", "Status", "Score"], rows: (audits ?? []).filter((a) => (a.finished_at ?? "") >= start).map((a) => [a.finished_at?.slice(0, 16).replace("T", " ") ?? "—", a.trigger, a.status, a.score]) },
      { heading: "Security monitoring history: scheduled checks", columns: ["Date", "Check", "Result", "Detail"], rows: (runs ?? []).length ? (runs ?? []).map((r) => [r.started_at.slice(0, 16).replace("T", " "), r.task.replace(/_/g, " "), r.status, r.detail]) : [["No scheduled checks in this period", null, null, null]] },
    ],
  };
}
