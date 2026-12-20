import { BOT_TOKEN, fetchUrl, normalizeUrl, sleep, type NetOptions } from "./net";
import { isAllowed, parseRobots, type RobotsRules } from "./robots";
import { extractPage, sitemapLocs, type PageData } from "./html";

export type CrawledPage = {
  url: string;
  finalUrl: string;
  status: number;
  error?: string;
  chain: { url: string; status: number }[];
  loop: boolean;
  ms: number;
  bytes: number;
  depth: number | null; // null = found only in the sitemap
  contentType: string;
  xRobots: string | null;
  inSitemap: boolean;
  data: PageData | null;
};

export type CrawlResult = {
  startUrl: string;
  robots: RobotsRules;
  sitemap: { found: boolean; files: string[]; urls: string[]; errors: string[] };
  pages: CrawledPage[];
  blockedByRobots: string[];
  inlinks: Record<string, string[]>; // target URL -> source pages
  external: { url: string; status: number; sources: string[] }[];
  httpToHttps: boolean | null; // null = site is not on HTTPS
  homepage: { headers: Record<string, string>; html: string } | null;
  stoppedEarly: boolean;
};

export type CrawlOptions = NetOptions & {
  maxPages?: number;
  delayMs?: number;
  deadline?: number; // epoch ms
  maxExternalChecks?: number;
};

const sameSite = (a: string, b: string) => new URL(a).hostname.replace(/^www\./, "") === new URL(b).hostname.replace(/^www\./, "");
const pathOf = (u: string) => {
  const x = new URL(u);
  return x.pathname + x.search;
};

/**
 * Polite crawler: respects robots.txt (rules and Crawl-delay), fetches one page
 * at a time with a delay, stays on the website's own host, stops at maxPages
 * or the deadline. Only used on websites whose ownership was verified.
 */
export async function crawlSite(startUrl: string, opts: CrawlOptions = {}): Promise<CrawlResult> {
  const maxPages = Math.min(opts.maxPages ?? 50, 500);
  const deadline = opts.deadline ?? Date.now() + 200_000;
  const net: NetOptions = { allowPrivate: opts.allowPrivate, timeoutMs: opts.timeoutMs ?? 15000 };
  const origin = new URL(startUrl).origin;

  // robots.txt
  const robotsRes = await fetchUrl(`${origin}/robots.txt`, { ...net, maxBytes: 500_000 });
  const robotsFound = robotsRes.status === 200 && !/<html/i.test(robotsRes.body.slice(0, 500));
  const robots = parseRobots(robotsFound ? robotsRes.body : "", BOT_TOKEN, robotsFound);
  const delay = Math.min(10_000, Math.max(opts.delayMs ?? 500, (robots.crawlDelaySec ?? 0) * 1000));

  // Sitemaps (robots.txt entries first, else /sitemap.xml)
  const sitemap = { found: false, files: [] as string[], urls: [] as string[], errors: [] as string[] };
  const queue = robots.sitemaps.length ? [...robots.sitemaps] : [`${origin}/sitemap.xml`];
  const seenMaps = new Set<string>();
  while (queue.length && seenMaps.size < 10 && sitemap.urls.length < 5000) {
    const sm = queue.shift()!;
    if (seenMaps.has(sm)) continue;
    seenMaps.add(sm);
    const r = await fetchUrl(sm, { ...net, maxBytes: 10_000_000 });
    if (r.status !== 200 || !/<(urlset|sitemapindex)[\s>]/i.test(r.body)) {
      sitemap.errors.push(`${sm} → ${r.status || r.error}`);
      continue;
    }
    sitemap.found = true;
    sitemap.files.push(sm);
    const locs = sitemapLocs(r.body);
    queue.push(...locs.sitemaps);
    sitemap.urls.push(...locs.urls.map((u) => normalizeUrl(u)).filter((u): u is string => Boolean(u)));
  }
  const sitemapSet = new Set(sitemap.urls);

  const pages: CrawledPage[] = [];
  const blockedByRobots: string[] = [];
  const inlinks: Record<string, string[]> = {};
  const externalSources: Record<string, string[]> = {};
  const seen = new Set<string>();
  const bfs: { url: string; depth: number | null }[] = [{ url: normalizeUrl(startUrl)!, depth: 0 }];
  seen.add(bfs[0].url);
  let sitemapIdx = 0;
  let homepage: CrawlResult["homepage"] = null;
  let stoppedEarly = false;

  while (pages.length < maxPages) {
    if (Date.now() > deadline) {
      stoppedEarly = true;
      break;
    }
    let next = bfs.shift();
    while (!next && sitemapIdx < sitemap.urls.length) {
      const u = sitemap.urls[sitemapIdx++];
      if (!seen.has(u) && sameSite(u, startUrl)) {
        seen.add(u);
        next = { url: u, depth: null };
      }
    }
    if (!next) break;
    if (!isAllowed(robots, pathOf(next.url))) {
      blockedByRobots.push(next.url);
      continue;
    }
    if (pages.length) await sleep(delay);
    const r = await fetchUrl(next.url, net);
    const contentType = r.headers.get("content-type") ?? "";
    const isHtml = r.status >= 200 && r.status < 300 && /html/i.test(contentType);
    const data = isHtml ? extractPage(r.body, r.finalUrl) : null;
    if (!homepage && next.depth === 0 && isHtml) homepage = { headers: Object.fromEntries(r.headers.entries()), html: r.body.slice(0, 1_000_000) };
    pages.push({
      url: next.url,
      finalUrl: r.finalUrl,
      status: r.status,
      error: r.error,
      chain: r.chain,
      loop: r.loop,
      ms: r.ms,
      bytes: r.bytes,
      depth: next.depth,
      contentType,
      xRobots: r.headers.get("x-robots-tag"),
      inSitemap: sitemapSet.has(next.url),
      data,
    });
    if (!data) continue;
    for (const link of data.links) {
      if (link.internal && sameSite(link.url, startUrl)) {
        const sources = (inlinks[link.url] ??= []);
        if (!sources.includes(next.url)) sources.push(next.url);
        if (!seen.has(link.url)) {
          seen.add(link.url);
          bfs.push({ url: link.url, depth: (next.depth ?? 3) + 1 });
        }
      } else if (!link.internal) {
        const list = (externalSources[link.url] ??= []);
        if (list.length < 5 && !list.includes(next.url)) list.push(next.url);
      }
    }
  }
  if (pages.length >= maxPages && (bfs.length || sitemapIdx < sitemap.urls.length)) stoppedEarly = true;

  // Sample of external links (HEAD, falling back to GET when HEAD is refused).
  const external: CrawlResult["external"] = [];
  for (const url of Object.keys(externalSources).slice(0, opts.maxExternalChecks ?? 30)) {
    if (Date.now() > deadline) break;
    let r = await fetchUrl(url, { ...net, method: "HEAD", timeoutMs: 8000 });
    if (r.status === 405 || r.status === 403 || r.status === 0) r = await fetchUrl(url, { ...net, timeoutMs: 8000, maxBytes: 50_000 });
    external.push({ url, status: r.status, sources: externalSources[url] });
  }

  // Does http:// redirect to https://?
  let httpToHttps: boolean | null = null;
  if (startUrl.startsWith("https://")) {
    const r = await fetchUrl(origin.replace(/^https:/, "http:") + "/", { ...net, method: "HEAD", timeoutMs: 8000 });
    httpToHttps = r.finalUrl.startsWith("https://") && r.chain.length > 0;
  }

  return { startUrl, robots, sitemap, pages, blockedByRobots, inlinks, external, httpToHttps, homepage, stoppedEarly };
}
