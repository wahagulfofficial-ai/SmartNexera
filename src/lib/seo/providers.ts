import { parseCsv } from "@/lib/crm/csv";

/**
 * Optional third-party SEO data sources. Every provider is reached through its
 * official API with the customer's own key (no free access is assumed), or, for
 * Screaming Frog (a desktop crawler with no cloud API), through its CSV export.
 * All third-party numbers are estimates and are stored with their source and date.
 */

export type KeyProvider = "bing" | "ahrefs" | "semrush" | "moz";

export const PROVIDERS: Record<KeyProvider | "screaming_frog", { name: string; access: string; data: string; keyHint: string; docs: string }> = {
  bing: { name: "Bing Webmaster Tools", access: "Free API key from Bing Webmaster Tools (Settings > API access). The site must be verified in Bing.", data: "Bing clicks and impressions, top queries, crawl stats (crawled pages, errors, pages in index, blocked by robots.txt)", keyHint: "Bing Webmaster API key", docs: "https://learn.microsoft.com/bingwebmaster/getting-access" },
  ahrefs: { name: "Ahrefs", access: "Needs an Ahrefs plan that includes API v3 access; each request uses API units.", data: "Domain Rating, live backlinks and referring domains, organic keywords and traffic estimates, for this site and its competitors", keyHint: "Ahrefs API v3 key", docs: "https://docs.ahrefs.com/api/docs/introduction" },
  semrush: { name: "SEMrush", access: "Needs a SEMrush Business plan with purchased API units.", data: "Organic keywords, organic traffic and Authority Score, backlinks and referring domains, for this site and its competitors", keyHint: "SEMrush API key", docs: "https://developer.semrush.com/api/" },
  moz: { name: "Moz", access: "Needs a Moz API plan (free trial quotas are small).", data: "Domain Authority, Spam Score, linking root domains and external links, for this site and its competitors", keyHint: "Moz access ID and secret key as accessid:secret", docs: "https://moz.com/api" },
  screaming_frog: { name: "Screaming Frog SEO Spider", access: "Desktop crawler without a cloud API. Export Internal > All as CSV and upload it here.", data: "A full crawl from your own computer: status codes, indexability, titles, descriptions, H1s, canonicals, word count, crawl depth and inlinks", keyHint: "", docs: "https://www.screamingfrog.co.uk/seo-spider/user-guide/" },
};

export type DomainMetrics = {
  source: string; // provider name and API
  fetched_at: string;
  authority?: number | null; // Ahrefs DR, Moz DA, Semrush Authority Score
  authority_label?: string;
  backlinks?: number | null;
  referring_domains?: number | null;
  organic_keywords?: number | null;
  organic_traffic?: number | null;
  spam_score?: number | null;
};

const num = (v: unknown) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
export const domainOf = (url: string) => {
  try { return new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ""); } catch { return url.replace(/^www\./, ""); }
};

/* ------------------------------- Bing ------------------------------- */

/** Bing dates come as "/Date(1700000000000-0800)/". */
export function parseBingDate(v: unknown): string | null {
  const m = /Date\((-?\d+)/.exec(String(v ?? ""));
  return m ? new Date(Number(m[1])).toISOString().slice(0, 10) : null;
}

export function parseBingTraffic(j: { d?: Record<string, unknown>[] }) {
  const days = (j.d ?? []).map((r) => ({ date: parseBingDate(r.Date), clicks: num(r.Clicks) ?? 0, impressions: num(r.Impressions) ?? 0 })).filter((r) => r.date).sort((a, b) => a.date!.localeCompare(b.date!));
  const totals = days.reduce((t, d) => ({ clicks: t.clicks + d.clicks, impressions: t.impressions + d.impressions }), { clicks: 0, impressions: 0 });
  return { days, totals };
}

/** Top queries summed over the period Bing returns (clicks and impressions only; Bing reports positions on its own scale). */
export function parseBingQueries(j: { d?: Record<string, unknown>[] }, limit = 50) {
  const by = new Map<string, { query: string; clicks: number; impressions: number }>();
  for (const r of j.d ?? []) {
    const q = String(r.Query ?? "").trim();
    if (!q) continue;
    const cur = by.get(q) ?? { query: q, clicks: 0, impressions: 0 };
    cur.clicks += num(r.Clicks) ?? 0;
    cur.impressions += num(r.Impressions) ?? 0;
    by.set(q, cur);
  }
  return [...by.values()].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, limit);
}

/** Latest day of crawl stats plus errors summed over the period. */
export function parseBingCrawl(j: { d?: Record<string, unknown>[] }) {
  const rows = (j.d ?? []).map((r) => ({ date: parseBingDate(r.Date), crawled: num(r.CrawledPages), errors: num(r.CrawlErrors), in_index: num(r.InIndex), blocked_by_robots: num(r.BlockedByRobotsTxt), code_4xx: num(r.Code4xx), code_5xx: num(r.Code5xx), malware: num(r.ContainsMalware) })).filter((r) => r.date).sort((a, b) => a.date!.localeCompare(b.date!));
  if (!rows.length) return null;
  const sum = (k: "crawled" | "errors" | "code_4xx" | "code_5xx") => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  const last = rows[rows.length - 1];
  return { latest: last, period: { from: rows[0].date, to: last.date, crawled: sum("crawled"), errors: sum("errors"), code_4xx: sum("code_4xx"), code_5xx: sum("code_5xx") } };
}

async function getJson(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(45_000) });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { json = null; }
  if (!res.ok) {
    const j = json as { error?: unknown; message?: string; Message?: string } | null;
    const msg = typeof j?.error === "string" ? j.error : (j?.error as { message?: string } | undefined)?.message ?? j?.message ?? j?.Message ?? text.slice(0, 160);
    throw new Error(`HTTP ${res.status}: ${msg || "error"}`);
  }
  return { json, text };
}

export async function fetchBing(apiKey: string, siteUrl: string) {
  const base = "https://ssl.bing.com/webmaster/api.svc/json";
  const q = (m: string) => `${base}/${m}?${new URLSearchParams({ siteUrl, apikey: apiKey })}`;
  const [traffic, queries, crawl] = await Promise.all([getJson(q("GetRankAndTrafficStats")), getJson(q("GetQueryStats")), getJson(q("GetCrawlStats")).catch(() => ({ json: {} }))]);
  return {
    traffic: parseBingTraffic(traffic.json as { d?: Record<string, unknown>[] }),
    queries: parseBingQueries(queries.json as { d?: Record<string, unknown>[] }),
    crawl: parseBingCrawl(crawl.json as { d?: Record<string, unknown>[] }),
  };
}

/* ------------------------------ Ahrefs ------------------------------ */

export function parseAhrefs(dr: unknown, bl: unknown, m: unknown, fetchedAt: string): DomainMetrics {
  const d = (dr as { domain_rating?: { domain_rating?: number } } | null)?.domain_rating;
  const b = (bl as { metrics?: { live?: number; live_refdomains?: number } } | null)?.metrics;
  const o = (m as { metrics?: { org_keywords?: number; org_traffic?: number } } | null)?.metrics;
  return { source: "Ahrefs API v3", fetched_at: fetchedAt, authority: num(d?.domain_rating), authority_label: "Domain Rating", backlinks: num(b?.live), referring_domains: num(b?.live_refdomains), organic_keywords: num(o?.org_keywords), organic_traffic: num(o?.org_traffic) };
}

export async function fetchAhrefs(apiKey: string, domain: string): Promise<DomainMetrics> {
  const date = new Date().toISOString().slice(0, 10);
  const h = { headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" } };
  const u = (p: string, extra: Record<string, string> = {}) => `https://api.ahrefs.com/v3/site-explorer/${p}?${new URLSearchParams({ target: domain, date, ...extra })}`;
  const [dr, bl, m] = await Promise.all([getJson(u("domain-rating"), h), getJson(u("backlinks-stats", { mode: "subdomains" }), h), getJson(u("metrics", { mode: "subdomains" }), h)]);
  return parseAhrefs(dr.json, bl.json, m.json, new Date().toISOString());
}

/* ------------------------------ SEMrush ----------------------------- */

/** SEMrush answers with semicolon-separated text, or "ERROR nn :: message". */
export function parseSemrushTable(text: string): Record<string, string>[] {
  const t = text.trim();
  if (/^ERROR \d+/.test(t)) {
    if (/NOTHING FOUND/i.test(t)) return [];
    throw new Error(`SEMrush: ${t.slice(0, 160)}`);
  }
  const [head, ...rows] = t.split(/\r?\n/).filter(Boolean);
  if (!head) return [];
  const cols = head.split(";");
  return rows.map((r) => Object.fromEntries(r.split(";").map((v, i) => [cols[i], v])));
}

export function parseSemrush(ranks: Record<string, string>[], backlinks: Record<string, string>[], fetchedAt: string): DomainMetrics {
  const r = ranks[0] ?? {};
  const b = backlinks[0] ?? {};
  return { source: "SEMrush API", fetched_at: fetchedAt, authority: num(b.ascore), authority_label: "Authority Score", backlinks: num(b.total), referring_domains: num(b.domains_num), organic_keywords: num(r["Organic Keywords"]), organic_traffic: num(r["Organic Traffic"]) };
}

export async function fetchSemrush(apiKey: string, domain: string, database = "us"): Promise<DomainMetrics> {
  const ranks = await getJson(`https://api.semrush.com/?${new URLSearchParams({ type: "domain_ranks", key: apiKey, domain, database, export_columns: "Dn,Rk,Or,Ot" })}`);
  const bl = await getJson(`https://api.semrush.com/analytics/v1/?${new URLSearchParams({ type: "backlinks_overview", key: apiKey, target: domain, target_type: "root_domain", export_columns: "ascore,total,domains_num" })}`);
  return parseSemrush(parseSemrushTable(ranks.text), parseSemrushTable(bl.text), new Date().toISOString());
}

/* -------------------------------- Moz ------------------------------- */

export function parseMoz(j: unknown, fetchedAt: string): DomainMetrics {
  const r = ((j as { results?: Record<string, unknown>[] } | null)?.results ?? [])[0] ?? {};
  return { source: "Moz Links API v2", fetched_at: fetchedAt, authority: num(r.domain_authority), authority_label: "Domain Authority", spam_score: num(r.spam_score), referring_domains: num(r.root_domains_to_root_domain), backlinks: num(r.external_pages_to_root_domain) };
}

/** Key is "accessId:secretKey" (Basic auth) or a single Moz API token. */
export async function fetchMoz(key: string, domain: string): Promise<DomainMetrics> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key.includes(":")) headers.authorization = `Basic ${Buffer.from(key).toString("base64")}`;
  else headers["x-moz-token"] = key;
  const r = await getJson("https://lsapi.seomoz.com/v2/url_metrics", { method: "POST", headers, body: JSON.stringify({ targets: [domain] }) });
  return parseMoz(r.json, new Date().toISOString());
}

export async function fetchDomainMetrics(provider: Exclude<KeyProvider, "bing">, key: string, domain: string, opts: { database?: string } = {}) {
  if (provider === "ahrefs") return fetchAhrefs(key, domain);
  if (provider === "semrush") return fetchSemrush(key, domain, opts.database);
  return fetchMoz(key, domain);
}

/** Competitor metrics in the shape stored on seo_competitors.metrics. */
export function toCompetitorMetrics(m: DomainMetrics) {
  const out: Record<string, number> = {};
  for (const k of ["authority", "referring_domains", "backlinks", "organic_keywords", "organic_traffic"] as const) if (typeof m[k] === "number") out[k] = m[k] as number;
  return out;
}

/* --------------------------- Screaming Frog -------------------------- */

export type CrawlImportIssue = { code: string; title: string; severity: "critical" | "high" | "medium" | "low"; count: number; examples: string[] };

/** Parses an "Internal: All" CSV export from Screaming Frog SEO Spider into a summary and issues. */
export function parseScreamingFrog(text: string) {
  const rows = parseCsv(text);
  // Older versions put a title line ("Internal - All") above the header.
  const hi = rows.findIndex((r) => r.some((c) => c.trim() === "Address"));
  if (hi < 0) throw new Error("This does not look like a Screaming Frog \"Internal: All\" export (no Address column).");
  const head = rows[hi].map((h) => h.trim());
  const col = (name: string) => head.indexOf(name);
  const get = (r: string[], name: string) => { const i = col(name); return i >= 0 ? (r[i] ?? "").trim() : ""; };
  const pages = rows.slice(hi + 1).filter((r) => get(r, "Address")).map((r) => ({
    url: get(r, "Address"), type: get(r, "Content Type"), status: Number(get(r, "Status Code")) || 0, indexability: get(r, "Indexability"), indexability_status: get(r, "Indexability Status"),
    title: get(r, "Title 1"), description: get(r, "Meta Description 1"), h1: get(r, "H1-1"), canonical: get(r, "Canonical Link Element 1"),
    words: Number(get(r, "Word Count")) || 0, depth: get(r, "Crawl Depth") === "" ? null : Number(get(r, "Crawl Depth")), inlinks: get(r, "Inlinks") === "" ? null : Number(get(r, "Inlinks")),
    response_ms: get(r, "Response Time") === "" ? null : Math.round(Number(get(r, "Response Time")) * 1000),
  }));
  const html = pages.filter((p) => !p.type || p.type.includes("html"));
  const ok = html.filter((p) => p.status === 200);
  const issues: CrawlImportIssue[] = [];
  const add = (code: string, title: string, severity: CrawlImportIssue["severity"], list: { url: string }[]) => { if (list.length) issues.push({ code, title, severity, count: list.length, examples: list.slice(0, 10).map((p) => p.url) }); };
  add("sf_5xx", "Server errors (5xx)", "critical", pages.filter((p) => p.status >= 500));
  add("sf_4xx", "Broken pages (4xx)", "high", pages.filter((p) => p.status >= 400 && p.status < 500));
  add("sf_no_response", "No response", "high", pages.filter((p) => p.status === 0));
  add("sf_redirects", "Redirects (3xx) still linked internally", "medium", pages.filter((p) => p.status >= 300 && p.status < 400));
  add("sf_non_indexable", "Non-indexable HTML pages (noindex, canonicalised or blocked)", "medium", ok.filter((p) => p.indexability && p.indexability !== "Indexable"));
  const idx = ok.filter((p) => !p.indexability || p.indexability === "Indexable");
  add("sf_missing_title", "Missing title", "high", idx.filter((p) => !p.title));
  const dup = (k: "title" | "description") => { const m = new Map<string, number>(); for (const p of idx) if (p[k]) m.set(p[k], (m.get(p[k]) ?? 0) + 1); return idx.filter((p) => p[k] && m.get(p[k])! > 1); };
  add("sf_duplicate_title", "Duplicate titles", "medium", dup("title"));
  add("sf_missing_description", "Missing meta description", "low", idx.filter((p) => !p.description));
  add("sf_duplicate_description", "Duplicate meta descriptions", "low", dup("description"));
  add("sf_missing_h1", "Missing H1", "medium", idx.filter((p) => !p.h1));
  add("sf_thin", "Thin content (under 200 words)", "low", idx.filter((p) => p.words > 0 && p.words < 200));
  add("sf_deep", "Deep pages (4+ clicks from the start page)", "low", idx.filter((p) => (p.depth ?? 0) >= 4));
  add("sf_few_inlinks", "Pages with 0-1 internal links pointing to them", "low", idx.filter((p) => p.inlinks !== null && p.inlinks <= 1 && (p.depth ?? 1) > 0));
  add("sf_slow", "Slow responses (over 1 second)", "low", ok.filter((p) => (p.response_ms ?? 0) > 1000));
  const order = { critical: 0, high: 1, medium: 2, low: 3 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || b.count - a.count);
  return { summary: { urls: pages.length, html: html.length, ok: ok.length, indexable: idx.length, avg_words: idx.length ? Math.round(idx.reduce((n, p) => n + p.words, 0) / idx.length) : 0 }, issues };
}

/* ----------------------- Google Business Profile ---------------------- */

export const GBP_METRICS = [
  ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "Views on Google Search (desktop)"],
  ["BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "Views on Google Search (mobile)"],
  ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "Views on Google Maps (desktop)"],
  ["BUSINESS_IMPRESSIONS_MOBILE_MAPS", "Views on Google Maps (mobile)"],
  ["WEBSITE_CLICKS", "Website clicks"],
  ["CALL_CLICKS", "Calls"],
  ["BUSINESS_DIRECTION_REQUESTS", "Direction requests"],
  ["BUSINESS_CONVERSATIONS", "Messages"],
  ["BUSINESS_BOOKINGS", "Bookings"],
] as const;

/** Sums each metric of a fetchMultiDailyMetricsTimeSeries response; metrics Google omits stay null. */
export function parseGbpPerformance(j: unknown) {
  const totals: Record<string, number | null> = Object.fromEntries(GBP_METRICS.map(([k]) => [k, null]));
  const series = ((j as { multiDailyMetricTimeSeries?: { dailyMetricTimeSeries?: { dailyMetric?: string; timeSeries?: { datedValues?: { value?: string }[] } }[] }[] } | null)?.multiDailyMetricTimeSeries ?? []).flatMap((m) => m.dailyMetricTimeSeries ?? []);
  for (const s of series) {
    if (!s.dailyMetric) continue;
    totals[s.dailyMetric] = (s.timeSeries?.datedValues ?? []).reduce((n, v) => n + (Number(v.value) || 0), 0);
  }
  return totals;
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
export function parseGbpReviews(j: unknown) {
  const r = (j ?? {}) as { averageRating?: number; totalReviewCount?: number; reviews?: { starRating?: string; comment?: string; createTime?: string; reviewReply?: unknown; reviewer?: { displayName?: string } }[] };
  const reviews = (r.reviews ?? []).map((x) => ({ stars: STARS[x.starRating ?? ""] ?? null, comment: (x.comment ?? "").slice(0, 500), created: x.createTime ?? null, replied: Boolean(x.reviewReply), reviewer: x.reviewer?.displayName ?? null }));
  return { average: num(r.averageRating), total: num(r.totalReviewCount), unanswered: reviews.filter((x) => !x.replied).length, recent: reviews.slice(0, 20) };
}
