import type { CrawlResult, CrawledPage } from "./crawler";
import { blocksEverything } from "./robots";
import type { Agent, Issue, Priority } from "./types";

export type SiteProfile = {
  url: string;
  isLocalBusiness: boolean;
  contactPhone: string | null;
  primaryLanguage: string;
  secondaryLanguages: string[];
};

const TITLE_MAX = 60;
const TITLE_MIN = 15;
const DESC_MAX = 160;
const DESC_MIN = 70;
const THIN_WORDS = 200;
const SLOW_MS = 1500;
const MAX_DEPTH = 3;

const HREFLANG_RE = /^(x-default|[a-z]{2,3}(-[a-z0-9]{2,4})?)$/;

function add(list: Issue[], agent: Agent, code: string, title: string, priority: Priority, urls: string[], evidence: string, recommendation: string) {
  if (!urls.length) return;
  const unique = [...new Set(urls)];
  list.push({ agent, code, title, priority, urls: unique.slice(0, 100), count: unique.length, evidence, recommendation });
}

const sample = (urls: string[], n = 3) => urls.slice(0, n).join(", ") + (urls.length > n ? ` and ${urls.length - n} more` : "");

/** Turns a crawl into prioritized, evidence-backed issues for the specialist agents. */
export function analyzeCrawl(crawl: CrawlResult, site: SiteProfile): Issue[] {
  const issues: Issue[] = [];
  const ok = crawl.pages.filter((p) => p.status >= 200 && p.status < 300 && p.data);
  const indexable = ok.filter((p) => !isNoindex(p));
  const home = crawl.pages[0];

  /* --------------------------- Technical --------------------------- */
  if (!home || home.status === 0 || home.status >= 400) {
    add(issues, "technical", "homepage_unreachable", "Homepage is not reachable", "critical", [site.url],
      `The homepage returned ${home?.status || home?.error || "no response"}.`, "Check hosting, DNS and firewall rules so the homepage returns HTTP 200.");
  }
  if (!crawl.robots.found) {
    add(issues, "technical", "robots_missing", "robots.txt not found", "low", [`${new URL(site.url).origin}/robots.txt`],
      "No robots.txt file was found (all pages are crawlable by default).", "Add a robots.txt that lists your XML sitemap.");
  } else if (blocksEverything(crawl.robots)) {
    add(issues, "technical", "robots_blocks_all", "robots.txt blocks the whole website", "critical", [`${new URL(site.url).origin}/robots.txt`],
      "robots.txt disallows \"/\" for crawlers.", "Remove the site-wide Disallow unless the website should be hidden from search engines. Changing robots.txt requires owner approval.");
  }
  if (!crawl.sitemap.found) {
    add(issues, "technical", "sitemap_missing", "XML sitemap not found", "medium", [site.url],
      `No valid XML sitemap found. Tried: ${crawl.sitemap.errors.slice(0, 3).join("; ") || "/sitemap.xml"}.`,
      "Publish an XML sitemap of indexable pages, reference it in robots.txt and submit it in Search Console.");
  }

  const broken = crawl.pages.filter((p) => p.status >= 400 || (p.status === 0 && p.error !== "redirect_loop"));
  for (const p of broken) {
    const sources = crawl.inlinks[p.url] ?? [];
    add(issues, "technical", p.status >= 500 ? "server_error" : p.status === 0 ? "unreachable_page" : "broken_page",
      p.status >= 500 ? "Server error (5xx)" : p.status === 0 ? "Page could not be fetched" : `Broken page (${p.status})`,
      p.status >= 500 ? "high" : "high", [p.url],
      `${p.url} returned ${p.status || p.error}.${sources.length ? ` Linked from ${sample(sources)}.` : p.inSitemap ? " Listed in the sitemap." : ""}`,
      "Restore the page, or update internal links and the sitemap to point to a working URL (a 301 redirect needs owner approval).");
  }
  mergeByCode(issues);

  const chains = crawl.pages.filter((p) => p.chain.length > 1 && !p.loop);
  add(issues, "technical", "redirect_chain", "Redirect chains", "medium", chains.map((p) => p.url),
    chains.slice(0, 3).map((p) => [...p.chain.map((c) => `${c.url} (${c.status})`), p.finalUrl].join(" → ")).join(" | "),
    "Link directly to the final URL and make each redirect a single hop.");
  const loops = crawl.pages.filter((p) => p.loop);
  add(issues, "technical", "redirect_loop", "Redirect loops", "critical", loops.map((p) => p.url),
    loops.slice(0, 3).map((p) => p.chain.map((c) => c.url).join(" → ")).join(" | "), "Fix the redirect rules so the URL resolves to a page that returns HTTP 200.");
  const internalRedirects = crawl.pages.filter((p) => p.chain.length === 1 && (crawl.inlinks[p.url]?.length ?? 0) > 0);
  add(issues, "technical", "internal_redirect", "Internal links pointing to redirects", "low", internalRedirects.map((p) => p.url),
    `e.g. ${sample(internalRedirects.map((p) => `${p.url} → ${p.finalUrl}`), 2)}`, "Update internal links to the final destination URL.");

  if (crawl.httpToHttps === false) {
    add(issues, "technical", "no_https_redirect", "HTTP does not redirect to HTTPS", "high", [site.url.replace(/^https:/, "http:")],
      "Requesting the http:// homepage did not redirect to https://.", "Add a permanent (301) redirect from HTTP to HTTPS for every URL.");
  }
  if (site.url.startsWith("http://")) {
    add(issues, "technical", "not_https", "Website is not served over HTTPS", "critical", [site.url],
      "The registered URL uses http://.", "Install a TLS certificate and serve every page over HTTPS.");
  }

  add(issues, "technical", "noindex_pages", "Pages set to noindex", "medium", ok.filter(isNoindex).map((p) => p.url),
    "These pages carry a noindex robots meta tag or X-Robots-Tag header, so Google will not index them.",
    "Confirm each one should be hidden from search. Remove noindex from pages that should rank.");

  const canonMissing = indexable.filter((p) => !p.data!.canonical);
  add(issues, "technical", "canonical_missing", "Missing canonical tag", "low", canonMissing.map((p) => p.url),
    `${canonMissing.length} indexable page(s) have no rel=canonical.`, "Add a self-referencing canonical URL to every indexable page.");
  const canonOther = indexable.filter((p) => {
    const c = p.data!.canonical;
    if (!c) return false;
    try {
      return new URL(c, p.finalUrl).toString().replace(/\/$/, "") !== p.finalUrl.replace(/\/$/, "");
    } catch {
      return true;
    }
  });
  add(issues, "technical", "canonical_other", "Canonical points to a different URL", "medium", canonOther.map((p) => p.url),
    canonOther.slice(0, 3).map((p) => `${p.url} → ${p.data!.canonical}`).join(" | "),
    "Check these are intentional duplicates. Otherwise make the canonical self-referencing (canonical changes need owner approval).");

  const dupes = groupBy(indexable, (p) => (p.data!.wordCount > 50 ? p.data!.contentHash : ""));
  const dupUrls = [...dupes.entries()].filter(([k, v]) => k && v.length > 1).flatMap(([, v]) => v.map((p) => p.url));
  add(issues, "technical", "duplicate_content", "Duplicate page content", "high", dupUrls,
    `Pages with identical body text: ${sample(dupUrls, 4)}.`, "Merge duplicates, or set a canonical to the preferred version.");

  const linked = new Set(Object.keys(crawl.inlinks));
  const orphans = crawl.pages.filter((p) => p.inSitemap && p.depth === null && !linked.has(p.url) && p.status === 200);
  add(issues, "technical", "orphan_pages", "Orphan pages (in sitemap, no internal links)", "medium", orphans.map((p) => p.url),
    "These sitemap URLs were not linked from any crawled page.", "Link to them from relevant pages, or remove them from the sitemap if they are obsolete.");

  const sitemapBad = crawl.pages.filter((p) => p.inSitemap && (p.status !== 200 || p.chain.length > 0 || isNoindex(p)));
  add(issues, "technical", "sitemap_bad_urls", "Sitemap lists non-indexable URLs", "medium", sitemapBad.map((p) => p.url),
    sitemapBad.slice(0, 3).map((p) => `${p.url} (${p.chain.length ? "redirects" : isNoindex(p) ? "noindex" : p.status})`).join(", "),
    "Keep only final, indexable, HTTP 200 URLs in the sitemap.");

  const deep = crawl.pages.filter((p) => (p.depth ?? 0) > MAX_DEPTH);
  add(issues, "technical", "deep_pages", `Pages more than ${MAX_DEPTH} clicks from the homepage`, "low", deep.map((p) => p.url),
    "Deep pages are crawled less often.", "Flatten the site architecture with category hubs and internal links.");

  const noViewport = ok.filter((p) => !p.data!.viewport);
  add(issues, "technical", "no_viewport", "Missing mobile viewport", "high", noViewport.map((p) => p.url),
    "No <meta name=\"viewport\"> tag, so the page is not mobile-friendly.", "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">.");

  const slow = ok.filter((p) => p.ms > SLOW_MS);
  add(issues, "performance", "slow_response", "Slow server response", "medium", slow.map((p) => p.url),
    slow.slice(0, 3).map((p) => `${p.url}: ${p.ms} ms`).join(", ") + ` (measured from the crawler, threshold ${SLOW_MS} ms).`,
    "Improve server response time with caching, a CDN and faster hosting. Check PageSpeed Insights for Core Web Vitals.");

  const mixed = ok.filter((p) => p.data!.mixedContent.length);
  add(issues, "technical", "mixed_content", "Mixed content (HTTP resources on HTTPS pages)", "high", mixed.map((p) => p.url),
    `e.g. ${mixed[0]?.data!.mixedContent.slice(0, 2).join(", ") ?? ""}`, "Load every resource over HTTPS.");

  const homeData = ok.find((p) => p.url === home?.url)?.data;
  if (homeData && homeData.jsonLdTypes.length === 0) {
    add(issues, "technical", "no_structured_data", "No structured data on the homepage", "medium", [home.url],
      "No JSON-LD structured data was found.", "Add Organization (or LocalBusiness) and WebSite JSON-LD.");
  }
  const badLd = ok.filter((p) => p.data!.jsonLdErrors > 0);
  add(issues, "technical", "invalid_structured_data", "Invalid JSON-LD", "high", badLd.map((p) => p.url),
    "JSON-LD blocks that could not be parsed.", "Fix the JSON syntax and validate with Google's Rich Results Test.");

  const brokenExt = crawl.external.filter((e) => e.status === 404 || e.status === 410 || (e.status >= 500 && e.status < 600));
  add(issues, "technical", "broken_external_links", "Broken external links", "low", brokenExt.flatMap((e) => e.sources),
    brokenExt.slice(0, 5).map((e) => `${e.url} (${e.status})`).join(", "), "Update or remove links to external pages that no longer exist.");

  if (crawl.blockedByRobots.length) {
    add(issues, "technical", "blocked_by_robots", "Linked pages blocked by robots.txt", "low", crawl.blockedByRobots,
      "These internal URLs were skipped because robots.txt disallows them.", "Confirm they should not be crawled. Do not link to them from important pages if they are private.");
  }

  /* ---------------------------- On-page ---------------------------- */
  add(issues, "onpage", "title_missing", "Missing title tag", "high", indexable.filter((p) => !p.data!.title).map((p) => p.url),
    "The page has no <title>.", "Write a unique, descriptive title of about 50 to 60 characters with the main keyword near the start.");
  const longTitles = indexable.filter((p) => (p.data!.title?.length ?? 0) > TITLE_MAX);
  add(issues, "onpage", "title_long", "Title too long", "low", longTitles.map((p) => p.url),
    longTitles.slice(0, 2).map((p) => `"${p.data!.title}" (${p.data!.title!.length} chars)`).join(" | "), `Keep titles under about ${TITLE_MAX} characters so Google shows them in full.`);
  const shortTitles = indexable.filter((p) => p.data!.title && p.data!.title.length < TITLE_MIN);
  add(issues, "onpage", "title_short", "Title too short", "low", shortTitles.map((p) => p.url),
    shortTitles.slice(0, 2).map((p) => `"${p.data!.title}"`).join(" | "), "Describe the page and its main topic in the title.");
  dupField(issues, indexable, (p) => p.data!.title, "title_duplicate", "Duplicate titles", "medium", "Give every page a unique title.");

  add(issues, "onpage", "description_missing", "Missing meta description", "medium", indexable.filter((p) => !p.data!.metaDescription).map((p) => p.url),
    "No meta description, so Google picks a snippet itself.", "Write a unique 120 to 155 character description that summarizes the page and invites the click.");
  const longDesc = indexable.filter((p) => (p.data!.metaDescription?.length ?? 0) > DESC_MAX);
  add(issues, "onpage", "description_long", "Meta description too long", "low", longDesc.map((p) => p.url),
    `${longDesc.length} page(s) over ${DESC_MAX} characters.`, `Keep descriptions under about ${DESC_MAX} characters.`);
  const shortDesc = indexable.filter((p) => p.data!.metaDescription && p.data!.metaDescription.length < DESC_MIN);
  add(issues, "onpage", "description_short", "Meta description too short", "low", shortDesc.map((p) => p.url),
    `${shortDesc.length} page(s) under ${DESC_MIN} characters.`, "Expand the description with the page's value and a call to action.");
  dupField(issues, indexable, (p) => p.data!.metaDescription, "description_duplicate", "Duplicate meta descriptions", "low", "Write a unique description per page.");

  add(issues, "onpage", "h1_missing", "Missing H1 heading", "medium", indexable.filter((p) => p.data!.h1.length === 0).map((p) => p.url),
    "The page has no H1.", "Add one H1 that states the page's main topic.");
  add(issues, "onpage", "h1_multiple", "Multiple H1 headings", "low", indexable.filter((p) => p.data!.h1.length > 1).map((p) => p.url),
    "More than one H1 on the page.", "Use a single H1 and H2/H3 for sections.");
  const noAlt = ok.filter((p) => p.data!.images.some((i) => i.alt === null));
  add(issues, "onpage", "images_no_alt", "Images without alt text", "medium", noAlt.map((p) => p.url),
    `${noAlt.reduce((n, p) => n + p.data!.images.filter((i) => i.alt === null).length, 0)} image(s) have no alt attribute.`,
    "Describe each meaningful image in its alt text (use alt=\"\" for decorative images).");
  add(issues, "onpage", "og_missing", "Missing Open Graph tags", "low", indexable.filter((p) => !p.data!.og.title || !p.data!.og.image).map((p) => p.url),
    "og:title or og:image is missing, so shares on social networks look plain.", "Add og:title, og:description and og:image.");
  const badUrls = indexable.filter((p) => {
    const u = new URL(p.url);
    return /[A-Z]/.test(u.pathname) || u.pathname.includes("_") || u.pathname.length > 115 || u.search.length > 0;
  });
  add(issues, "onpage", "url_structure", "URL structure could be cleaner", "low", badUrls.map((p) => p.url),
    "URLs with uppercase letters, underscores, query strings or more than 115 characters.",
    "Prefer short, lowercase, hyphenated URLs for new pages. Changing existing URLs needs redirects and owner approval.");
  add(issues, "onpage", "lang_missing", "Missing html lang attribute", "low", ok.filter((p) => !p.data!.lang).map((p) => p.url),
    "The <html> element has no lang attribute.", "Set lang to the page language, e.g. <html lang=\"en\">.");

  /* ---------------------------- Content ---------------------------- */
  const thin = indexable.filter((p) => p.data!.wordCount < THIN_WORDS && p.depth !== 0);
  add(issues, "content", "thin_content", "Thin content", "medium", thin.map((p) => p.url),
    thin.slice(0, 3).map((p) => `${p.url}: ${p.data!.wordCount} words`).join(", "),
    "Expand with genuinely useful information for the reader, or merge with a related page. Word count alone is not a ranking factor.");

  /* ------------------------- International ------------------------- */
  const withHreflang = ok.filter((p) => p.data!.hreflang.length);
  if (withHreflang.length || site.secondaryLanguages.length) {
    if (!withHreflang.length) {
      add(issues, "international", "hreflang_missing", "No hreflang tags on a multilingual website", "medium", [site.url],
        `The website is registered with languages ${[site.primaryLanguage, ...site.secondaryLanguages].join(", ")} but no hreflang links were found.`,
        "Add hreflang alternates (and x-default) linking each language version of a page.");
    }
    const invalid = withHreflang.filter((p) => p.data!.hreflang.some((h) => !HREFLANG_RE.test(h.lang)));
    add(issues, "international", "hreflang_invalid", "Invalid hreflang codes", "medium", invalid.map((p) => p.url),
      invalid.slice(0, 2).map((p) => p.data!.hreflang.filter((h) => !HREFLANG_RE.test(h.lang)).map((h) => h.lang).join(",")).join(" | "),
      "Use ISO 639-1 language codes with optional ISO 3166-1 region, e.g. en, ar-qa, x-default.");
    const noSelf = withHreflang.filter((p) => !p.data!.hreflang.some((h) => h.href.replace(/\/$/, "") === p.finalUrl.replace(/\/$/, "")));
    add(issues, "international", "hreflang_no_self", "hreflang without self-reference", "low", noSelf.map((p) => p.url),
      "The page's hreflang set does not include the page itself.", "Include a self-referencing hreflang entry on every page.");
    const noDefault = withHreflang.filter((p) => !p.data!.hreflang.some((h) => h.lang === "x-default"));
    add(issues, "international", "hreflang_no_default", "hreflang without x-default", "low", noDefault.map((p) => p.url),
      "No x-default alternate.", "Add an x-default alternate for users whose language is not targeted.");
    const byUrl = new Map(ok.map((p) => [p.finalUrl.replace(/\/$/, ""), p]));
    const nonReciprocal = withHreflang.filter((p) =>
      p.data!.hreflang.some((h) => {
        const target = byUrl.get(h.href.replace(/\/$/, ""));
        return target && target !== p && !target.data!.hreflang.some((b) => b.href.replace(/\/$/, "") === p.finalUrl.replace(/\/$/, ""));
      }),
    );
    add(issues, "international", "hreflang_not_reciprocal", "hreflang not reciprocal", "medium", nonReciprocal.map((p) => p.url),
      "A page links to an alternate that does not link back.", "Every alternate must list all the others, including the original page.");
  }

  /* ----------------------------- Local ----------------------------- */
  if (site.isLocalBusiness && homeData) {
    const localTypes = ok.flatMap((p) => p.data!.jsonLdTypes).filter((t) => /LocalBusiness|Store|Restaurant|Dentist|Hotel|MedicalClinic|AutoRepair|ProfessionalService|Organization/i.test(t) && t !== "Organization");
    if (!localTypes.length) {
      add(issues, "local", "local_schema_missing", "No LocalBusiness structured data", "medium", [home.url],
        "No LocalBusiness (or subtype) JSON-LD was found on crawled pages.", "Add LocalBusiness JSON-LD with name, address, phone, opening hours and geo coordinates matching your Google Business Profile.");
    }
    const digits = (site.contactPhone ?? "").replace(/\D/g, "");
    if (digits.length >= 7) {
      const tail = digits.slice(-8);
      const found = ok.some((p) => p.data!.phones.some((ph) => ph.endsWith(tail))) || (crawl.homepage?.html.replace(/\D/g, "").includes(tail) ?? false);
      if (!found) {
        add(issues, "local", "nap_phone_missing", "Business phone not found on the website", "medium", [home.url],
          `The registered phone number (ending ${tail.slice(-4)}) was not found on crawled pages.`, "Show the same name, address and phone (NAP) on the website, Google Business Profile and directories.");
      }
    }
  }

  return issues.sort((a, b) => prio(a.priority) - prio(b.priority) || b.count - a.count);
}

const prio = (p: Priority) => ({ critical: 0, high: 1, medium: 2, low: 3 })[p];

function isNoindex(p: CrawledPage) {
  return /noindex/i.test(p.data?.robotsMeta ?? "") || /noindex/i.test(p.xRobots ?? "");
}

function groupBy<T>(list: T[], key: (t: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    m.set(k, [...(m.get(k) ?? []), x]);
  }
  return m;
}

function dupField(issues: Issue[], pages: CrawledPage[], get: (p: CrawledPage) => string | null, code: string, title: string, priority: Priority, rec: string) {
  const groups = groupBy(pages, (p) => get(p)?.trim().toLowerCase() ?? "");
  const dup = [...groups.entries()].filter(([k, v]) => k && v.length > 1);
  add(issues, "onpage", code, title, priority, dup.flatMap(([, v]) => v.map((p) => p.url)),
    dup.slice(0, 2).map(([k, v]) => `"${k.slice(0, 80)}" on ${v.length} pages`).join(" | "), rec);
}

/** Broken pages are added one by one; merge them into one issue per code. */
function mergeByCode(issues: Issue[]) {
  for (const code of ["broken_page", "server_error", "unreachable_page"]) {
    const group = issues.filter((i) => i.code === code);
    if (group.length < 2) continue;
    const merged: Issue = {
      ...group[0],
      title: code === "broken_page" ? "Broken pages (4xx)" : group[0].title,
      urls: group.flatMap((g) => g.urls).slice(0, 100),
      count: group.reduce((n, g) => n + g.count, 0),
      evidence: group.slice(0, 5).map((g) => g.evidence).join(" "),
    };
    for (const g of group) issues.splice(issues.indexOf(g), 1);
    issues.push(merged);
  }
}

/* ------------------------------ Scoring ------------------------------ */

/**
 * SEO health score (0-100). Documented in docs/SEO_MANAGER.md.
 * This is SmartNexera's own checklist score, not a Google ranking score.
 *
 * Each issue type deducts  base[priority] x (0.5 + 0.5 x share of crawled
 * pages affected), with share = 1 for site-wide issues. Bases: critical 15,
 * high 8, medium 4, low 1.5. The score is 100 minus the total, floored at 0.
 * Category scores apply the same rule to that agent's issues only.
 */
export const SCORE_BASE: Record<Priority, number> = { critical: 15, high: 8, medium: 4, low: 1.5 };
const SITE_WIDE = new Set(["homepage_unreachable", "robots_missing", "robots_blocks_all", "sitemap_missing", "no_https_redirect", "not_https", "no_structured_data", "hreflang_missing", "local_schema_missing", "nap_phone_missing"]);

export function penalty(issue: Issue, pagesCrawled: number) {
  const share = SITE_WIDE.has(issue.code) ? 1 : Math.min(1, issue.count / Math.max(1, pagesCrawled));
  return SCORE_BASE[issue.priority] * (0.5 + 0.5 * share);
}

export function scoreIssues(issues: Issue[], pagesCrawled: number) {
  const total = (list: Issue[]) => Math.max(0, Math.round(100 - list.reduce((n, i) => n + penalty(i, pagesCrawled), 0)));
  const agents = [...new Set(issues.map((i) => i.agent))];
  const breakdown: Record<string, number> = { technical: 100, onpage: 100, content: 100 };
  for (const a of agents) breakdown[a] = total(issues.filter((i) => i.agent === a));
  return { score: total(issues), breakdown };
}

export function issueCounts(issues: Issue[]) {
  const c = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const i of issues) c[i.priority]++;
  return c;
}
