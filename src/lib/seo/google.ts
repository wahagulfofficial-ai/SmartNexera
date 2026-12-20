import "server-only";
import { decryptSecret, encryptSecret } from "./crypto";
import { getServiceClient } from "@/lib/supabase/admin";
import { GBP_METRICS, parseGbpPerformance, parseGbpReviews } from "./providers";

/**
 * Official Google APIs: Search Console (webmasters v3), Analytics Data API
 * (GA4) and Analytics Admin API (to list properties). OAuth 2.0 with
 * read-only scopes; one connection per website, tokens encrypted at rest.
 */
export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
];

/**
 * Google Business Profile APIs need Google's approval of the Cloud project. Only
 * once approved (GOOGLE_GBP_ENABLED=true) is the business.manage scope requested;
 * the platform only reads (performance and reviews) and never edits the profile.
 */
export const isGbpEnabled = () => process.env.GOOGLE_GBP_ENABLED === "true";
export const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";
/**
 * Submitting approved sitemaps needs Search Console's write scope. It is only requested
 * when GOOGLE_SITEMAP_SUBMIT=true, and it is only used for approved sitemap changes.
 */
export const isSitemapSubmitEnabled = () => process.env.GOOGLE_SITEMAP_SUBMIT === "true";
export const GSC_WRITE_SCOPE = "https://www.googleapis.com/auth/webmasters";
export const googleScopes = () => [...GOOGLE_SCOPES, ...(isGbpEnabled() ? [GBP_SCOPE] : []), ...(isSitemapSubmitEnabled() ? [GSC_WRITE_SCOPE] : [])];

/** Whether the stored Google grant for this website includes a scope (exact match). */
export async function hasGoogleScope(websiteId: string, scope: string) {
  const db = getServiceClient();
  if (!db) return false;
  const { data } = await db.from("seo_credentials").select("scopes").eq("website_id", websiteId).eq("provider", "google").maybeSingle();
  return (data?.scopes ?? "").split(/\s+/).includes(scope);
}

export const isGoogleConfigured = () => Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);

export function googleRedirectUri(origin: string) {
  return `${(process.env.GOOGLE_OAUTH_REDIRECT_BASE || origin).replace(/\/$/, "")}/api/seo/google/callback`;
}

export function googleAuthUrl(origin: string, state: string) {
  const qs = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
    redirect_uri: googleRedirectUri(origin),
    response_type: "code",
    scope: googleScopes().join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${qs}`;
}

type TokenSet = { refresh_token: string; access_token: string; expires_at: number; scope: string; email: string | null };

export async function exchangeCode(origin: string, code: string): Promise<TokenSet> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      redirect_uri: googleRedirectUri(origin),
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  const j = (await res.json()) as Record<string, unknown>;
  if (!res.ok || typeof j.refresh_token !== "string") throw new Error(`google_token_${String(j.error ?? res.status)}`);
  let email: string | null = null;
  if (typeof j.id_token === "string") {
    try {
      email = JSON.parse(Buffer.from(j.id_token.split(".")[1], "base64url").toString()).email ?? null;
    } catch {
      email = null;
    }
  }
  return { refresh_token: j.refresh_token, access_token: String(j.access_token), expires_at: Date.now() + Number(j.expires_in ?? 3600) * 1000, scope: String(j.scope ?? ""), email };
}

export async function saveGoogleTokens(websiteId: string, orgId: string, tokens: TokenSet) {
  const db = getServiceClient();
  if (!db) throw new Error("not_configured");
  const { error } = await db.from("seo_credentials").upsert(
    { website_id: websiteId, org_id: orgId, provider: "google", ciphertext: encryptSecret(JSON.stringify(tokens)), scopes: tokens.scope, updated_at: new Date().toISOString() },
    { onConflict: "website_id,provider" },
  );
  if (error) throw error;
}

/** A fresh access token for this website's Google connection (service role only). */
export async function googleAccessToken(websiteId: string): Promise<string> {
  const db = getServiceClient();
  if (!db) throw new Error("not_configured");
  const { data } = await db.from("seo_credentials").select("ciphertext, org_id").eq("website_id", websiteId).eq("provider", "google").maybeSingle();
  if (!data) throw new Error("google_not_connected");
  const tokens = JSON.parse(decryptSecret(data.ciphertext)) as TokenSet;
  if (tokens.expires_at > Date.now() + 60_000) return tokens.access_token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      refresh_token: tokens.refresh_token,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const j = (await res.json()) as Record<string, unknown>;
  if (!res.ok) throw new Error(`google_refresh_${String(j.error ?? res.status)}`);
  const next = { ...tokens, access_token: String(j.access_token), expires_at: Date.now() + Number(j.expires_in ?? 3600) * 1000 };
  await saveGoogleTokens(websiteId, data.org_id, next);
  return next.access_token;
}

export async function revokeGoogle(websiteId: string) {
  const db = getServiceClient();
  if (!db) return;
  const { data } = await db.from("seo_credentials").select("ciphertext").eq("website_id", websiteId).eq("provider", "google").maybeSingle();
  if (data) {
    try {
      const t = JSON.parse(decryptSecret(data.ciphertext)) as TokenSet;
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.refresh_token)}`, { method: "POST" });
    } catch {
      // Revocation is best effort; the stored token is deleted either way.
    }
  }
  await db.from("seo_credentials").delete().eq("website_id", websiteId).eq("provider", "google");
}

async function gget<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { ...(init?.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(60_000) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } };
  if (!res.ok) throw new Error(`Google API ${res.status}: ${j.error?.message ?? j.error?.status ?? "error"}`);
  return j;
}

/* --------------------------- Search Console --------------------------- */

export type GscSite = { siteUrl: string; permissionLevel: string };

export async function listGscSites(token: string): Promise<GscSite[]> {
  const j = await gget<{ siteEntry?: GscSite[] }>(token, "https://www.googleapis.com/webmasters/v3/sites");
  return j.siteEntry ?? [];
}

/** Finds the Search Console property that covers a website URL (URL-prefix or Domain property). */
export function matchGscProperty(sites: GscSite[], websiteUrl: string): GscSite | null {
  const u = new URL(websiteUrl);
  const host = u.hostname.replace(/^www\./, "");
  const usable = sites.filter((s) => s.permissionLevel !== "siteUnverifiedUser");
  return (
    usable.find((s) => s.siteUrl.replace(/\/$/, "") === `${u.origin}`) ??
    usable.find((s) => s.siteUrl === `sc-domain:${host}`) ??
    usable.find((s) => s.siteUrl.startsWith("http") && new URL(s.siteUrl).hostname.replace(/^www\./, "") === host) ??
    null
  );
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

export async function gscQuery(token: string, property: string, body: Record<string, unknown>): Promise<GscRow[]> {
  const j = await gget<{ rows?: GscRow[] }>(token, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return j.rows ?? [];
}

export const fmtDate = (d: Date) => d.toISOString().slice(0, 10);

export function totalsFromRows(rows: GscRow[]) {
  const clicks = rows.reduce((n, r) => n + r.clicks, 0);
  const impressions = rows.reduce((n, r) => n + r.impressions, 0);
  const position = impressions ? rows.reduce((n, r) => n + r.position * r.impressions, 0) / impressions : null;
  return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position: position === null ? null : Math.round(position * 10) / 10 };
}

/** Last 28 days of final data (Search Console data lags 2-3 days). */
export async function fetchGscSnapshot(token: string, property: string, days = 28) {
  const end = new Date(Date.now() - 3 * 86_400_000);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  const base = { startDate: fmtDate(start), endDate: fmtDate(end), dataState: "final" };
  const [byDate, byQuery, byPage, byCountry, byDevice, byAppearance, byQueryPage] = await Promise.all([
    gscQuery(token, property, { ...base, dimensions: ["date"], rowLimit: 100 }),
    gscQuery(token, property, { ...base, dimensions: ["query"], rowLimit: 500 }),
    gscQuery(token, property, { ...base, dimensions: ["page"], rowLimit: 250 }),
    gscQuery(token, property, { ...base, dimensions: ["country"], rowLimit: 50 }),
    gscQuery(token, property, { ...base, dimensions: ["device"], rowLimit: 10 }),
    gscQuery(token, property, { ...base, dimensions: ["searchAppearance"], rowLimit: 20 }).catch(() => []),
    gscQuery(token, property, { ...base, dimensions: ["query", "page"], rowLimit: 1000 }),
  ]);
  return { start_date: base.startDate, end_date: base.endDate, totals: totalsFromRows(byDate), by_date: byDate, by_query: byQuery, by_page: byPage, by_country: byCountry, by_device: byDevice, by_appearance: byAppearance, by_query_page: byQueryPage };
}

/* ------------------------------ Sitemaps ------------------------------ */

export type GscSitemap = { path: string; lastSubmitted: string | null; lastDownloaded: string | null; isPending: boolean; errors: number; warnings: number; submitted: number | null; indexed: number | null };

export function parseSitemaps(j: { sitemap?: Record<string, unknown>[] }): GscSitemap[] {
  return (j.sitemap ?? []).map((s) => {
    const contents = (s.contents as { submitted?: string; indexed?: string }[] | undefined) ?? [];
    const sum = (k: "submitted" | "indexed") => (contents.some((c) => c[k] !== undefined) ? contents.reduce((n, c) => n + Number(c[k] ?? 0), 0) : null);
    return {
      path: String(s.path ?? ""), lastSubmitted: (s.lastSubmitted as string) ?? null, lastDownloaded: (s.lastDownloaded as string) ?? null,
      isPending: Boolean(s.isPending), errors: Number(s.errors ?? 0), warnings: Number(s.warnings ?? 0), submitted: sum("submitted"), indexed: sum("indexed"),
    };
  });
}

/** Sitemaps known to Search Console for the property (official API, read-only). */
export async function listGscSitemaps(token: string, property: string): Promise<GscSitemap[]> {
  const j = await gget<{ sitemap?: Record<string, unknown>[] }>(token, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps`);
  return parseSitemaps(j);
}

/** Submits (PUT) or removes (DELETE) a sitemap in Search Console. Used only for approved changes. */
export async function setGscSitemap(token: string, property: string, sitemapUrl: string, action: "submit" | "remove") {
  const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(sitemapUrl)}`, {
    method: action === "submit" ? "PUT" : "DELETE", headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`Search Console ${res.status}: ${j.error?.message ?? "error"}`);
  }
}

/* --------------------------- URL Inspection --------------------------- */

export type IndexStatus = {
  url: string;
  verdict: string | null; // PASS, PARTIAL, FAIL, NEUTRAL
  coverage: string | null; // e.g. "Submitted and indexed", "Crawled - currently not indexed"
  indexing: string | null; // INDEXING_ALLOWED, BLOCKED_BY_META_TAG, ...
  robots: string | null;
  fetch: string | null; // SUCCESSFUL, SOFT_404, NOT_FOUND, ...
  lastCrawl: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  error?: string;
};

export function parseInspection(url: string, j: { inspectionResult?: { indexStatusResult?: Record<string, unknown> } }): IndexStatus {
  const r = j.inspectionResult?.indexStatusResult ?? {};
  const str = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : null);
  return { url, verdict: str("verdict"), coverage: str("coverageState"), indexing: str("indexingState"), robots: str("robotsTxtState"), fetch: str("pageFetchState"), lastCrawl: str("lastCrawlTime"), googleCanonical: str("googleCanonical"), userCanonical: str("userCanonical") };
}

/** Google's own index status per URL (URL Inspection API, 2,000 calls a day per property). */
export async function inspectUrls(token: string, property: string, urls: string[]): Promise<IndexStatus[]> {
  const out: IndexStatus[] = [];
  for (const url of urls) {
    try {
      const j = await gget<{ inspectionResult?: { indexStatusResult?: Record<string, unknown> } }>(token, "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
        method: "POST",
        body: JSON.stringify({ inspectionUrl: url, siteUrl: property }),
      });
      out.push(parseInspection(url, j));
    } catch (err) {
      out.push({ url, verdict: null, coverage: null, indexing: null, robots: null, fetch: null, lastCrawl: null, googleCanonical: null, userCanonical: null, error: err instanceof Error ? err.message.slice(0, 200) : "error" });
      if (err instanceof Error && /\b(429|403)\b/.test(err.message)) break; // quota or permission: stop early
    }
  }
  return out;
}

/** Picks the URLs worth inspecting: homepage, sitemap pages with no search impressions, then top pages. */
export function pickInspectionUrls(home: string, sitemapPages: string[], gscPages: string[], max = 20): string[] {
  const norm = (u: string) => u.replace(/\/$/, "");
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (u: string) => { const k = norm(u); if (!seen.has(k) && out.length < max) { seen.add(k); out.push(u); } };
  push(home);
  const withImpr = new Set(gscPages.map(norm));
  for (const u of sitemapPages.filter((x) => !withImpr.has(norm(x))).slice(0, Math.floor(max / 2))) push(u);
  for (const u of gscPages) push(u);
  return out;
}

/* ------------------------------ GA4 ------------------------------ */

export type Ga4Property = { property: string; displayName: string; account: string };

export async function listGa4Properties(token: string): Promise<Ga4Property[]> {
  const j = await gget<{ accountSummaries?: { displayName: string; propertySummaries?: { property: string; displayName: string }[] }[] }>(
    token,
    "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200",
  );
  return (j.accountSummaries ?? []).flatMap((a) => (a.propertySummaries ?? []).map((p) => ({ property: p.property, displayName: p.displayName, account: a.displayName })));
}

type Ga4Report = { dimensionHeaders?: { name: string }[]; metricHeaders?: { name: string }[]; rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[] };

export function flattenGa4(r: Ga4Report) {
  const dims = (r.dimensionHeaders ?? []).map((d) => d.name);
  const mets = (r.metricHeaders ?? []).map((m) => m.name);
  return (r.rows ?? []).map((row) => {
    const o: Record<string, string | number> = {};
    dims.forEach((d, i) => (o[d] = row.dimensionValues[i]?.value ?? ""));
    mets.forEach((m, i) => (o[m] = Number(row.metricValues[i]?.value ?? 0)));
    return o;
  });
}

const GA_METRICS = ["sessions", "totalUsers", "newUsers", "engagedSessions", "engagementRate", "averageSessionDuration", "keyEvents", "totalRevenue"].map((name) => ({ name }));
const ORGANIC = { filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { value: "Organic Search" } } };

export async function fetchGaSnapshot(token: string, property: string, days = 28) {
  const end = new Date(Date.now() - 86_400_000);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  const dateRanges = [{ startDate: fmtDate(start), endDate: fmtDate(end) }];
  const run = (body: Record<string, unknown>) => gget<Ga4Report>(token, `https://analyticsdata.googleapis.com/v1beta/${property}:runReport`, { method: "POST", body: JSON.stringify({ dateRanges, ...body }) });
  const [totals, landing, channel, byDate, totalsAll, bySource] = await Promise.all([
    run({ metrics: GA_METRICS, dimensionFilter: ORGANIC }),
    run({ dimensions: [{ name: "landingPage" }], metrics: GA_METRICS, dimensionFilter: ORGANIC, limit: 100, orderBys: [{ metric: { metricName: "sessions" }, desc: true }] }),
    run({ dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: GA_METRICS, limit: 20 }),
    run({ dimensions: [{ name: "date" }], metrics: GA_METRICS, dimensionFilter: ORGANIC, limit: 100, orderBys: [{ dimension: { dimensionName: "date" } }] }),
    run({ metrics: GA_METRICS }),
    run({ dimensions: [{ name: "sessionSourceMedium" }], metrics: GA_METRICS, limit: 25, orderBys: [{ metric: { metricName: "sessions" }, desc: true }] }),
  ]);
  return {
    start_date: dateRanges[0].startDate,
    end_date: dateRanges[0].endDate,
    totals: flattenGa4(totals)[0] ?? {},
    by_landing_page: flattenGa4(landing),
    by_channel: flattenGa4(channel),
    by_date: flattenGa4(byDate),
    totals_all: flattenGa4(totalsAll)[0] ?? {},
    by_source: flattenGa4(bySource),
  };
}

/**
 * Significant drop check: compares the last 7 days with the 7 days before
 * (needs 14 daily rows). Returns the drop percentage when it exceeds the threshold.
 */
export function detectDrop(daily: { value: number }[], thresholdPct: number): { drop: number; recent: number; previous: number } | null {
  if (daily.length < 14) return null;
  const last = daily.slice(-14);
  const previous = last.slice(0, 7).reduce((n, d) => n + d.value, 0);
  const recent = last.slice(7).reduce((n, d) => n + d.value, 0);
  if (previous < 20) return null; // too little traffic to call it a trend
  const drop = Math.round(((previous - recent) / previous) * 100);
  return drop >= thresholdPct ? { drop, recent, previous } : null;
}

/**
 * Keyword cannibalization from Search Console query x page data: a query where
 * two or more of our pages each get at least `minShare` of its impressions.
 */
export function findCannibalization(rows: GscRow[], minShare = 0.15, minImpressions = 20) {
  const byQuery = new Map<string, GscRow[]>();
  for (const r of rows) byQuery.set(r.keys[0], [...(byQuery.get(r.keys[0]) ?? []), r]);
  const out: { query: string; impressions: number; pages: { page: string; impressions: number; position: number; clicks: number }[] }[] = [];
  for (const [query, list] of byQuery) {
    const total = list.reduce((n, r) => n + r.impressions, 0);
    if (total < minImpressions) continue;
    const strong = list.filter((r) => r.impressions / total >= minShare);
    if (strong.length >= 2) out.push({ query, impressions: total, pages: strong.map((r) => ({ page: r.keys[1], impressions: r.impressions, position: Math.round(r.position * 10) / 10, clicks: r.clicks })).sort((a, b) => b.impressions - a.impressions) });
  }
  return out.sort((a, b) => b.impressions - a.impressions);
}

/* ----------------------- Google Business Profile ----------------------- */

export type GbpLocation = { name: string; account: string; title: string; address: string; website: string | null };

/** Locations the connected account can manage (Account Management + Business Information APIs). */
export async function listGbpLocations(token: string): Promise<GbpLocation[]> {
  const acc = await gget<{ accounts?: { name: string; accountName?: string }[] }>(token, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20");
  const out: GbpLocation[] = [];
  for (const a of acc.accounts ?? []) {
    const j = await gget<{ locations?: { name: string; title?: string; websiteUri?: string; storefrontAddress?: { addressLines?: string[]; locality?: string; regionCode?: string } }[] }>(
      token, `https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title,storefrontAddress,websiteUri&pageSize=100`);
    for (const l of j.locations ?? []) {
      const ad = l.storefrontAddress;
      out.push({ name: l.name, account: a.name, title: l.title ?? l.name, address: [...(ad?.addressLines ?? []), ad?.locality, ad?.regionCode].filter(Boolean).join(", "), website: l.websiteUri ?? null });
    }
  }
  return out;
}

/** Daily performance totals for a location over the last `days` days (Business Profile Performance API). */
export async function fetchGbpPerformance(token: string, location: string, days = 28) {
  const end = new Date(Date.now() - 3 * 86400_000); // Google's data lags a few days
  const start = new Date(end.getTime() - (days - 1) * 86400_000);
  const qs = new URLSearchParams();
  for (const [m] of GBP_METRICS) qs.append("dailyMetrics", m);
  for (const [k, d] of [["start", start], ["end", end]] as const) {
    qs.set(`dailyRange.${k}_date.year`, String(d.getUTCFullYear()));
    qs.set(`dailyRange.${k}_date.month`, String(d.getUTCMonth() + 1));
    qs.set(`dailyRange.${k}_date.day`, String(d.getUTCDate()));
  }
  const j = await gget<unknown>(token, `https://businessprofileperformance.googleapis.com/v1/${location}:fetchMultiDailyMetricsTimeSeries?${qs}`);
  return { start_date: fmtDate(start), end_date: fmtDate(end), totals: parseGbpPerformance(j) };
}

/** Reviews summary (rating, count, unanswered) for a location (Business Profile reviews API v4). */
export async function fetchGbpReviews(token: string, account: string, location: string) {
  const locId = location.split("/").pop();
  const j = await gget<unknown>(token, `https://mybusiness.googleapis.com/v4/${account}/locations/${locId}/reviews?pageSize=50`);
  return parseGbpReviews(j);
}
