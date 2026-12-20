import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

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
  const [{ data: w }, { data: audits }, { data: ints }, { data: gsc }, { data: ga }, { data: kws }, { data: ranks }, { data: comps }, { data: links }, { data: strat }, { data: perf }] = await Promise.all([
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
  limitations.push("Backlink data includes only links entered or imported by the team; no backlink provider is connected.");
  if (gsc) limitations.push(`Search Console figures cover ${gsc.start_date} to ${gsc.end_date} (Google data lags 2-3 days).`);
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

  const totals = (gsc?.totals ?? {}) as Record<string, number | null>;
  const gaT = (ga?.totals ?? {}) as Record<string, number>;
  const plan = strat?.plan as { months?: { month: number; theme: string; tasks: { title: string; priority: string }[] }[] } | undefined;
  const linkList = links ?? [];

  const sections: Section[] = [
    { heading: "Website", rows: [["Name", w.name], ["URL", w.url], ["Business", w.business_name], ["Industry", w.industry], ["Country / locations", [w.country, ...(w.target_locations ?? [])].filter(Boolean).join(", ")], ["Languages", [w.primary_language, ...(w.secondary_languages ?? [])].join(", ")], ["Technology", [w.technology, ...(w.detected_technology ?? [])].filter(Boolean).join(", ")]], columns: ["Field", "Value"] },
    { heading: "SEO health", rows: audit ? [["Score", `${audit.score}/100`], ["Previous audit", prev ? `${prev.score}/100` : "—"], ["Pages crawled", audit.pages_crawled], ["Audit date", audit.finished_at?.slice(0, 10) ?? "—"], ...Object.entries(audit.score_breakdown ?? {}).map(([k, v]) => [`Category: ${k}`, `${v}/100`])] : [["Score", "No audit yet"]], columns: ["Metric", "Value"] },
    { heading: "Search Console (organic search)", rows: gsc ? [["Clicks", n(totals.clicks)], ["Impressions", n(totals.impressions)], ["Average CTR", pct(n(totals.ctr))], ["Average position", n(totals.position)]] : [["Status", "NOT CONNECTED"]], columns: ["Metric", "Value"] },
    { heading: "Organic traffic (Google Analytics 4)", rows: ga ? [["Organic sessions", n(gaT.sessions)], ["Users", n(gaT.totalUsers)], ["Engaged sessions", n(gaT.engagedSessions)], ["Engagement rate", pct(n(gaT.engagementRate))], ["Key events (conversions)", n(gaT.keyEvents)], ["Revenue", n(gaT.totalRevenue)]] : [["Status", "NOT CONNECTED"]], columns: ["Metric", "Value"] },
    { heading: "Keyword performance", columns: ["Keyword", "Avg. position", "Clicks", "Impressions", "Volume (source)", "Target URL"], rows: (kws ?? []).map((k) => [k.keyword, n(k.position), n(k.clicks), n(k.impressions), k.search_volume !== null ? `${k.search_volume} (${k.metrics_source ?? "?"})` : "not available", k.target_url]) },
    { heading: "Ranking changes in the period", columns: ["Keyword", "Start position", "End position", "Change (+ = better)"], rows: changes.length ? changes : [["No ranking history in this period", null, null, null]] },
    { heading: "Top pages (Search Console)", columns: ["Page", "Clicks", "Impressions", "CTR", "Position"], rows: ((gsc?.by_page ?? []) as { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]).slice(0, 15).map((p) => [p.keys[0], p.clicks, p.impressions, pct(p.ctr), Math.round(p.position * 10) / 10]) },
    { heading: "Technical and on-page issues (open)", columns: ["Priority", "Issue", "Pages", "Recommendation"], rows: (issues ?? []).map((i) => [i.priority, i.title, i.affected_count, i.recommendation]) },
    { heading: "Performance (PageSpeed Insights)", columns: ["Strategy", "Performance", "SEO", "Accessibility", "Best practices", "Fetched"], rows: (perf ?? []).map((p) => { const s = p.scores as Record<string, number | null>; return [p.strategy, s.performance, s.seo, s.accessibility, s["best-practices"], p.fetched_at.slice(0, 10)]; }) },
    { heading: "Competitor insights", columns: ["Competitor", "Summary"], rows: (comps ?? []).map((c) => [`${c.name} (${c.url})`, (c.analysis as { comparison?: string } | null)?.comparison?.slice(0, 600) ?? "Not analyzed yet"]) },
    { heading: "Backlinks (team-entered)", rows: [["Active", linkList.filter((l) => l.status === "active").length], ["Lost", linkList.filter((l) => l.status === "lost").length], ["Flagged suspicious", linkList.filter((l) => l.suspicious).length]], columns: ["Metric", "Value"] },
    { heading: "Recommendations and next-month strategy", text: [
      ...(issues ?? []).filter((i) => i.priority === "critical" || i.priority === "high").slice(0, 8).map((i) => `[${i.priority.toUpperCase()}] ${i.title}: ${i.recommendation}`),
      ...(plan?.months?.[0] ? [`90-day plan (${strat!.created_at.slice(0, 10)}), month ${plan.months[0].month}: ${plan.months[0].theme}`, ...plan.months[0].tasks.slice(0, 6).map((t) => `• ${t.title} (${t.priority})`)] : ["Generate a 90-day strategy in the Overview tab to include the next-month plan here."]),
    ] },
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
      { name: "Backlink providers (Ahrefs, SEMrush, Moz)", status: "not_connected" },
    ],
    limitations,
    headline: [
      { label: "SEO health", value: audit ? `${audit.score}/100` : "—" },
      { label: "Clicks", value: gsc ? String(n(totals.clicks) ?? "—") : "N/C" },
      { label: "Impressions", value: gsc ? String(n(totals.impressions) ?? "—") : "N/C" },
      { label: "Organic sessions", value: ga ? String(n(gaT.sessions) ?? "—") : "N/C" },
    ],
    sections,
  };
}

export async function buildSecurityReport(db: SupabaseClient, websiteId: string, period: ReportPeriod): Promise<ReportData> {
  const { start, end } = periodRange(period);
  const [{ data: w }, { data: audits }, { data: alerts }] = await Promise.all([
    db.from("seo_websites").select("*").eq("id", websiteId).single(),
    db.from("seo_security_audits").select("score, status, trigger, summary, finished_at").eq("website_id", websiteId).order("started_at", { ascending: false }).limit(30),
    db.from("seo_security_alerts").select("title, severity, component, evidence, remediation, status, created_at, resolved_at").eq("website_id", websiteId).order("created_at", { ascending: false }).limit(200),
  ]);
  if (!w) throw new Error("website_not_found");
  const latest = audits?.find((a) => a.status === "completed");
  const relevant = (alerts ?? []).filter((a) => a.status === "open" || (a.resolved_at && a.resolved_at.slice(0, 10) >= start));
  const checklist = await db.from("seo_website_settings").select("security_checklist").eq("website_id", websiteId).single();
  const cl = (checklist.data?.security_checklist ?? {}) as Record<string, string>;
  const tls = (latest?.summary as { tls?: { validTo?: string; daysLeft?: number; issuer?: string } } | undefined)?.tls;
  return {
    title: "Security Report",
    website: { name: w.name, url: w.url, business: w.business_name, country: w.country, languages: w.primary_language },
    period: { kind: period, start, end },
    generated_at: new Date().toISOString(),
    data_sources: [{ name: "SmartNexera passive security audit (TLS, headers, public files, public code)", status: latest ? `audit ${latest.finished_at?.slice(0, 10)}` : "no audit" }, { name: "Owner security checklist", status: Object.keys(cl).length ? "partially completed" : "not completed" }],
    limitations: [
      "The audit is passive and external: it reads only what a browser can see. It is not a penetration test.",
      "Passwords, MFA, permissions, backups, server configuration and dependencies are covered by the owner checklist, not by scanning.",
      "Repository and dependency scanning is not connected in this version.",
    ],
    headline: [
      { label: "Security score", value: latest ? `${latest.score}/100` : "—" },
      { label: "Open alerts", value: String(relevant.filter((a) => a.status === "open").length) },
      { label: "Critical open", value: String(relevant.filter((a) => a.status === "open" && a.severity === "critical").length) },
      { label: "TLS expires", value: tls?.validTo ? tls.validTo.slice(0, 10) : "—" },
    ],
    sections: [
      { heading: "Audit results", columns: ["Metric", "Value"], rows: [["Latest score", latest ? `${latest.score}/100` : "No audit yet"], ["Audit date", latest?.finished_at?.slice(0, 10) ?? "—"], ["TLS certificate", tls ? `${tls.issuer ?? ""} · expires ${tls.validTo?.slice(0, 10)} (${tls.daysLeft} days)` : "—"]] },
      { heading: "Vulnerabilities and misconfigurations", columns: ["Severity", "Finding", "Component", "Status", "Recommended solution"], rows: relevant.map((a) => [a.severity, a.title, a.component, a.status, a.remediation]) },
      { heading: "Owner checklist", columns: ["Control", "Status"], rows: Object.entries(cl).map(([k, v]) => [k, v]) },
      { heading: "Monitoring history", columns: ["Date", "Type", "Status", "Score"], rows: (audits ?? []).filter((a) => (a.finished_at ?? "") >= start).map((a) => [a.finished_at?.slice(0, 16).replace("T", " ") ?? "—", a.trigger, a.status, a.score]) },
    ],
  };
}
