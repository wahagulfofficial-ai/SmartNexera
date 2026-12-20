import { describe, expect, it, beforeAll, afterAll } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { parseRobots, isAllowed, blocksEverything } from "@/lib/seo/robots";
import { extractPage, sitemapLocs, detectTechnology } from "@/lib/seo/html";
import { isPrivateAddress, fetchUrl, normalizeUrl } from "@/lib/seo/net";
import { crawlSite } from "@/lib/seo/crawler";
import { analyzeCrawl, scoreIssues, penalty, analyzePerformance, architectureSummary } from "@/lib/seo/analyze";
import { parseInspection, pickInspectionUrls } from "@/lib/seo/google";
import { healthStatus } from "@/lib/seo/types";

describe("robots.txt", () => {
  const txt = `User-agent: *\nDisallow: /private/\nAllow: /private/ok\nDisallow: /*.pdf$\nCrawl-delay: 2\n\nUser-agent: SmartNexeraSEOBot\nDisallow: /no-bot\n\nSitemap: https://x.test/sitemap.xml`;
  it("uses the specific group for our bot when present", () => {
    const r = parseRobots(txt, "SmartNexeraSEOBot");
    expect(isAllowed(r, "/no-bot")).toBe(false);
    expect(isAllowed(r, "/private/a")).toBe(true); // specific group replaces *
    expect(r.sitemaps).toEqual(["https://x.test/sitemap.xml"]);
  });
  it("longest match wins, allow wins ties, $ anchors", () => {
    const r = parseRobots(txt, "OtherBot");
    expect(isAllowed(r, "/private/a")).toBe(false);
    expect(isAllowed(r, "/private/ok")).toBe(true);
    expect(isAllowed(r, "/file.pdf")).toBe(false);
    expect(isAllowed(r, "/file.pdf?x=1")).toBe(true);
    expect(r.crawlDelaySec).toBe(2);
  });
  it("detects a site-wide block", () => {
    expect(blocksEverything(parseRobots("User-agent: *\nDisallow: /", "x"))).toBe(true);
    expect(blocksEverything(parseRobots("User-agent: *\nDisallow:", "x"))).toBe(false);
  });
});

describe("SSRF guard", () => {
  it("blocks private, loopback, link-local and metadata addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("refuses localhost unless explicitly allowed (tests only)", async () => {
    const r = await fetchUrl("http://localhost:1/");
    expect(r.status).toBe(0);
    expect(r.error).toMatch(/Blocked/);
    const m = await fetchUrl("http://169.254.169.254/latest/meta-data/");
    expect(m.error).toMatch(/Blocked/);
  });
  it("normalizes URLs", () => {
    expect(normalizeUrl("/a#x", "https://x.test/b")).toBe("https://x.test/a");
    expect(normalizeUrl("mailto:a@b.c")).toBeNull();
  });
});

describe("HTML extraction", () => {
  const html = `<!doctype html><html lang="en"><head><title>Office Cleaning in Doha | Acme</title>
    <meta name="description" content="Professional office cleaning."><meta name="viewport" content="width=device-width">
    <link rel="canonical" href="https://x.test/"><link rel="alternate" hreflang="ar" href="https://x.test/ar/">
    <meta property="og:title" content="t"><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"LocalBusiness"},{"@type":"WebSite"}]}</script>
    <script type="application/ld+json">{bad json</script></head>
    <body><h1>Cleaning</h1><h2>A</h2><img src="a.png"><img src="b.png" alt=""><a href="/services">Services</a><a href="https://other.test/x" rel="nofollow">x</a><a href="tel:+974 5555 1234">call</a>
    <img src="http://cdn.test/i.png" alt="i"></body></html>`;
  const p = extractPage(html, "https://x.test/");
  it("reads on-page elements", () => {
    expect(p.title).toBe("Office Cleaning in Doha | Acme");
    expect(p.metaDescription).toBe("Professional office cleaning.");
    expect(p.h1).toEqual(["Cleaning"]);
    expect(p.images.filter((i) => i.alt === null)).toHaveLength(1);
    expect(p.links.find((l) => l.url === "https://x.test/services")?.internal).toBe(true);
    expect(p.links.find((l) => l.url.includes("other.test"))?.nofollow).toBe(true);
    expect(p.jsonLdTypes).toEqual(["LocalBusiness", "WebSite"]);
    expect(p.jsonLdErrors).toBe(1);
    expect(p.hreflang).toEqual([{ lang: "ar", href: "https://x.test/ar/" }]);
    expect(p.mixedContent).toEqual(["http://cdn.test/i.png"]);
    expect(p.phones).toEqual(["97455551234"]);
  });
  it("parses sitemaps and indexes", () => {
    expect(sitemapLocs("<urlset><url><loc>https://x.test/a?b=1&amp;c=2</loc></url></urlset>").urls).toEqual(["https://x.test/a?b=1&c=2"]);
    expect(sitemapLocs("<sitemapindex><sitemap><loc><![CDATA[https://x.test/s1.xml]]></loc></sitemap></sitemapindex>").sitemaps).toEqual(["https://x.test/s1.xml"]);
  });
  it("detects technology", () => {
    expect(detectTechnology('<link href="/wp-content/themes/x.css">', new Headers())).toContain("WordPress");
    expect(detectTechnology('<script src="/_next/static/a.js"></script>', new Headers({ server: "Vercel" }))).toEqual(expect.arrayContaining(["Next.js", "Vercel hosting"]));
  });
});

describe("crawler + audit against a local test website", () => {
  let server: http.Server;
  let base = "";
  const page = (title: string, body: string, extra = "") => `<html lang="en"><head><title>${title}</title><meta name="viewport" content="width=device-width"><link rel="canonical" href="${base}${extra}">${extra === "/" ? '<script type="application/ld+json">{"@type":"Organization"}</script>' : ""}</head><body>${body}</body></html>`;
  const hits: string[] = [];
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits.push(req.url ?? "");
      const send = (status: number, body: string, type = "text/html", headers: Record<string, string> = {}) => { res.writeHead(status, { "content-type": type, ...headers }); res.end(body); };
      switch (req.url) {
        case "/robots.txt": return send(200, "User-agent: *\nDisallow: /secret\nSitemap: " + base + "/sitemap.xml", "text/plain");
        case "/sitemap.xml": return send(200, `<urlset><url><loc>${base}/</loc></url><url><loc>${base}/orphan</loc></url><url><loc>${base}/gone</loc></url></urlset>`, "application/xml");
        case "/": return send(200, page("Home page of the test company", `<h1>Home</h1><a href="/about">About</a><a href="/old">Old</a><a href="/missing">Missing</a><a href="/secret">Secret</a><a href="/dup1">d1</a><a href="/dup2">d2</a><a href="/loop1">loop</a>`, "/"));
        case "/about": return send(200, page("About", "<h1>About</h1><img src=x.png>" + " word".repeat(50)));
        case "/old": return send(301, "", "text/html", { location: "/old2" });
        case "/old2": return send(301, "", "text/html", { location: "/about" });
        case "/loop1": return send(302, "", "text/html", { location: "/loop2" });
        case "/loop2": return send(302, "", "text/html", { location: "/loop1" });
        case "/dup1": case "/dup2": return send(200, page("Same title", "<h1>Same</h1>" + " identical text".repeat(60)));
        case "/orphan": return send(200, page("Orphan page title here", "<h1>Orphan</h1><meta name=robots content=noindex>"));
        case "/secret": return send(200, page("Secret", "should never be fetched"));
        default: return send(404, "not found");
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("finds broken links, redirect chains and loops, duplicates, orphans, and respects robots.txt", async () => {
    const crawl = await crawlSite(base + "/", { allowPrivate: true, delayMs: 0, maxPages: 30 });
    expect(hits).not.toContain("/secret");
    expect(crawl.blockedByRobots).toContain(`${base}/secret`);
    const issues = analyzeCrawl(crawl, { url: base, isLocalBusiness: false, contactPhone: null, primaryLanguage: "en", secondaryLanguages: [] });
    const codes = issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["broken_page", "redirect_chain", "redirect_loop", "title_duplicate", "duplicate_content", "orphan_pages", "description_missing", "images_no_alt", "not_https", "sitemap_bad_urls", "blocked_by_robots"]));
    const broken = issues.find((i) => i.code === "broken_page")!;
    expect(broken.urls).toEqual(expect.arrayContaining([`${base}/missing`, `${base}/gone`]));
    expect(broken.evidence).toContain("Linked from");
    expect(issues.find((i) => i.code === "redirect_chain")!.evidence).toContain("/old2");
    const waste = issues.find((i) => i.code === "crawl_budget_waste");
    expect(waste?.priority).toBe("high");
    expect(waste!.urls).toEqual(expect.arrayContaining([`${base}/missing`, `${base}/old`]));
    expect(waste!.urls).toContain(`${base}/dup2`);
    expect(waste!.urls).not.toContain(`${base}/dup1`);
    const arch = architectureSummary(crawl);
    expect(arch.depth["0"]).toBe(1);
    expect(arch.depth["sitemap only"]).toBe(1);
    expect(arch.topLinked.length).toBeGreaterThan(0);
    const { score, breakdown } = scoreIssues(issues, crawl.pages.length);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThan(80);
    expect(breakdown.technical).toBeLessThan(100);
  });

  it("stops at the page limit", async () => {
    const crawl = await crawlSite(base + "/", { allowPrivate: true, delayMs: 0, maxPages: 2 });
    expect(crawl.pages).toHaveLength(2);
    expect(crawl.stoppedEarly).toBe(true);
  });
});

describe("scoring rules", () => {
  it("weights by priority and share of pages, documented bases", () => {
    const issue = { agent: "onpage" as const, code: "title_missing", title: "", priority: "high" as const, urls: [], count: 5, evidence: "", recommendation: "" };
    expect(penalty(issue, 10)).toBe(8 * 0.75);
    expect(penalty({ ...issue, code: "sitemap_missing", priority: "medium" }, 10)).toBe(4);
    expect(scoreIssues([], 10).score).toBe(100);
  });
  it("maps scores to statuses", () => {
    expect(healthStatus(95)).toBe("Excellent");
    expect(healthStatus(80)).toBe("Good");
    expect(healthStatus(60)).toBe("Needs Improvement");
    expect(healthStatus(10)).toBe("Critical");
    expect(healthStatus(null)).toBeNull();
  });
});

describe("Core Web Vitals issues", () => {
  const snap = (strategy: string, field: Record<string, number | null> | null, lab: Record<string, number | null>, perf: number) => ({
    url: "https://example.com/", strategy, scores: { performance: perf }, lab_metrics: lab,
    field_metrics: field ? Object.fromEntries(Object.entries(field).map(([k, v]) => [k, { p75: v, category: null }])) : null,
  });
  it("uses real-user data first and sets priority by severity", () => {
    const issues = analyzePerformance([
      snap("mobile", { lcp_ms: 4800, inp_ms: 150, cls: 0.05 }, { lcp_ms: 6000, cls: 0.3 }, 25),
      snap("desktop", null, { lcp_ms: 1200, cls: 0.15 }, 90),
    ]);
    const by = Object.fromEntries(issues.map((i) => [i.code, i]));
    expect(by.cwv_lcp.priority).toBe("high"); // poor for real users
    expect(by.cwv_lcp.evidence).toContain("real users");
    expect(by.cwv_inp).toBeUndefined(); // good
    expect(by.cwv_cls.priority).toBe("low"); // only desktop lab needs improvement; mobile field is good
    expect(by.low_mobile_performance.priority).toBe("high");
  });
  it("returns nothing without measurements", () => {
    expect(analyzePerformance([])).toEqual([]);
  });
});

describe("URL Inspection helpers", () => {
  it("parses Google's index status", () => {
    const r = parseInspection("https://a.com/x", { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", pageFetchState: "SUCCESSFUL", googleCanonical: "https://a.com/y", userCanonical: "https://a.com/x" } } });
    expect(r).toMatchObject({ verdict: "NEUTRAL", coverage: "Crawled - currently not indexed", fetch: "SUCCESSFUL", googleCanonical: "https://a.com/y" });
    expect(parseInspection("u", {}).verdict).toBeNull();
  });
  it("picks homepage, sitemap pages without impressions, then top pages, without duplicates", () => {
    const urls = pickInspectionUrls("https://a.com/", ["https://a.com", "https://a.com/new", "https://a.com/top"], ["https://a.com/top", "https://a.com/b"], 4);
    expect(urls).toEqual(["https://a.com/", "https://a.com/new", "https://a.com/top", "https://a.com/b"]);
  });
});

describe("on-page checks", () => {
  it("extracts image, breadcrumb, heading and readability signals", () => {
    const long = Array.from({ length: 6 }, () => "This sentence has exactly seven words in it.").join(" ");
    const d = extractPage(`<html><body><nav aria-label="Breadcrumb">Home</nav><h3>Sub</h3><h2>Main</h2><img src="/a.jpg"><img src="/b.webp" width="10" height="10" loading="lazy"><picture><source type="image/avif" srcset="/c.avif"><img src="/c.jpg"></picture><p>${long}</p></body></html>`, "https://example.com/x");
    expect(d.breadcrumb).toBe(true);
    expect(d.headingSkip).toBe(true);
    expect(d.images.map((i) => i.modern)).toEqual([false, true, true]);
    expect(d.images.map((i) => i.sized)).toEqual([false, true, false]);
    expect(d.images[1].lazy).toBe(true);
    expect(d.avgSentenceWords).toBeGreaterThan(6);
    expect(d.intro.split(" ").length).toBeLessThanOrEqual(100);
  });

  it("flags target keywords missing from title, H1, description and intro", () => {
    const html = `<html lang="en"><head><title>Our services</title><meta name="viewport" content="width=device-width"></head><body><h1>Welcome</h1><a href="/">Home</a>${" text".repeat(250)}</body></html>`;
    const pageData = extractPage(html, "https://example.com/services");
    const crawl = {
      startUrl: "https://example.com/", robots: { found: true, allow: [], disallow: [], sitemaps: [], crawlDelaySec: null, raw: "" }, sitemap: { found: true, files: [], urls: [], errors: [] },
      pages: [{ url: "https://example.com/services", finalUrl: "https://example.com/services", status: 200, chain: [], loop: false, ms: 100, depth: 1, inSitemap: true, xRobots: null, data: pageData }],
      blockedByRobots: [], inlinks: {}, external: [], httpToHttps: true, homepage: null, stoppedEarly: false,
    } as unknown as Parameters<typeof analyzeCrawl>[0];
    const issues = analyzeCrawl(crawl, { url: "https://example.com", isLocalBusiness: false, contactPhone: null, primaryLanguage: "en", secondaryLanguages: [], keywords: [{ keyword: "ai chatbot", target_url: "/services" }] });
    const kp = issues.find((i) => i.code === "keyword_placement");
    expect(kp?.evidence).toContain("ai chatbot");
    expect(kp?.evidence).toContain("title");
  });
});
