import "server-only";
import { resolveTxt } from "node:dns/promises";
import { Resend } from "resend";
import { getServiceClient } from "@/lib/supabase/admin";
import { crawlSite } from "./crawler";
import { brandTerms, guessIntent } from "./keywords";
import { analyzeCrawl, analyzePerformance, architectureSummary, issueCounts, scoreIssues } from "./analyze";
import { auditSecurity, compareFingerprints, remediationPlan, securityScore, type Fingerprint } from "./security";
import { runPageSpeed } from "./pagespeed";
import { detectTechnology, extractPage } from "./html";
import { findLinkTo } from "./backlinks";
import { isAllowed, parseRobots } from "./robots";
import { BOT_TOKEN, fetchUrl } from "./net";
import { detectDrop, fetchGaSnapshot, fetchGbpPerformance, fetchGbpReviews, fetchGscSnapshot, googleAccessToken, gscQuery, fmtDate, inspectUrls, listGscSitemaps, pickInspectionUrls } from "./google";
import { decryptSecret, encryptSecret } from "./crypto";
import { fetchRepoAlerts, repoFindings } from "./repo-security";
import { INTERRUPTED_MESSAGE, interruptedCutoff } from "./recovery";
import { domainOf, fetchBing, fetchDomainMetrics, parseScreamingFrog, toCompetitorMetrics, PROVIDERS, type KeyProvider } from "./providers";

/**
 * Jobs that write analysis results. They run with the service role, so every
 * caller must check the user's permission first (server actions call
 * seo_can(website, 'manage') with the user's session) or be the cron route
 * (protected by CRON_SECRET).
 */

export type WebsiteRow = {
  id: string;
  org_id: string;
  name: string;
  business_name: string | null;
  url: string;
  verified_at: string | null;
  verification_token: string;
  is_local_business: boolean;
  contact_phone: string | null;
  primary_language: string;
  secondary_languages: string[];
};

function db() {
  const c = getServiceClient();
  if (!c) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return c;
}

/**
 * Marks audits left "running" by an interrupted function as failed, so the UI
 * shows the real state and the next run is not blocked. Optional website filter.
 */
export async function recoverInterruptedJobs(now = new Date(), websiteId?: string) {
  const client = db();
  const cutoff = interruptedCutoff(now);
  const patch = { status: "failed", finished_at: now.toISOString(), error: INTERRUPTED_MESSAGE };
  for (const table of ["seo_audits", "seo_security_audits"] as const) {
    let q = client.from(table).update(patch).eq("status", "running").lt("started_at", cutoff);
    if (websiteId) q = q.eq("website_id", websiteId);
    await q;
  }
}

export async function loadWebsite(id: string): Promise<WebsiteRow> {
  const { data, error } = await db().from("seo_websites").select("*").eq("id", id).single();
  if (error || !data) throw new Error("website_not_found");
  return data as WebsiteRow;
}

function requireVerified(w: WebsiteRow) {
  if (!w.verified_at) throw new Error("website_not_verified");
}

const siteLink = (w: { id: string }, tab = "overview") => `/seo/w/${w.id}/${tab}`;

/* ---------------------------- Notifications ---------------------------- */

export async function notify(w: Pick<WebsiteRow, "id" | "org_id" | "name">, severity: "critical" | "warning" | "info", title: string, body: string, link: string) {
  const client = db();
  await client.from("seo_notifications").insert({ org_id: w.org_id, website_id: w.id, severity, title, body, link });
  if (severity !== "critical" || !process.env.RESEND_API_KEY) return;
  const { data: s } = await client.from("seo_website_settings").select("notify_email").eq("website_id", w.id).maybeSingle();
  if (!s?.notify_email) return;
  try {
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
    await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: process.env.EMAIL_FROM || "SmartNexera <onboarding@resend.dev>",
      to: s.notify_email,
      subject: `[${w.name}] ${title}`,
      text: `${body}\n\nOpen: ${site}${link}\n\nSmartNexera AI SEO Manager`,
    });
  } catch (err) {
    console.error("[seo] alert email failed", err);
  }
}

/* ----------------------------- Verification ----------------------------- */

/** Ownership check: a meta tag on the homepage or a DNS TXT record. */
export async function verifyWebsite(id: string): Promise<{ ok: boolean; method?: string; detail: string }> {
  const w = await loadWebsite(id);
  const token = w.verification_token;
  const home = await fetchUrl(w.url, { maxBytes: 1_000_000 });
  const metaOk = new RegExp(`<meta[^>]+name=["']smartnexera-site-verification["'][^>]+content=["']${token}["']|<meta[^>]+content=["']${token}["'][^>]+name=["']smartnexera-site-verification["']`, "i").test(home.body);
  let method: string | null = metaOk ? "meta_tag" : null;
  if (!method) {
    try {
      const records = (await resolveTxt(new URL(w.url).hostname.replace(/^www\./, ""))).map((r) => r.join(""));
      if (records.includes(`smartnexera-site-verification=${token}`)) method = "dns_txt";
    } catch {
      // No TXT records
    }
  }
  if (!method) return { ok: false, detail: home.status === 0 ? `The website could not be reached (${home.error}).` : "The meta tag or DNS TXT record was not found yet." };
  await db().from("seo_websites").update({ verified_at: new Date().toISOString(), verification_method: method }).eq("id", id);
  const tech = home.status === 200 ? detectTechnology(home.body, home.headers) : [];
  if (tech.length) await db().from("seo_websites").update({ detected_technology: tech }).eq("id", id);
  return { ok: true, method, detail: "Ownership verified." };
}

export async function markVerifiedBySearchConsole(id: string) {
  await db().from("seo_websites").update({ verified_at: new Date().toISOString(), verification_method: "search_console" }).eq("id", id).is("verified_at", null);
}

/* ------------------------------- SEO audit ------------------------------- */

export async function runSeoAudit(id: string, trigger: "manual" | "onboarding" | "weekly" | "monthly", userId: string | null, deadlineMs = 200_000) {
  const w = await loadWebsite(id);
  requireVerified(w);
  await recoverInterruptedJobs(new Date(), id);
  const client = db();
  const { data: settings } = await client.from("seo_website_settings").select("crawl_max_pages, crawl_delay_ms").eq("website_id", id).single();
  const { data: audit, error } = await client
    .from("seo_audits")
    .insert({ org_id: w.org_id, website_id: id, trigger, triggered_by: userId })
    .select("id")
    .single();
  if (error || !audit) throw error ?? new Error("audit_insert_failed");
  try {
    const crawl = await crawlSite(w.url, { maxPages: settings?.crawl_max_pages ?? 50, delayMs: settings?.crawl_delay_ms ?? 500, deadline: Date.now() + deadlineMs });
    const { data: mapped } = await client.from("seo_keywords").select("keyword, target_url").eq("website_id", id).not("target_url", "is", null).limit(300);
    const { data: locations } = await client.from("seo_locations").select("name, city, phone, landing_page_url").eq("website_id", id).limit(100);
    const issues = analyzeCrawl(crawl, {
      keywords: mapped ?? [],
      locations: locations ?? [],
      businessName: w.business_name ?? null,
      url: w.url,
      isLocalBusiness: w.is_local_business,
      contactPhone: w.contact_phone,
      primaryLanguage: w.primary_language,
      secondaryLanguages: w.secondary_languages ?? [],
    });
    // Core Web Vitals from the latest PageSpeed run (last 30 days), if any.
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const { data: perf } = await client.from("seo_performance_snapshots").select("url, strategy, scores, lab_metrics, field_metrics, fetched_at").eq("website_id", id).gte("fetched_at", since).order("fetched_at", { ascending: false }).limit(2);
    issues.push(...analyzePerformance(perf ?? []));
    const { score, breakdown } = scoreIssues(issues, crawl.pages.length);
    const pageRows = crawl.pages.map((p) => ({
      org_id: w.org_id,
      website_id: id,
      audit_id: audit.id,
      url: p.url,
      status_code: p.status,
      title: p.data?.title?.slice(0, 500) ?? null,
      meta_description: p.data?.metaDescription?.slice(0, 1000) ?? null,
      h1: p.data?.h1[0]?.slice(0, 500) ?? null,
      canonical: p.data?.canonical ?? null,
      word_count: p.data?.wordCount ?? null,
      noindex: /noindex/i.test(`${p.data?.robotsMeta ?? ""} ${p.xRobots ?? ""}`),
      depth: p.depth,
      inlinks: crawl.inlinks[p.url]?.length ?? 0,
      response_ms: p.ms,
      data: {
        finalUrl: p.finalUrl,
        chain: p.chain,
        h1Count: p.data?.h1.length ?? 0,
        h2: p.data?.h2Count ?? 0,
        images: p.data?.images.length ?? 0,
        imagesNoAlt: p.data?.images.filter((i) => i.alt === null).length ?? 0,
        hreflang: p.data?.hreflang ?? [],
        jsonLd: p.data?.jsonLdTypes ?? [],
        og: p.data?.og ?? null,
        inSitemap: p.inSitemap,
        lang: p.data?.lang ?? null,
        error: p.error ?? null,
      },
    }));
    for (let i = 0; i < pageRows.length; i += 200) await client.from("seo_pages").insert(pageRows.slice(i, i + 200));
    if (issues.length) {
      await client.from("seo_issues").insert(
        issues.map((x) => ({
          org_id: w.org_id, website_id: id, audit_id: audit.id, agent: x.agent, code: x.code, title: x.title, priority: x.priority,
          affected_count: x.count, affected_urls: x.urls, evidence: x.evidence.slice(0, 4000), recommendation: x.recommendation,
        })),
      );
    }
    const summary = {
      counts: issueCounts(issues),
      robots: { found: crawl.robots.found, sitemaps: crawl.robots.sitemaps, crawlDelay: crawl.robots.crawlDelaySec },
      sitemap: { found: crawl.sitemap.found, files: crawl.sitemap.files, urls: crawl.sitemap.urls.length },
      httpToHttps: crawl.httpToHttps,
      blockedByRobots: crawl.blockedByRobots.length,
      externalChecked: crawl.external.length,
      stoppedEarly: crawl.stoppedEarly,
      architecture: architectureSummary(crawl),
      indexablePages: crawl.pages.filter((p) => p.status === 200 && p.data && !/noindex/i.test(p.data.robotsMeta ?? "")).length,
    };
    await client.from("seo_audits").update({ status: "completed", finished_at: new Date().toISOString(), pages_crawled: crawl.pages.length, score, score_breakdown: breakdown, summary }).eq("id", audit.id);
    if (crawl.homepage) {
      const tech = detectTechnology(crawl.homepage.html, new Headers(crawl.homepage.headers));
      if (tech.length) await client.from("seo_websites").update({ detected_technology: tech }).eq("id", id);
    }
    const critical = issues.filter((x) => x.priority === "critical");
    if (critical.length) await notify(w, "critical", `${critical.length} critical SEO issue(s) found`, critical.map((c) => `• ${c.title}: ${c.evidence}`).join("\n").slice(0, 1500), siteLink(w, "audit"));
    return { auditId: audit.id as string, score, pages: crawl.pages.length, issues: issues.length };
  } catch (err) {
    await client.from("seo_audits").update({ status: "failed", finished_at: new Date().toISOString(), error: err instanceof Error ? err.message.slice(0, 500) : "failed" }).eq("id", audit.id);
    throw err;
  }
}

/* ---------------------------- Security audit ---------------------------- */

export async function runSecurityAudit(id: string, trigger: string, quick = false) {
  const w = await loadWebsite(id);
  requireVerified(w);
  await recoverInterruptedJobs(new Date(), id);
  const client = db();
  const { data: audit } = await client.from("seo_security_audits").insert({ org_id: w.org_id, website_id: id, trigger }).select("id").single();
  if (!audit) throw new Error("audit_insert_failed");
  try {
    const result = await auditSecurity(w.url, { quick });
    // Change monitoring: compare with the previous completed audit.
    const { data: prevAudit } = await client.from("seo_security_audits").select("summary").eq("website_id", id).eq("status", "completed").neq("id", audit.id).order("finished_at", { ascending: false }).limit(1).maybeSingle();
    if (result.fingerprint) {
      const changes = compareFingerprints((prevAudit?.summary as { fingerprint?: Fingerprint } | null)?.fingerprint, result.fingerprint);
      result.findings.push(...changes);
      result.score = securityScore(result.findings);
    }
    const { data: open } = await client.from("seo_security_alerts").select("id, code").eq("website_id", id).eq("status", "open");
    const openCodes = new Set((open ?? []).map((a) => a.code));
    const foundCodes = new Set(result.findings.map((f) => f.code));
    // New findings become alerts; open alerts no longer found are resolved (full audits only).
    const fresh = result.findings.filter((f) => !openCodes.has(f.code));
    if (fresh.length) {
      await client.from("seo_security_alerts").insert(fresh.map((f) => ({ org_id: w.org_id, website_id: id, audit_id: audit.id, code: f.code, title: f.title, severity: f.severity, component: f.component, evidence: f.evidence, remediation: f.remediation })));
    }
    if (!quick) {
      const gone = (open ?? []).filter((a) => !foundCodes.has(a.code)).map((a) => a.id);
      if (gone.length) await client.from("seo_security_alerts").update({ status: "resolved", resolved_at: new Date().toISOString() }).in("id", gone);
    }
    await client.from("seo_security_audits").update({
      status: "completed", finished_at: new Date().toISOString(), score: result.score,
      summary: { tls: result.tls, thirdPartyScripts: result.thirdPartyScripts, generator: result.generator, findings: result.findings.length, quick, counts: countSev(result.findings), components: result.components ?? [], fingerprint: result.fingerprint ?? null },
    }).eq("id", audit.id);
    const crit = fresh.filter((f) => f.severity === "critical");
    if (crit.length) {
      // Immediate owner notification (in the app and by email) with a safe, ordered remediation plan.
      await notify(w, "critical", `Critical security alert: ${crit[0].title}`, `Safe remediation plan (nothing is changed automatically):\n${remediationPlan(crit).join("\n")}`.slice(0, 1800), siteLink(w, "security"));
    }
    const high = fresh.filter((f) => f.severity === "high");
    if (high.length) await notify(w, "warning", `Security warning: ${high[0].title}${high.length > 1 ? ` (+${high.length - 1} more)` : ""}`, remediationPlan(high).join("\n").slice(0, 1500), siteLink(w, "security"));
    return { score: result.score, findings: result.findings.length, newAlerts: fresh.length };
  } catch (err) {
    await client.from("seo_security_audits").update({ status: "failed", finished_at: new Date().toISOString(), error: err instanceof Error ? err.message.slice(0, 500) : "failed" }).eq("id", audit.id);
    throw err;
  }
}

function countSev(list: { severity: string }[]) {
  const c: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of list) c[f.severity]++;
  return c;
}

/* ------------------------------ PageSpeed ------------------------------ */

export async function runPerformance(id: string) {
  const w = await loadWebsite(id);
  requireVerified(w);
  const client = db();
  const out = [];
  for (const strategy of ["mobile", "desktop"] as const) {
    try {
      const r = await runPageSpeed(w.url, strategy);
      await client.from("seo_performance_snapshots").insert({ org_id: w.org_id, website_id: id, url: w.url, strategy, scores: r.scores, lab_metrics: r.lab, field_metrics: r.field, audits: r.audits });
      out.push(r);
    } catch (err) {
      await setIntegration(w, "psi", "error", { last_error: err instanceof Error ? err.message.slice(0, 300) : "error" });
      throw err;
    }
  }
  await setIntegration(w, "psi", "connected", { last_sync_at: new Date().toISOString(), last_error: null, property_label: process.env.GOOGLE_PAGESPEED_API_KEY ? "API key" : "No API key (shared quota)" });
  return out;
}

export async function setIntegration(w: Pick<WebsiteRow, "id" | "org_id">, provider: string, status: string, extra: Record<string, unknown> = {}) {
  await db().from("seo_integrations").upsert({ org_id: w.org_id, website_id: w.id, provider, status, ...extra, updated_at: new Date().toISOString() }, { onConflict: "website_id,provider" });
}

/* ---------------------------- Backlink monitoring ---------------------------- */

/**
 * Re-checks tracked backlinks by fetching each linking page once (respecting that site's robots.txt,
 * one request at a time with a pause). Marks links found / lost and records anchor and rel.
 */
export async function checkBacklinks(id: string, deadlineMs = 200_000, limit = 80) {
  const w = await loadWebsite(id);
  const client = db();
  const deadline = Date.now() + deadlineMs;
  const siteHost = new URL(w.url).hostname;
  const { data: links } = await client.from("seo_backlinks").select("id, source_url, target_url, status, anchor").eq("website_id", id).order("last_checked", { ascending: true, nullsFirst: true }).limit(limit);
  const robotsCache = new Map<string, ReturnType<typeof parseRobots>>();
  let found = 0, missing = 0, errors = 0;
  const newlyLost: string[] = [];
  for (const l of links ?? []) {
    if (Date.now() > deadline) break;
    let origin: string;
    try { origin = new URL(l.source_url).origin; } catch { continue; }
    if (!robotsCache.has(origin)) {
      const r = await fetchUrl(`${origin}/robots.txt`, { maxBytes: 200_000 }).catch(() => null);
      robotsCache.set(origin, parseRobots(r?.status === 200 ? r.body : "", BOT_TOKEN, r?.status === 200));
    }
    const now = new Date().toISOString();
    if (!isAllowed(robotsCache.get(origin)!, new URL(l.source_url).pathname)) {
      await client.from("seo_backlinks").update({ check_status: "blocked_by_robots", check_detail: "The linking site's robots.txt does not allow our crawler.", last_checked: now }).eq("id", l.id);
      continue;
    }
    const res = await fetchUrl(l.source_url, { maxBytes: 2_000_000 }).catch(() => null);
    if (!res || res.status !== 200) {
      errors++;
      // A 404/410 linking page means the link is gone; other errors may be temporary.
      const gone = res && (res.status === 404 || res.status === 410);
      await client.from("seo_backlinks").update({
        check_status: gone ? "missing" : "page_error", check_detail: `Linking page returned ${res?.status || res?.error || "no response"}.`, last_checked: now,
        ...(gone && l.status !== "lost" ? { status: "lost", lost_at: now } : {}),
      }).eq("id", l.id);
      if (gone && l.status !== "lost") newlyLost.push(l.source_url);
    } else {
      const page = extractPage(res.body, res.finalUrl);
      const hit = findLinkTo(page.links, siteHost, l.target_url);
      if (hit) {
        found++;
        await client.from("seo_backlinks").update({ status: "active", lost_at: null, check_status: "found", check_detail: null, anchor: hit.anchor || l.anchor, rel: hit.rel, last_checked: now }).eq("id", l.id);
      } else {
        missing++;
        await client.from("seo_backlinks").update({ check_status: "missing", check_detail: "The page no longer links to this website.", last_checked: now, ...(l.status !== "lost" ? { status: "lost", lost_at: now } : {}) }).eq("id", l.id);
        if (l.status !== "lost") newlyLost.push(l.source_url);
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (newlyLost.length) await notify(w, "warning", `${newlyLost.length} backlink(s) lost`, newlyLost.slice(0, 10).join("\n"), siteLink(w, "backlinks"));
  return { checked: (links ?? []).length, found, missing, errors, lost: newlyLost.length };
}

/* ---------------------------- Google sync ---------------------------- */

export async function syncGoogle(id: string, opts: { thresholdPct?: number } = {}) {
  const w = await loadWebsite(id);
  const client = db();
  const { data: ints } = await client.from("seo_integrations").select("provider, property_id, status").eq("website_id", id).in("provider", ["gsc", "ga4"]);
  const gsc = ints?.find((i) => i.provider === "gsc" && i.property_id);
  const ga4 = ints?.find((i) => i.provider === "ga4" && i.property_id);
  if (!gsc && !ga4) {
    const gbp = await syncBusinessProfile(w).catch(() => null);
    return { gsc: false, ga4: false, gbp: Boolean(gbp), alerts: [] as string[] };
  }
  const token = await googleAccessToken(id);
  const alerts: string[] = [];
  const threshold = opts.thresholdPct ?? 30;

  if (gsc) {
    try {
      const snap = await fetchGscSnapshot(token, gsc.property_id!);
      // Google's own index status for key URLs (homepage, sitemap pages without impressions, top pages).
      const { data: lastAudit } = await client.from("seo_audits").select("id").eq("website_id", id).eq("status", "completed").order("finished_at", { ascending: false }).limit(1).maybeSingle();
      const { data: smPages } = lastAudit
        ? await client.from("seo_pages").select("url, data").eq("audit_id", lastAudit.id).eq("status_code", 200).limit(500)
        : { data: [] as { url: string; data: { inSitemap?: boolean } }[] };
      const sitemapPages = (smPages ?? []).filter((p) => (p.data as { inSitemap?: boolean } | null)?.inSitemap).map((p) => p.url);
      const indexStatus = await inspectUrls(token, gsc.property_id!, pickInspectionUrls(w.url, sitemapPages, snap.by_page.map((r) => r.keys[0])));
      const sitemaps = await listGscSitemaps(token, gsc.property_id!).catch(() => []);
      await client.from("seo_gsc_snapshots").insert({ org_id: w.org_id, website_id: id, ...snap, index_status: indexStatus, sitemaps });
      const smErrors = sitemaps.filter((m) => m.errors > 0);
      if (smErrors.length) alerts.push(`Search Console reports errors in ${smErrors.length} sitemap(s): ${smErrors.map((m) => m.path).slice(0, 3).join(", ")}.`);
      const notIndexed = indexStatus.filter((s) => s.verdict && s.verdict !== "PASS");
      if (indexStatus.length && indexStatus[0].verdict && indexStatus[0].verdict !== "PASS") alerts.push(`Google reports the homepage is not indexed (${indexStatus[0].coverage ?? indexStatus[0].verdict}).`);
      else if (notIndexed.length >= 3) alerts.push(`${notIndexed.length} inspected pages are not indexed by Google.`);
      // Measured positions from Search Console become the keyword database's ranking data.
      const now = new Date().toISOString();
      const brands = brandTerms(w);
      const rows = snap.by_query.slice(0, 500).map((r) => ({
        org_id: w.org_id, website_id: id, keyword: r.keys[0].slice(0, 200), position: Math.round(r.position * 100) / 100, clicks: r.clicks, impressions: r.impressions,
        position_source: "Google Search Console (avg. position, last 28 days)", source: "search_console", country: null, language: null, last_updated: now, is_estimate: false,
        intent: guessIntent(r.keys[0], brands),
      }));
      if (rows.length) {
        // Keep manual fields; update measured ones for existing keywords.
        const { data: existing } = await client.from("seo_keywords").select("id, keyword").eq("website_id", id).is("country", null).is("language", null);
        const byKw = new Map((existing ?? []).map((e) => [e.keyword, e.id]));
        const inserts = rows.filter((r) => !byKw.has(r.keyword));
        if (inserts.length) await client.from("seo_keywords").insert(inserts);
        for (const r of rows.filter((x) => byKw.has(x.keyword)).slice(0, 300)) {
          await client.from("seo_keywords").update({ position: r.position, clicks: r.clicks, impressions: r.impressions, position_source: r.position_source, last_updated: now }).eq("id", byKw.get(r.keyword)!);
        }
      }
      // Daily ranking history for tracked keywords (top 50 by impressions).
      const daily = await gscQuery(token, gsc.property_id!, { startDate: snap.end_date, endDate: snap.end_date, dimensions: ["query"], rowLimit: 200, dataState: "final" });
      const tracked = new Set(rows.sort((a, b) => b.impressions - a.impressions).slice(0, 50).map((r) => r.keyword));
      const hist = daily.filter((d) => tracked.has(d.keys[0])).map((d) => ({ org_id: w.org_id, website_id: id, keyword: d.keys[0], date: snap.end_date, position: d.position, clicks: d.clicks, impressions: d.impressions, ctr: d.ctr, source: "search_console" }));
      if (hist.length) await client.from("seo_keyword_rankings").upsert(hist, { onConflict: "website_id,keyword,date,source" });
      await setIntegration(w, "gsc", "connected", { last_sync_at: now, last_error: null });
      const drop = detectDrop(snap.by_date.map((d) => ({ value: d.clicks })), threshold);
      if (drop) alerts.push(`Search clicks fell ${drop.drop}% (last 7 days ${drop.recent} vs previous 7 days ${drop.previous}).`);
    } catch (err) {
      await setIntegration(w, "gsc", "error", { last_error: err instanceof Error ? err.message.slice(0, 300) : "error" });
    }
  }
  if (ga4) {
    try {
      const snap = await fetchGaSnapshot(token, ga4.property_id!);
      await client.from("seo_ga_snapshots").insert({ org_id: w.org_id, website_id: id, ...snap });
      await setIntegration(w, "ga4", "connected", { last_sync_at: new Date().toISOString(), last_error: null });
      const drop = detectDrop(snap.by_date.map((d) => ({ value: Number(d.sessions ?? 0) })), threshold);
      if (drop) alerts.push(`Organic sessions fell ${drop.drop}% (last 7 days ${drop.recent} vs previous 7 days ${drop.previous}).`);
    } catch (err) {
      await setIntegration(w, "ga4", "error", { last_error: err instanceof Error ? err.message.slice(0, 300) : "error" });
    }
  }
  if (alerts.length) await notify(w, "critical", "Search Console or traffic alert", alerts.join("\n"), siteLink(w, "search-console"));
  const gbp = await syncBusinessProfile(w).catch(() => null);
  return { gsc: Boolean(gsc), ga4: Boolean(ga4), gbp: Boolean(gbp), alerts };
}

/* ----------------------- Google Business Profile ----------------------- */

/** Performance and reviews for the selected location, when Google has approved Business Profile API access. */
async function syncBusinessProfile(w: WebsiteRow) {
  const client = db();
  const { data: i } = await client.from("seo_integrations").select("property_id, status").eq("website_id", w.id).eq("provider", "gbp").maybeSingle();
  if (!i?.property_id) return null;
  const [account, location] = i.property_id.split("~");
  try {
    const token = await googleAccessToken(w.id);
    const perf = await fetchGbpPerformance(token, location);
    const reviews = await fetchGbpReviews(token, account, location).catch((e) => ({ error: e instanceof Error ? e.message : "error" }));
    await client.from("seo_provider_snapshots").insert({ org_id: w.org_id, website_id: w.id, provider: "gbp", kind: "business_profile", target: location, data: { ...perf, reviews } });
    await setIntegration(w, "gbp", "connected", { last_sync_at: new Date().toISOString(), last_error: null });
    if ("unanswered" in reviews && reviews.unanswered > 0) await notify(w, "info", `${reviews.unanswered} Google review(s) without a reply`, "Reply to every review personally. Never create or buy fake reviews.", siteLink(w, "local"));
    return perf;
  } catch (err) {
    await setIntegration(w, "gbp", "error", { last_error: err instanceof Error ? err.message.slice(0, 300) : "error" });
    throw err;
  }
}

/* --------------------------- Third-party SEO data --------------------------- */

export async function saveProviderKey(w: Pick<WebsiteRow, "id" | "org_id">, provider: KeyProvider | "github", key: string) {
  const { error } = await db().from("seo_credentials").upsert({ website_id: w.id, org_id: w.org_id, provider, ciphertext: encryptSecret(key), updated_at: new Date().toISOString() }, { onConflict: "website_id,provider" });
  if (error) throw error;
}

export async function deleteProviderKey(id: string, provider: KeyProvider | "github") {
  await db().from("seo_credentials").delete().eq("website_id", id).eq("provider", provider);
}

async function providerKey(id: string, provider: KeyProvider | "github"): Promise<string | null> {
  const { data } = await db().from("seo_credentials").select("ciphertext").eq("website_id", id).eq("provider", provider).maybeSingle();
  return data ? decryptSecret(data.ciphertext) : null;
}

/**
 * Pulls data from each connected provider with the website's own key: Bing traffic, queries and crawl
 * stats; Ahrefs / SEMrush / Moz domain metrics for the website and its competitors (labeled estimates).
 */
export async function syncProviders(id: string, only?: KeyProvider) {
  const w = await loadWebsite(id);
  const client = db();
  const { data: ints } = await client.from("seo_integrations").select("provider, property_id, status").eq("website_id", id).in("provider", ["bing", "ahrefs", "semrush", "moz"]);
  const done: string[] = [];
  const errors: string[] = [];
  for (const i of ints ?? []) {
    const provider = i.provider as KeyProvider;
    if (only && provider !== only) continue;
    if (i.status === "not_connected") continue;
    const key = await providerKey(id, provider);
    if (!key) continue;
    try {
      if (provider === "bing") {
        const data = await fetchBing(key, i.property_id || w.url);
        await client.from("seo_provider_snapshots").insert({ org_id: w.org_id, website_id: id, provider, kind: "webmaster", target: i.property_id || w.url, data });
        if (data.crawl?.latest && (data.crawl.latest.code_5xx ?? 0) + (data.crawl.latest.errors ?? 0) > 0) await notify(w, "warning", "Bing reports crawl errors", `Latest day: ${data.crawl.latest.errors ?? 0} crawl errors, ${data.crawl.latest.code_5xx ?? 0} server errors.`, siteLink(w, "technical"));
      } else {
        const opts = { database: provider === "semrush" ? i.property_id || "us" : undefined };
        const own = await fetchDomainMetrics(provider, key, domainOf(w.url), opts);
        await client.from("seo_provider_snapshots").insert({ org_id: w.org_id, website_id: id, provider, kind: "domain_metrics", target: domainOf(w.url), data: own });
        const { data: comps } = await client.from("seo_competitors").select("id, url").eq("website_id", id).limit(10);
        for (const c of comps ?? []) {
          const m = await fetchDomainMetrics(provider, key, domainOf(c.url), opts).catch(() => null);
          if (!m) continue;
          await client.from("seo_provider_snapshots").insert({ org_id: w.org_id, website_id: id, provider, kind: "domain_metrics", target: domainOf(c.url), data: m });
          await client.from("seo_competitors").update({ metrics: toCompetitorMetrics(m), metrics_source: `${m.source}, ${m.fetched_at.slice(0, 10)} (estimate)`, metrics_updated_at: m.fetched_at }).eq("id", c.id);
        }
      }
      await setIntegration(w, provider, "connected", { last_sync_at: new Date().toISOString(), last_error: null });
      done.push(PROVIDERS[provider].name);
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 300) : "error";
      await setIntegration(w, provider, "error", { last_error: msg });
      errors.push(`${PROVIDERS[provider].name}: ${msg}`);
    }
  }
  return { done, errors };
}

/**
 * Secret scanning and Dependabot alerts from the website's authorized GitHub repository
 * (owner-provided read-only token). Open findings become security alerts; fixed ones are resolved.
 */
export async function syncRepoSecurity(id: string) {
  const w = await loadWebsite(id);
  const client = db();
  const { data: i } = await client.from("seo_integrations").select("property_id, status").eq("website_id", id).eq("provider", "github").maybeSingle();
  const token = i?.property_id ? await providerKey(id, "github") : null;
  if (!i?.property_id || !token) return null;
  try {
    const summary = await fetchRepoAlerts(token, i.property_id);
    await client.from("seo_provider_snapshots").insert({ org_id: w.org_id, website_id: id, provider: "github", kind: "repo_security", target: i.property_id, data: summary });
    const findings = repoFindings(i.property_id, summary);
    const { data: open } = await client.from("seo_security_alerts").select("id, code").eq("website_id", id).eq("status", "open").like("code", "repo_%");
    const openCodes = new Set((open ?? []).map((a) => a.code));
    const fresh = findings.filter((f) => !openCodes.has(f.code));
    if (fresh.length) await client.from("seo_security_alerts").insert(fresh.map((f) => ({ org_id: w.org_id, website_id: id, code: f.code, title: f.title, severity: f.severity, component: f.component, evidence: f.evidence, remediation: f.remediation })));
    const gone = (open ?? []).filter((a) => !findings.some((f) => f.code === a.code)).map((a) => a.id);
    if (gone.length) await client.from("seo_security_alerts").update({ status: "resolved", resolved_at: new Date().toISOString() }).in("id", gone);
    const crit = fresh.filter((f) => f.severity === "critical");
    if (crit.length) await notify(w, "critical", `Critical security alert: ${crit[0].title}`, `Safe remediation plan (nothing is changed automatically):\n${remediationPlan(crit).join("\n")}`.slice(0, 1800), siteLink(w, "security"));
    await setIntegration(w, "github", "connected", { last_sync_at: new Date().toISOString(), last_error: null });
    return summary;
  } catch (err) {
    await setIntegration(w, "github", "error", { last_error: err instanceof Error ? err.message.slice(0, 300) : "error" });
    throw err;
  }
}

/** Stores a Screaming Frog "Internal: All" CSV export as a crawl import with its issues. */
export async function importCrawlExport(id: string, csv: string, fileName: string) {
  const w = await loadWebsite(id);
  const parsed = parseScreamingFrog(csv);
  await db().from("seo_provider_snapshots").insert({ org_id: w.org_id, website_id: id, provider: "screaming_frog", kind: "crawl_import", target: fileName.slice(0, 200), data: parsed });
  await setIntegration(w, "screaming_frog", "connected", { last_sync_at: new Date().toISOString(), last_error: null, property_label: `Last import: ${fileName.slice(0, 120)}` });
  return parsed;
}

/* ---------------------------- Availability ---------------------------- */

export async function checkAvailability(id: string) {
  const w = await loadWebsite(id);
  const r = await fetchUrl(w.url, { method: "GET", maxBytes: 200_000, timeoutMs: 20000 });
  const up = r.status >= 200 && r.status < 400;
  if (!up) await notify(w, "critical", "Website appears to be down", `${w.url} returned ${r.status || r.error} at ${new Date().toISOString()}.`, siteLink(w));
  return { up, status: r.status, ms: r.ms, error: r.error };
}

export { fmtDate };
