import type { CrawlResult, CrawledPage } from "./crawler";
import { blocksEverything } from "./robots";
import type { Agent, Issue, Priority } from "./types";
import { samePhone, sameText } from "./local";
import { scriptFor, urlPattern, wrongScript } from "./international";

export type SiteProfile = {
  url: string;
  isLocalBusiness: boolean;
  contactPhone: string | null;
  primaryLanguage: string;
  secondaryLanguages: string[];
  /** Keywords mapped to a page (target URL), for keyword placement checks. */
  keywords?: { keyword: string; target_url: string | null }[];
  /** Registered business locations (Local SEO). */
  locations?: { name: string; city: string | null; phone: string | null; landing_page_url: string | null }[];
  businessName?: string | null;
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

  /* ------------------- Crawl budget and architecture ------------------- */
  // Parameter URLs (sorting, filters, tracking) multiply crawlable URLs without new content.
  const paramUrls = crawl.pages.filter((p) => { try { return new URL(p.url).search.length > 1; } catch { return false; } });
  if (paramUrls.length >= 3) {
    add(issues, "technical", "parameter_urls", "Crawlable URLs with query parameters", paramUrls.length >= Math.max(10, crawl.pages.length * 0.2) ? "medium" : "low", paramUrls.map((p) => p.url),
      `${paramUrls.length} of ${crawl.pages.length} crawled URLs carry query parameters, e.g. ${sample(paramUrls.map((p) => p.url), 2)}.`,
      "Link to clean URLs, set canonicals on parameter variants to the clean URL, and keep filter or tracking parameters out of internal links.");
  }
  // Crawl waste: share of crawled URLs that cannot rank (errors, redirects, noindex, duplicates).
  // Every copy after the first in each duplicate group is wasted crawling.
  const dupSet = new Set([...dupes.entries()].filter(([k, v]) => k && v.length > 1).flatMap(([, v]) => v.slice(1).map((p) => p.url)));
  const wasted = crawl.pages.filter((p) => p.status !== 200 || p.chain.length > 0 || isNoindex(p) || dupSet.has(p.url));
  const wasteShare = crawl.pages.length ? wasted.length / crawl.pages.length : 0;
  if (crawl.pages.length >= 5 && wasteShare >= 0.2) {
    add(issues, "technical", "crawl_budget_waste", "Crawl budget spent on non-indexable URLs", wasteShare >= 0.4 ? "high" : "medium", wasted.map((p) => p.url),
      `${Math.round(wasteShare * 100)}% of crawled URLs (${wasted.length} of ${crawl.pages.length}) return errors, redirect, are noindex or duplicate another page.`,
      "Fix broken links, link straight to final URLs, remove noindex and duplicate URLs from internal links and the sitemap, so crawlers spend their time on pages that can rank.");
  }
  if ((crawl.robots.crawlDelaySec ?? 0) >= 10) {
    add(issues, "technical", "high_crawl_delay", "Very high Crawl-delay in robots.txt", "low", [`${new URL(site.url).origin}/robots.txt`],
      `robots.txt sets Crawl-delay: ${crawl.robots.crawlDelaySec}. Google ignores it, but Bing and others crawl far fewer pages.`,
      "Lower or remove Crawl-delay unless the server truly cannot handle crawlers.");
  }
  // Weakly linked pages: indexable pages reached through a single internal link.
  const weak = indexable.filter((p) => p.depth !== 0 && p.depth !== null && (crawl.inlinks[p.url]?.length ?? 0) === 1);
  if (indexable.length >= 5) {
    add(issues, "technical", "weak_internal_links", "Pages with only one internal link", "low", weak.map((p) => p.url),
      `${weak.length} indexable page(s) are linked from just one page, so they get little internal authority.`,
      "Link to important pages from related content, category hubs and navigation.");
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

  // Heading structure
  const noSubheads = indexable.filter((p) => p.data!.wordCount >= 600 && p.data!.h2Count === 0);
  add(issues, "onpage", "no_subheadings", "Long pages without H2 subheadings", "low", noSubheads.map((p) => p.url),
    `${noSubheads.length} page(s) with 600+ words have no H2, so readers and search engines cannot see the sections.`,
    "Break the content into sections with descriptive H2 and H3 headings that use related terms naturally.");
  add(issues, "onpage", "heading_order", "Heading levels skipped", "low", indexable.filter((p) => p.data!.headingSkip).map((p) => p.url),
    "An H3 appears before any H2 on the page.", "Use headings in order: one H1, then H2 sections, then H3 sub-sections.");

  // Image optimization (format, dimensions, lazy loading). File sizes come from PageSpeed Insights.
  const legacy = ok.filter((p) => p.data!.images.filter((i) => i.src && !i.modern).length >= 3);
  add(issues, "onpage", "images_legacy_format", "Images in older formats (JPEG/PNG/GIF)", "low", legacy.map((p) => p.url),
    `${legacy.reduce((n, p) => n + p.data!.images.filter((i) => i.src && !i.modern).length, 0)} image(s) are not served as WebP or AVIF.`,
    "Serve WebP or AVIF versions (or use an image CDN), compressed and sized for the display size.");
  const unsized = ok.filter((p) => p.data!.images.some((i) => i.src && !i.sized));
  add(issues, "onpage", "images_no_dimensions", "Images without width and height", "low", unsized.map((p) => p.url),
    `${unsized.reduce((n, p) => n + p.data!.images.filter((i) => i.src && !i.sized).length, 0)} image(s) lack width/height, which causes layout shift (CLS).`,
    "Set width and height attributes (or CSS aspect-ratio) on every image.");
  const noLazy = ok.filter((p) => p.data!.images.length >= 6 && !p.data!.images.slice(3).some((i) => i.lazy));
  add(issues, "onpage", "images_not_lazy", "Below-the-fold images load eagerly", "low", noLazy.map((p) => p.url),
    "Pages with 6+ images and no loading=\"lazy\" on later images.", "Add loading=\"lazy\" to images below the fold (never to the main above-the-fold image).");

  // Internal and external linking
  const deadEnds = indexable.filter((p) => !p.data!.links.some((l) => l.internal));
  add(issues, "onpage", "no_internal_links", "Pages with no internal links", "medium", deadEnds.map((p) => p.url),
    "These pages link to no other page on the website, so visitors and crawlers hit a dead end.", "Add links to related pages, services and the next step (contact, pricing).");
  const GENERIC = /^(click here|here|read more|more|learn more|this|link|details|continue|اضغط هنا|المزيد|اقرأ المزيد|هنا|مزید)$/i;
  const generic = indexable.filter((p) => p.data!.links.filter((l) => l.internal && GENERIC.test(l.anchor.trim())).length >= 2);
  add(issues, "onpage", "generic_anchors", "Generic link text (\"click here\", \"read more\")", "low", generic.map((p) => p.url),
    "Internal links whose text does not describe the target page.", "Use descriptive anchor text that names the target page's topic.");
  const tooManyExt = indexable.filter((p) => p.data!.links.filter((l) => !l.internal).length > 100);
  add(issues, "onpage", "many_external_links", "Very many external links", "low", tooManyExt.map((p) => p.url),
    "Pages with more than 100 outbound links.", "Keep external links to useful, trustworthy sources; mark paid or user-generated links with rel=\"sponsored\" or \"ugc\".");

  // Breadcrumbs on deeper pages
  const noCrumbs = indexable.filter((p) => (p.depth ?? 0) >= 2 && !p.data!.breadcrumb);
  add(issues, "onpage", "breadcrumbs_missing", "No breadcrumbs on deeper pages", "low", noCrumbs.map((p) => p.url),
    "Pages two or more clicks deep have no breadcrumb navigation or BreadcrumbList schema.", "Add visible breadcrumbs with BreadcrumbList JSON-LD so Google can show the path in results.");

  // Readability (sentence length; language-neutral)
  const hard = indexable.filter((p) => p.data!.wordCount >= 300 && (p.data!.avgSentenceWords ?? 0) > 25);
  add(issues, "content", "long_sentences", "Hard-to-read text (long sentences)", "low", hard.map((p) => p.url),
    hard.slice(0, 3).map((p) => `${p.url}: ${p.data!.avgSentenceWords} words per sentence on average`).join(", "),
    "Aim for about 15-20 words per sentence, short paragraphs and lists.");

  // Keyword placement for keywords mapped to a page
  const pathOf = (u: string) => { try { return new URL(u, site.url).pathname.replace(/\/$/, "") || "/"; } catch { return ""; } };
  const byPath = new Map(indexable.map((p) => [pathOf(p.finalUrl), p]));
  const misses: { url: string; text: string }[] = [];
  for (const k of site.keywords ?? []) {
    if (!k.target_url) continue;
    const pg = byPath.get(pathOf(k.target_url));
    if (!pg) continue;
    const kw = k.keyword.toLowerCase();
    const where = [
      ["title", pg.data!.title], ["H1", pg.data!.h1.join(" ")], ["meta description", pg.data!.metaDescription], ["first 100 words", pg.data!.intro],
    ].filter(([, v]) => !(v ?? "").toLowerCase().includes(kw)).map(([n]) => n);
    if (where.length >= 2) misses.push({ url: pg.url, text: `"${k.keyword}" missing from ${where.join(", ")} of ${pg.url}` });
  }
  add(issues, "onpage", "keyword_placement", "Target keyword missing from key places", "medium", misses.map((m) => m.url),
    misses.slice(0, 3).map((m) => m.text).join(" | "),
    "Use the page's target keyword (or a close variant) naturally in the title, H1, meta description and opening paragraph. Do not stuff keywords.");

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

    // International URL structure
    const patterns = new Map<string, string[]>();
    for (const p of withHreflang) for (const h of p.data!.hreflang) {
      if (h.lang === "x-default" || h.lang.split("-")[0] === site.primaryLanguage.split("-")[0]) continue;
      const pt = urlPattern(h.href, h.lang, site.url);
      patterns.set(pt, [...(patterns.get(pt) ?? []), p.url]);
    }
    if (patterns.has("parameter")) {
      add(issues, "international", "language_parameter_urls", "Language versions use URL parameters", "low", patterns.get("parameter")!,
        "Some language versions are addressed with ?lang= style parameters.", "Prefer subdirectories (/ar/), subdomains or country domains; parameters are harder for users and search engines. Changing URLs needs redirects and approval.");
    }
    const structural = [...patterns.keys()].filter((k) => ["subdirectory", "subdomain", "cctld", "parameter"].includes(k));
    if (structural.length > 1) {
      add(issues, "international", "mixed_url_structure", "Mixed international URL structures", "low", [...new Set(structural.flatMap((k) => patterns.get(k)!))],
        `Language versions use several patterns: ${structural.join(", ")}.`, "Use one consistent structure for all language versions.");
    }
    // Cross-language canonicals cancel hreflang
    const crossCanon = withHreflang.filter((p) => {
      const c = p.data!.canonical;
      if (!c) return false;
      const resolved = (() => { try { return new URL(c, p.finalUrl).toString().replace(/\/$/, ""); } catch { return ""; } })();
      const self = p.finalUrl.replace(/\/$/, "");
      return resolved !== self && p.data!.hreflang.some((h) => h.href.replace(/\/$/, "") === resolved);
    });
    add(issues, "international", "canonical_cross_language", "Canonical points to another language version", "high", crossCanon.map((p) => p.url),
      "These pages set their canonical to a different language alternate, so Google may drop them from results.", "Each language version must have a self-referencing canonical, with hreflang linking the versions.");
  }

  // Language-specific metadata and untranslated pages (work with or without hreflang)
  const langOf = (p: CrawledPage) => p.data!.lang || site.primaryLanguage;
  const metaWrong = indexable.filter((p) => scriptFor(langOf(p)) && (wrongScript(p.data!.title, langOf(p)) || wrongScript(p.data!.metaDescription, langOf(p))));
  add(issues, "international", "metadata_language_mismatch", "Title or description not in the page's language", "medium", metaWrong.map((p) => p.url),
    metaWrong.slice(0, 3).map((p) => `${p.url} (lang ${langOf(p)}): "${(p.data!.title ?? "").slice(0, 50)}"`).join(" | "),
    "Write the SEO title and meta description in the same language as the page, using keywords people search for in that language.");
  const bodyWrong = indexable.filter((p) => p.data!.lang && p.data!.wordCount >= 80 && wrongScript(p.data!.intro, p.data!.lang));
  add(issues, "international", "lang_attribute_mismatch", "html lang does not match the page text", "medium", bodyWrong.map((p) => p.url),
    bodyWrong.slice(0, 3).map((p) => `${p.url} declares lang="${p.data!.lang}"`).join(", "), "Set the html lang attribute to the language the page is actually written in.");
  if (site.secondaryLanguages.length) {
    const byHash = groupBy(indexable.filter((p) => p.data!.wordCount > 50), (p) => p.data!.contentHash);
    const untranslated = [...byHash.values()].filter((g) => g.length > 1 && new Set(g.map(langOf)).size > 1).flatMap((g) => g.map((p) => p.url));
    add(issues, "international", "untranslated_duplicates", "Language versions with identical (untranslated) content", "high", untranslated,
      `Pages declared in different languages have the same body text: ${sample(untranslated, 4)}.`, "Translate and localize the content, or remove the language version until it is ready. Identical pages in different language folders are duplicate content.");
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
    // NAP in structured data must match the registered details.
    const knownPhones = [site.contactPhone, ...(site.locations ?? []).map((l) => l.phone)].filter((p): p is string => Boolean(p));
    const schemaMismatch = ok.filter((p) => p.data!.localBusiness.some((e) => (e.telephone && knownPhones.length && !knownPhones.some((k) => samePhone(k, e.telephone))) || (e.name && site.businessName && !sameText(site.businessName, e.name) && !(site.locations ?? []).some((l) => sameText(l.name, e.name)))));
    add(issues, "local", "nap_schema_mismatch", "Structured data NAP differs from your business details", "high", schemaMismatch.map((p) => p.url),
      schemaMismatch.slice(0, 2).map((p) => p.data!.localBusiness.map((e) => `${p.url}: ${e.name ?? "?"} · ${e.telephone ?? "no phone"}`).join("; ")).join(" | "),
      "Make the name and phone in LocalBusiness JSON-LD identical to the website, Google Business Profile and directories.");
    const sitePhones = [...new Set(ok.flatMap((p) => p.data!.phones))].filter((ph) => ph.length >= 7);
    const unknown = knownPhones.length ? sitePhones.filter((ph) => !knownPhones.some((k) => samePhone(k, ph))) : [];
    if (unknown.length) {
      add(issues, "local", "nap_phone_inconsistent", "Phone numbers on the website that are not in your business details", "low", ok.filter((p) => p.data!.phones.some((ph) => unknown.includes(ph))).map((p) => p.url),
        `Numbers ending ${unknown.slice(0, 3).map((u) => u.slice(-4)).join(", ")} are linked but not registered for this website or its locations.`,
        "Use one main number per location everywhere, or add the extra locations in Local SEO so they are checked.");
    }
    // A landing page for every location
    const pathOf = (u: string) => { try { return new URL(u, site.url).pathname.replace(/\/$/, "") || "/"; } catch { return ""; } };
    const crawled = new Map(crawl.pages.map((p) => [pathOf(p.finalUrl), p]));
    for (const loc of site.locations ?? []) {
      if (!loc.landing_page_url) {
        add(issues, "local", `location_page_missing:${loc.name}`, `No landing page set for ${loc.name}`, "medium", [site.url],
          `The location "${loc.name}"${loc.city ? ` (${loc.city})` : ""} has no landing page URL.`, "Create a genuinely useful page for this location (address, map, hours, local team, services offered there), or link the existing page in Local SEO. Avoid near-duplicate city pages.");
        continue;
      }
      const pg = crawled.get(pathOf(loc.landing_page_url));
      if (!pg) continue; // not crawled within the page limit
      const where = `${pg.data?.title ?? ""} ${pg.data?.h1.join(" ") ?? ""}`.toLowerCase();
      const problems = [
        pg.status !== 200 ? `returns ${pg.status || pg.error}` : null,
        pg.status === 200 && loc.city && !where.includes(loc.city.toLowerCase()) ? `does not mention ${loc.city} in its title or H1` : null,
        pg.status === 200 && loc.phone && !pg.data?.phones.some((ph) => samePhone(ph, loc.phone)) && !pg.data?.localBusiness.some((e) => samePhone(e.telephone, loc.phone)) ? "does not show the location's phone" : null,
      ].filter(Boolean);
      if (problems.length) add(issues, "local", `location_page:${loc.name}`, `Location page for ${loc.name} needs work`, pg.status !== 200 ? "high" : "medium", [pg.url], `${pg.url} ${problems.join(", ")}.`, "Show the city, the location's NAP, opening hours and a map on its page, with LocalBusiness JSON-LD for that location.");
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

/** Site architecture overview: click depth distribution and the most linked pages. */
export function architectureSummary(crawl: CrawlResult) {
  const depth: Record<string, number> = {};
  for (const p of crawl.pages) {
    if (p.status !== 200) continue;
    const k = p.depth === null ? "sitemap only" : p.depth >= 4 ? "4+" : String(p.depth);
    depth[k] = (depth[k] ?? 0) + 1;
  }
  const topLinked = Object.entries(crawl.inlinks)
    .map(([url, src]) => ({ url, inlinks: new Set(src).size }))
    .sort((a, b) => b.inlinks - a.inlinks)
    .slice(0, 10);
  const params = crawl.pages.filter((p) => { try { return new URL(p.url).search.length > 1; } catch { return false; } }).length;
  return { depth, topLinked, parameterUrls: params };
}

type PerfSnapshot = { url: string; strategy: string; scores: Record<string, number | null>; lab_metrics: Record<string, number | null>; field_metrics: Record<string, { p75: number | null; category: string | null }> | null };

const CWV: { key: "lcp_ms" | "inp_ms" | "cls"; name: string; good: number; poor: number; unit: string; fix: string }[] = [
  { key: "lcp_ms", name: "Largest Contentful Paint", good: 2500, poor: 4000, unit: " ms", fix: "Compress and properly size the main image, preload it, use a CDN and cut render-blocking CSS and JavaScript." },
  { key: "inp_ms", name: "Interaction to Next Paint", good: 200, poor: 500, unit: " ms", fix: "Break up long JavaScript tasks, defer third-party scripts and reduce work done on clicks and taps." },
  { key: "cls", name: "Cumulative Layout Shift", good: 0.1, poor: 0.25, unit: "", fix: "Set width and height on images and embeds, reserve space for ads and banners, and avoid inserting content above existing content." },
];

/** Core Web Vitals issues from PageSpeed Insights snapshots. Real-user (CrUX) data wins over lab data. */
export function analyzePerformance(snaps: PerfSnapshot[]): Issue[] {
  const issues: Issue[] = [];
  for (const m of CWV) {
    const bad: { snap: PerfSnapshot; value: number; source: string }[] = [];
    for (const s of snaps) {
      const field = s.field_metrics?.[m.key]?.p75 ?? null;
      const lab = m.key === "inp_ms" ? null : s.lab_metrics?.[m.key] ?? null;
      const value = field ?? lab;
      if (value !== null && value > m.good) bad.push({ snap: s, value, source: field !== null ? "real users, p75" : "lab test" });
    }
    if (!bad.length) continue;
    const poor = bad.some((b) => b.value > m.poor && b.source.startsWith("real"));
    const anyPoor = bad.some((b) => b.value > m.poor);
    add(issues, "performance", `cwv_${m.key.replace("_ms", "")}`, `${m.name} ${anyPoor ? "is poor" : "needs improvement"}`,
      poor ? "high" : anyPoor ? "medium" : "low", [...new Set(bad.map((b) => b.snap.url))],
      bad.map((b) => `${b.snap.strategy}: ${b.value}${m.unit} (${b.source}; good is ≤ ${m.good}${m.unit})`).join(" · "), m.fix);
  }
  const mobile = snaps.find((s) => s.strategy === "mobile");
  const score = mobile?.scores?.performance ?? null;
  if (mobile && score !== null && score < 50) {
    add(issues, "performance", "low_mobile_performance", "Low mobile performance score", score < 30 ? "high" : "medium", [mobile.url],
      `PageSpeed Insights mobile performance score is ${score}/100.`, "Follow the PageSpeed Insights opportunities, starting with the largest savings.");
  }
  return issues;
}
