import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DECISION_RULES, SPECIALISTS, specialistBrief } from "./agents";
import { fetchUrl } from "./net";
import { extractPage } from "./html";
import { isAllowed, parseRobots } from "./robots";
import { observe } from "./competitors";
import { BOT_TOKEN } from "./net";
import { gscChanges, movers, type Row as GscRow, type Totals as GscTotals } from "./monitoring";

import { structuredCall } from "./llm";
import { withReason } from "./guardrails";
import { ROADMAP_KEYS, roadmapGaps, templatePrompt } from "./roadmap";
export { aiConfigHint, isAiConfigured, SEO_MODEL } from "./llm";

/* ------------------------- Website data context ------------------------- */

/**
 * Compact snapshot of ONE website's data, read with the caller's own session
 * (Row Level Security applies, so roles only see what they may see).
 */
export async function websiteContext(supabase: SupabaseClient, websiteId: string) {
  const [w, audit, keywords, gsc, ga, competitors, backlinks, alerts, perf, approvals, content] = await Promise.all([
    supabase.from("seo_websites").select("name, url, business_name, category, industry, country, target_locations, primary_language, secondary_languages, products_services, target_customer, target_keywords, technology, detected_technology, cms, is_local_business, verified_at").eq("id", websiteId).single(),
    supabase.from("seo_audits").select("id, score, score_breakdown, summary, pages_crawled, finished_at").eq("website_id", websiteId).eq("status", "completed").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_keywords").select("keyword, intent, search_volume, difficulty, metrics_source, position, clicks, impressions, position_source, target_url, priority, cluster, source, is_estimate, last_updated").eq("website_id", websiteId).order("impressions", { ascending: false, nullsFirst: false }).limit(60),
    supabase.from("seo_gsc_snapshots").select("start_date, end_date, totals, by_query, by_page, by_country, by_device, fetched_at").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_ga_snapshots").select("start_date, end_date, totals, by_landing_page, by_channel, fetched_at").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_competitors").select("name, url, notes, analysis, analyzed_at").eq("website_id", websiteId).limit(10),
    supabase.from("seo_backlinks").select("source_url, target_url, anchor, rel, status, suspicious, source").eq("website_id", websiteId).limit(100),
    supabase.from("seo_security_alerts").select("title, severity, component, evidence, remediation, status").eq("website_id", websiteId).eq("status", "open").limit(30),
    supabase.from("seo_performance_snapshots").select("strategy, scores, lab_metrics, field_metrics, fetched_at").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(2),
    supabase.from("seo_approvals").select("title, change_type, status, created_at").eq("website_id", websiteId).order("created_at", { ascending: false }).limit(15),
    supabase.from("seo_content").select("title, content_type, target_keyword, status").eq("website_id", websiteId).order("updated_at", { ascending: false }).limit(20),
  ]);
  const weekAgo = new Date(Date.now() - 6 * 86_400_000).toISOString();
  const [prevGsc, secAudit, providers, strategy, reports, locations] = await Promise.all([
    gsc.data ? supabase.from("seo_gsc_snapshots").select("start_date, end_date, totals, by_query, by_page").eq("website_id", websiteId).lte("fetched_at", weekAgo).order("fetched_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("seo_security_audits").select("score, finished_at").eq("website_id", websiteId).eq("status", "completed").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_provider_snapshots").select("provider, kind, target, data, fetched_at").eq("website_id", websiteId).order("fetched_at", { ascending: false }).limit(40),
    supabase.from("seo_strategies").select("plan, created_at").eq("website_id", websiteId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_reports").select("kind, period, period_start, period_end, generated_at").eq("website_id", websiteId).order("generated_at", { ascending: false }).limit(5),
    supabase.from("seo_locations").select("name, city, country, service_areas").eq("website_id", websiteId).limit(20),
  ]);
  // Trend: latest vs a snapshot at least a week older (both from this website's Search Console).
  let search_console_trend: unknown = "needs two Search Console snapshots at least a week apart";
  if (gsc.data && prevGsc.data) {
    const cur = gsc.data as unknown as { totals: GscTotals; by_page: GscRow[]; by_query: GscRow[] };
    const prev = prevGsc.data as unknown as { totals: GscTotals; by_page: GscRow[]; by_query: GscRow[]; start_date: string; end_date: string };
    search_console_trend = {
      compared_with: `${prev.start_date}..${prev.end_date}`,
      change_pct: gscChanges({ totals: prev.totals, by_page: prev.by_page ?? [] }, { totals: cur.totals, by_page: cur.by_page ?? [] }, 0).totals,
      query_movers: movers(prev.by_query ?? [], cur.by_query ?? [], "query", { limit: 10 }),
      page_movers: movers(prev.by_page ?? [], cur.by_page ?? [], "page", { limit: 10 }),
    };
  }
  // One latest snapshot per provider/kind/target, data trimmed.
  const seen = new Set<string>();
  const provider_data = (providers.data ?? []).filter((r) => { const k = `${r.provider}:${r.kind}:${r.target ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => ({ ...r, data: JSON.stringify(r.data).slice(0, 4000), note: r.kind === "domain_metrics" ? "third-party estimate" : undefined }));
  const plan = strategy.data?.plan as { summary?: string; months?: unknown[] } | undefined;
  let issues: unknown[] = [];
  if (audit.data) {
    const { data } = await supabase.from("seo_issues").select("agent, title, priority, affected_count, affected_urls, evidence, recommendation, status").eq("audit_id", audit.data.id).order("priority").limit(60);
    issues = (data ?? []).map((i) => ({ ...i, affected_urls: (i.affected_urls as string[]).slice(0, 5) }));
  }
  const trim = <T,>(list: T[] | undefined, n: number) => (list ?? []).slice(0, n);
  return {
    website: w.data,
    data_availability: {
      seo_audit: audit.data ? `completed ${audit.data.finished_at}` : "no audit yet",
      search_console: gsc.data ? `${gsc.data.start_date} to ${gsc.data.end_date} (fetched ${gsc.data.fetched_at})` : "NOT CONNECTED",
      analytics: ga.data ? `${ga.data.start_date} to ${ga.data.end_date} (fetched ${ga.data.fetched_at})` : "NOT CONNECTED",
      pagespeed: perf.data?.length ? `fetched ${perf.data[0].fetched_at}` : "not run yet",
      backlinks: `${backlinks.data?.length ?? 0} links entered, imported or verified by the team; ${provider_data.some((p) => p.kind === "domain_metrics") ? "provider domain metrics in provider_data (estimates)" : "no backlink provider connected"}`,
      keyword_volume_and_difficulty: "not available unless a keyword row shows metrics_source",
      security: alerts.error ? "not visible for your role" : secAudit.data ? `security audit ${secAudit.data.finished_at}, score ${secAudit.data.score}/100 (SmartNexera rule, not Google); see open_security_alerts` : "no security audit yet; see open_security_alerts",
      search_console_trend: typeof search_console_trend === "string" ? search_console_trend : "available",
    },
    seo_audit: audit.data ? { score: audit.data.score, score_note: "SmartNexera checklist score, not a Google score", breakdown: audit.data.score_breakdown, pages_crawled: audit.data.pages_crawled, summary: audit.data.summary, issues } : null,
    keywords: keywords.data ?? [],
    search_console: gsc.data ? { period: `${gsc.data.start_date}..${gsc.data.end_date}`, totals: gsc.data.totals, top_queries: trim(gsc.data.by_query, 40), top_pages: trim(gsc.data.by_page, 25), countries: trim(gsc.data.by_country, 10), devices: gsc.data.by_device } : null,
    analytics_organic: ga.data ? { period: `${ga.data.start_date}..${ga.data.end_date}`, totals: ga.data.totals, top_landing_pages: trim(ga.data.by_landing_page, 25), channels: ga.data.by_channel } : null,
    competitors: competitors.data ?? [],
    backlinks: backlinks.data ?? [],
    open_security_alerts: alerts.data ?? [],
    pagespeed: perf.data ?? [],
    recent_approvals: approvals.data ?? [],
    content: content.data ?? [],
    search_console_trend,
    security_audit: secAudit.data ?? null,
    provider_data,
    locations: locations.data ?? [],
    current_strategy: plan ? { created_at: strategy.data!.created_at, summary: plan.summary, months: plan.months } : null,
    recent_reports: reports.data ?? [],
  };
}

export type WebsiteContext = Awaited<ReturnType<typeof websiteContext>>;

export function managerSystemPrompt(today: string) {
  return `You are the Senior AI SEO Manager of the SmartNexera SEO platform: a senior Google SEO specialist who leads these specialist agents and speaks for them:
${specialistBrief()}

${DECISION_RULES}

Today is ${today}. Reply in the language the user writes in (English, Arabic, Urdu, Hindi or any other); keep URLs, keywords and metric names as they are.

Website isolation: answer only from <website_data>, which belongs to the website the user selected. Never use, recall or guess information about any other website, including earlier chats or general knowledge of "similar sites". The only exception is a <comparison_website_data> block the user explicitly requested; keep it labeled and separate.

Common requests and how to answer them from the data:
- "Why is my website not ranking?": check indexing and technical blockers first (noindex, robots, sitemap, 5xx), then content relevance to the target keywords, Search Console positions, competitors and authority signals. Rankings are never guaranteed.
- "Why is traffic decreasing?": use search_console_trend (query and page movers) and analytics; separate measured facts from possible causes.
- "Find my competitors": you cannot browse the web here. Propose candidates from the saved competitors, Search Console queries, keywords and the business description, label them as candidates to verify, and add one with add_competitor only after the user agrees.
- "Compare two websites": if no <comparison_website_data> is present, ask the user to pick the second website in the "Compare with" menu, or compare with a saved competitor.
- "Prepare a monthly SEO report": summarize the month, and call generate_report when the user wants the downloadable report.
- "What should I do today?": give at most 3-5 actions ranked by impact, each with its evidence. Be concise and practical: lead with the answer, then prioritized actions with their evidence. Use short headings and bullet lists. When data is NOT CONNECTED, say so and explain how to connect it in Settings > Integrations, then give what you can from the data that exists.`;
}

/* --------------------------- Structured calls --------------------------- */

const structured = <T,>(system: string, prompt: string, name: string, schema: Record<string, unknown>, maxTokens = 8000) => structuredCall<T>(system, prompt, name, schema, maxTokens);

const str = { type: "string" };
const arr = (items: Record<string, unknown>) => ({ type: "array", items });
const obj = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
const prio = { type: "string", enum: ["critical", "high", "medium", "low"] };

/* ---------------------------- 90-day strategy ---------------------------- */

export type Strategy = {
  summary: string;
  data_limitations: string[];
  months: { month: number; theme: string; tasks: { title: string; specialist: string; priority: string; effort: string; why: string; evidence: string; template_item?: string }[] }[];
  kpis: { metric: string; baseline: string; source: string }[];
  /** How the standard roadmap was adapted to this website's real condition and industry. */
  adjustments?: { template_item: string; decision: "already_done" | "not_relevant" | "moved" | "expanded"; reason: string }[];
  industry_notes?: string;
  /** Template items the plan did not schedule or explain (computed, not from the AI). */
  uncovered?: string[];
};

export async function generateStrategy(ctx: WebsiteContext): Promise<Strategy> {
  const today = new Date().toISOString().slice(0, 10);
  const plan = await structured<Strategy>(
    managerSystemPrompt(today),
    `Create a personalized 90-day SEO strategy for this website, based only on its data below. Start from this standard roadmap and adjust it to the website's real condition and its industry (${ctx.website?.industry ?? "industry not set"}, ${ctx.website?.country ?? "country not set"}${ctx.website?.is_local_business ? ", local business" : ""}):\n${templatePrompt()}\n\nFor every task, set template_item to the [key] it delivers, or "additional" for extra work the data calls for. For every template item you do not schedule, add an adjustment saying why (already_done with evidence, e.g. Google is already connected; not_relevant, e.g. local SEO for a non-local business; moved to another month). Use "expanded" when the data calls for more than the template. Put the highest-impact work first in each month. 4 to 8 tasks per month. In industry_notes, say what this industry needs (search behavior, seasonality, trust signals, regulations) without inventing data. KPIs must use baselines only from measured data (or "not available").\n\n<website_data>\n${JSON.stringify(ctx).slice(0, 150_000)}\n</website_data>`,
    "seo_strategy",
    obj({
      summary: str,
      data_limitations: arr(str),
      months: arr(obj({ month: { type: "integer" }, theme: str, tasks: arr(obj({ title: str, specialist: { type: "string", enum: SPECIALISTS.map((s) => s.name) }, priority: prio, effort: { type: "string", enum: ["small", "medium", "large"] }, why: str, evidence: str, template_item: { type: "string", enum: [...ROADMAP_KEYS, "additional"] } })) })),
      kpis: arr(obj({ metric: str, baseline: str, source: str })),
      adjustments: arr(obj({ template_item: { type: "string", enum: ROADMAP_KEYS }, decision: { type: "string", enum: ["already_done", "not_relevant", "moved", "expanded"] }, reason: str })),
      industry_notes: str,
    }),
    12000,
  );
  // Rules 5 and 15: tasks need a reason, and each month lists the highest-impact work first.
  const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const out: Strategy = { ...plan, months: (plan.months ?? []).map((m) => ({ ...m, tasks: withReason(m.tasks, "why").sort((a, b) => (rank[a.priority] ?? 4) - (rank[b.priority] ?? 4)) })), adjustments: withReason(plan.adjustments ?? [], "reason") };
  return { ...out, uncovered: roadmapGaps(out) };
}

/* ----------------------------- Content brief ----------------------------- */

export type ContentBrief = {
  title: string;
  search_intent: string;
  primary_keyword: string;
  secondary_keywords: string[];
  seo_title: string;
  meta_description: string;
  outline: { level: "h1" | "h2" | "h3"; text: string }[];
  keyword_placement: string;
  internal_links: { anchor: string; url: string; reason: string }[];
  external_references: { source: string; why: string }[];
  faq: { question: string; answer: string }[];
  schema_suggestions: string[];
  call_to_action: string;
  draft_markdown: string;
  fact_check_notes: string[];
};

/** Extra rules per content type, so each format is useful rather than generic. */
export const CONTENT_TYPE_GUIDE: Record<string, string> = {
  service_page: "Explain who the service is for, the problem it solves, what is included, the process, proof the business actually has (only facts from the website data) and a clear next step.",
  product_description: "Lead with the main benefit, then concrete specifications and use cases from the website data. Concise, scannable. No invented specs, prices or ratings.",
  blog_article: "Answer the reader's question early, then go deeper with examples and practical steps.",
  industry_guide: "Comprehensive and structured: definitions, how it works, options, costs or factors to consider, mistakes to avoid. Cite authoritative sources by name.",
  landing_page: "One goal and one audience. Benefits, objections answered, trust signals that exist, one primary call to action.",
  location_page: "Only write it if the business genuinely serves this location. Include real local details (service area, address or local team if the website data has them, local needs). Never a copy of another location page with the place name swapped; that is a doorway page.",
  faq: "Real questions customers ask, each answered directly in 2-4 sentences first, then detail. Suggest FAQPage schema only if the answers are visible on the page.",
  comparison: "Fair and accurate: compare on clear criteria, state when a competitor option is better for some users, no false or unverifiable claims about competitors.",
  educational: "Teach the concept step by step for beginners, with examples, simple definitions and a summary.",
  other: "Follow the team's notes.",
};

export async function generateContentBrief(ctx: WebsiteContext, input: { contentType: string; topic: string; keyword: string; language: string; notes: string }): Promise<ContentBrief> {
  const content = SPECIALISTS.find((s) => s.id === "content")!;
  const pages = (ctx.search_console?.top_pages ?? []).map((p) => (p as { keys: string[] }).keys[0]).slice(0, 30);
  return structured<ContentBrief>(
    `You are the ${content.name} of the SmartNexera SEO platform. ${content.focus}\nRules: ${content.rules.join(" ")}\n\n${DECISION_RULES}`,
    `Write a content brief AND a full first draft (in ${input.language}) for this website.\nContent type: ${input.contentType}\nFormat rules for this type: ${CONTENT_TYPE_GUIDE[input.contentType] ?? CONTENT_TYPE_GUIDE.other}\nThe draft is Markdown with exactly one H1 (#), H2 (##) sections and H3 (###) sub-sections, a FAQ section, and the call to action at the end. Use the primary keyword in the H1 and the first paragraph, then variants; never stuff keywords.\nTopic: ${input.topic}\nTarget keyword: ${input.keyword || "(choose the best fit from the website data)"}\nNotes from the team: ${input.notes || "none"}\nKnown pages for internal links: ${pages.join(", ") || "use the website URL and audit pages"}\nOnly reference external sources you are confident exist (official bodies, standards, well-known publications) and describe them; do not invent URLs or statistics.\n\n<website_data>\n${JSON.stringify({ website: ctx.website, keywords: ctx.keywords.slice(0, 40), competitors: ctx.competitors, content: ctx.content }).slice(0, 60_000)}\n</website_data>`,
    "content_brief",
    obj({
      title: str, search_intent: { type: "string", enum: ["informational", "commercial", "navigational", "transactional"] }, primary_keyword: str, secondary_keywords: arr(str),
      seo_title: str, meta_description: str, outline: arr(obj({ level: { type: "string", enum: ["h1", "h2", "h3"] }, text: str })), keyword_placement: str,
      internal_links: arr(obj({ anchor: str, url: str, reason: str })), external_references: arr(obj({ source: str, why: str })), faq: arr(obj({ question: str, answer: str })),
      schema_suggestions: arr(str), call_to_action: str, draft_markdown: str, fact_check_notes: arr(str),
    }),
    16000,
  );
}

/* ---------------------------- Keyword ideas ---------------------------- */

export type KeywordIdea = { keyword: string; intent: string; cluster: string; target_url: string; priority: string; why: string };

export async function suggestKeywords(ctx: WebsiteContext, language: string, country: string): Promise<KeywordIdea[]> {
  const kw = SPECIALISTS.find((s) => s.id === "keyword")!;
  const r = await structured<{ ideas: KeywordIdea[] }>(
    `You are the ${kw.name}. ${kw.focus}\nRules: ${kw.rules.join(" ")}\n\n${DECISION_RULES}`,
    `Suggest 25 keyword ideas (language: ${language}, country: ${country || "the website's target country"}) for this website: a mix of high-value head terms and long-tail terms, grouped in clusters, each mapped to an existing or new target URL (use "new page" if none fits). Write the keywords natively in that language and its usual script, the way people in that country actually search (including common transliterations or mixed-language queries if they are typical, e.g. Roman Urdu), not word-for-word translations. Avoid duplicates of existing keywords. Do NOT include search volume or difficulty: they are not measured.\n\n<website_data>\n${JSON.stringify({ website: ctx.website, keywords: ctx.keywords, search_console: ctx.search_console, competitors: ctx.competitors }).slice(0, 80_000)}\n</website_data>`,
    "keyword_ideas",
    obj({ ideas: arr(obj({ keyword: str, intent: { type: "string", enum: ["informational", "commercial", "navigational", "transactional"] }, cluster: str, target_url: str, priority: prio, why: str })) }),
  );
  return withReason(r.ideas, "why");
}

/* ----------------------- On-page recommendations ----------------------- */

export type PageSuggestion = { change_type: "meta_title" | "meta_description" | "heading"; before: string; after: string; reason: string };

export async function suggestPageChanges(ctx: WebsiteContext, page: { url: string; title: string | null; meta_description: string | null; h1: string | null; word_count: number | null }): Promise<PageSuggestion[]> {
  const op = SPECIALISTS.find((s) => s.id === "onpage")!;
  const r = await structured<{ suggestions: PageSuggestion[] }>(
    `You are the ${op.name}. ${op.focus}\nRules: ${op.rules.join(" ")}\n\n${DECISION_RULES}`,
    `Recommend improved SEO title, meta description and H1 for this page, only where a change is worthwhile. Titles about 50-60 characters, descriptions 120-155, in the page's language. Use keywords this page actually earns impressions for (from Search Console) or the website's target keywords. Explain why each change matters.\n\n<page>${JSON.stringify(page)}</page>\n<website_data>${JSON.stringify({ website: ctx.website, keywords: ctx.keywords.filter((k) => !k.target_url || k.target_url === page.url).slice(0, 30), search_console_pages: ctx.search_console?.top_pages }).slice(0, 40_000)}</website_data>`,
    "page_suggestions",
    obj({ suggestions: arr(obj({ change_type: { type: "string", enum: ["meta_title", "meta_description", "heading"] }, before: str, after: str, reason: str })) }),
  );
  return withReason(r.suggestions, "reason");
}

/* -------------------------- Competitor analysis -------------------------- */

/** Reads one public homepage, its robots.txt and sitemap (respecting robots.txt). */
export async function observeSite(url: string) {
  const origin = new URL(url).origin;
  const robotsRes = await fetchUrl(`${origin}/robots.txt`, { maxBytes: 200_000 });
  const robots = parseRobots(robotsRes.status === 200 ? robotsRes.body : "", BOT_TOKEN, robotsRes.status === 200);
  if (!isAllowed(robots, new URL(url).pathname || "/")) return { blocked: true as const, observed: null, sitemapPaths: [] as string[] };
  const home = await fetchUrl(url, { maxBytes: 2_000_000 });
  const page = home.status === 200 ? extractPage(home.body, home.finalUrl) : null;
  const sm = await fetchUrl(robots.sitemaps[0] ?? `${origin}/sitemap.xml`, { maxBytes: 5_000_000 });
  const isSitemap = sm.status === 200 && /<(urlset|sitemapindex)[\s>]/i.test(sm.body);
  const sitemapPaths = isSitemap
    ? [...sm.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => { try { return decodeURIComponent(new URL(m[1]).pathname); } catch { return ""; } }).filter((p) => p.length > 1 && !/\.xml$/i.test(p)).slice(0, 300)
    : [];
  const observed = observe(page, home, { robotsFound: robots.found, sitemapEntries: isSitemap ? (sm.body.match(/<loc>/g) ?? []).length : null, sitemapPaths });
  return { blocked: false as const, observed, sitemapPaths };
}

/** Compares the client's homepage and a competitor's, both observed the same way, plus provider metrics if recorded. */
export async function analyzeCompetitor(ctx: WebsiteContext, competitor: { name: string; url: string; metrics?: unknown; metrics_source?: string | null }) {
  const them = await observeSite(competitor.url);
  if (them.blocked) {
    return { observed: null, observed_self: null, comparison: "The competitor's robots.txt does not allow crawling this page, so it was not fetched.", opportunities: [], keyword_gaps: [], fetched_at: new Date().toISOString() };
  }
  const us = ctx.website?.url ? await observeSite(ctx.website.url).catch(() => null) : null;
  const observed = { ...them.observed, sitemap_paths: them.sitemapPaths };
  const observedSelf = us && !us.blocked ? us.observed : null;
  const providerMetrics = competitor.metrics && competitor.metrics_source ? { source: competitor.metrics_source, note: "third-party estimates entered by the team", ...(competitor.metrics as object) } : null;
  const comp = SPECIALISTS.find((s) => s.id === "competitor")!;
  const r = await structured<{ comparison: string; opportunities: { title: string; priority: string; why: string }[]; keyword_gaps: { keyword: string; intent: string; evidence: string; priority: string }[] }>(
    `You are the ${comp.name}. ${comp.focus}\nRules: ${comp.rules.join(" ")}\n\n${DECISION_RULES}`,
    `Compare our website with this competitor using only the observed facts: both homepages were measured the same way just now (content depth, headings, schema incl. local and FAQ, technical basics, security headers, site sections from the sitemap). Cover content quality, website structure, technical SEO, local SEO signals and content gaps. Traffic, rankings, backlinks and authority are only known if provider metrics are shown, and those are third-party estimates: say so. Focus on where we can give more useful information and a better search experience than the competitor. Identify differentiated content and SEO opportunities for us. Also list keyword gaps: topics the competitor clearly targets (from its title, headings or sitemap page paths) that are missing from our keyword list. Quote the evidence (e.g. the competitor URL path). Never give search volume or difficulty.\n<competitor name="${competitor.name}" url="${competitor.url}">${JSON.stringify({ observed, provider_metrics: providerMetrics })}</competitor>\n<our_website>${JSON.stringify({ observed: observedSelf, website: ctx.website, audit: ctx.seo_audit && { score: ctx.seo_audit.score, issues: ctx.seo_audit.issues.slice(0, 20) }, keywords: ctx.keywords.slice(0, 30) }).slice(0, 40_000)}</our_website>`,
    "competitor_comparison",
    obj({ comparison: str, opportunities: arr(obj({ title: str, priority: prio, why: str })), keyword_gaps: arr(obj({ keyword: str, intent: { type: "string", enum: ["informational", "commercial", "navigational", "transactional"] }, evidence: str, priority: prio })) }),
  );
  return { observed, observed_self: observedSelf, ...r, fetched_at: new Date().toISOString() };
}

/* ------------------------- Link-building opportunities ------------------------- */

export const LINK_KINDS = ["industry_site", "broken_link", "digital_pr", "directory", "unlinked_mention", "resource_page", "other"] as const;
export type LinkOpportunity = { kind: (typeof LINK_KINDS)[number]; title: string; target: string; why: string; approach: string; priority: string };

/** Legitimate link-building ideas. Never paid links, PBNs, schemes or exchanges. Outreach always goes to Approvals. */
export async function suggestLinkOpportunities(ctx: WebsiteContext, profile: unknown, referringDomains: string[]): Promise<LinkOpportunity[]> {
  const off = SPECIALISTS.find((s) => s.id === "offpage")!;
  const r = await structured<{ opportunities: LinkOpportunity[] }>(
    `You are the ${off.name}. ${off.focus}\nRules: ${off.rules.join(" ")}\n\n${DECISION_RULES}`,
    `Suggest 12-15 legitimate link-building opportunities for this website: relevant industry websites and associations, broken-link opportunities (what kind of resource pages in this niche often have dead links and what page of ours could replace them), digital PR angles based on real things the business does or knows, relevant business directories for its country and industry, unlinked brand mentions to look for, and resource pages. For each give the target (a well-known organization or directory you are confident exists, or a clear description of the type of site; never invent URLs), why it is relevant, and a respectful outreach approach. Skip domains that already link to us. Never suggest buying links, private blog networks, link exchanges, automated outreach or anything manipulative. All outreach will be reviewed by a person.\n\n<website_data>${JSON.stringify({ website: ctx.website, competitors: ctx.competitors, content: ctx.content, keywords: ctx.keywords.slice(0, 20) }).slice(0, 40_000)}</website_data>\n<backlink_profile>${JSON.stringify({ profile, already_linking_domains: referringDomains.slice(0, 200) })}</backlink_profile>`,
    "link_opportunities",
    obj({ opportunities: arr(obj({ kind: { type: "string", enum: [...LINK_KINDS] }, title: str, target: str, why: str, approach: str, priority: prio })) }),
  );
  return withReason(r.opportunities, "why");
}
