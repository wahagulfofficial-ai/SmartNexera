import { describe, expect, it } from "vitest";
import { domainOf, parseAhrefs, parseBingCrawl, parseBingDate, parseBingQueries, parseBingTraffic, parseGbpPerformance, parseGbpReviews, parseMoz, parseScreamingFrog, parseSemrush, parseSemrushTable, toCompetitorMetrics } from "@/lib/seo/providers";
import { gscChanges, movers, technicalProblems } from "@/lib/seo/monitoring";

const row = (k: string, clicks: number, impressions: number, position: number) => ({ keys: [k], clicks, impressions, ctr: impressions ? clicks / impressions : 0, position });

describe("Bing Webmaster Tools", () => {
  it("parses dates, traffic, queries and crawl stats", () => {
    expect(parseBingDate("/Date(1766188800000-0800)/")).toBe("2025-12-20");
    expect(parseBingDate("nope")).toBeNull();
    const t = parseBingTraffic({ d: [{ Date: "/Date(1766275200000)/", Clicks: 3, Impressions: 40 }, { Date: "/Date(1766188800000)/", Clicks: 2, Impressions: 10 }] });
    expect(t.totals).toEqual({ clicks: 5, impressions: 50 });
    expect(t.days[0].date).toBe("2025-12-20");
    expect(parseBingQueries({ d: [{ Query: "a", Clicks: 1, Impressions: 5 }, { Query: "a", Clicks: 2, Impressions: 5 }, { Query: "b", Clicks: 0, Impressions: 50 }] })).toEqual([{ query: "a", clicks: 3, impressions: 10 }, { query: "b", clicks: 0, impressions: 50 }]);
    const c = parseBingCrawl({ d: [{ Date: "/Date(1766188800000)/", CrawledPages: 10, CrawlErrors: 1, InIndex: 80, Code4xx: 1, Code5xx: 0 }, { Date: "/Date(1766275200000)/", CrawledPages: 5, CrawlErrors: 0, InIndex: 82, Code4xx: 0, Code5xx: 2 }] });
    expect(c?.latest.in_index).toBe(82);
    expect(c?.period).toMatchObject({ crawled: 15, errors: 1, code_5xx: 2 });
    expect(parseBingCrawl({ d: [] })).toBeNull();
  });
});

describe("Ahrefs, SEMrush and Moz", () => {
  it("normalizes each provider and keeps missing numbers null", () => {
    const a = parseAhrefs({ domain_rating: { domain_rating: 41 } }, { metrics: { live: 1200, live_refdomains: 150 } }, { metrics: { org_keywords: 900, org_traffic: 3100 } }, "t");
    expect(a).toMatchObject({ source: "Ahrefs API v3", authority: 41, backlinks: 1200, referring_domains: 150, organic_keywords: 900, organic_traffic: 3100 });
    expect(parseSemrushTable("Domain;Rank;Organic Keywords;Organic Traffic\nacme.test;12345;880;2400")).toEqual([{ Domain: "acme.test", Rank: "12345", "Organic Keywords": "880", "Organic Traffic": "2400" }]);
    expect(parseSemrushTable("ERROR 50 :: NOTHING FOUND")).toEqual([]);
    expect(() => parseSemrushTable("ERROR 120 :: WRONG KEY - ID PAIR")).toThrow(/WRONG KEY/);
    const s = parseSemrush([{ "Organic Keywords": "880", "Organic Traffic": "2400" }], [{ ascore: "35", total: "5000", domains_num: "210" }], "t");
    expect(s).toMatchObject({ authority: 35, organic_keywords: 880, backlinks: 5000, referring_domains: 210 });
    const m = parseMoz({ results: [{ domain_authority: 30, spam_score: 2, root_domains_to_root_domain: 99 }] }, "t");
    expect(m).toMatchObject({ authority: 30, spam_score: 2, referring_domains: 99, backlinks: null });
    expect(toCompetitorMetrics(m)).toEqual({ authority: 30, referring_domains: 99 });
    expect(domainOf("https://www.Acme.test/path")).toBe("acme.test");
  });
});

describe("Screaming Frog import", () => {
  it("summarizes an Internal: All export into issues", () => {
    const csv = [
      '"Internal - All"',
      '"Address","Content Type","Status Code","Indexability","Title 1","Meta Description 1","H1-1","Word Count","Crawl Depth","Inlinks","Response Time"',
      '"https://a.test/","text/html; charset=utf-8","200","Indexable","Home","Welcome","Home","500","0","20","0.2"',
      '"https://a.test/x","text/html","200","Indexable","Dup","","","120","4","1","1.5"',
      '"https://a.test/y","text/html","200","Indexable","Dup","Desc","Y","300","1","5","0.3"',
      '"https://a.test/gone","text/html","404","Non-Indexable","","","","0","1","2","0.1"',
      '"https://a.test/style.css","text/css","200","Indexable","","","","0","1","10","0.1"',
    ].join("\n");
    const r = parseScreamingFrog(csv);
    expect(r.summary).toMatchObject({ urls: 5, html: 4, ok: 3, indexable: 3 });
    const codes = Object.fromEntries(r.issues.map((i) => [i.code, i.count]));
    expect(codes).toMatchObject({ sf_4xx: 1, sf_duplicate_title: 2, sf_missing_description: 1, sf_missing_h1: 1, sf_thin: 1, sf_deep: 1, sf_slow: 1 });
    expect(r.issues[0].code).toBe("sf_4xx");
    expect(() => parseScreamingFrog("a,b\n1,2")).toThrow(/Address/);
  });
});

describe("Google Business Profile", () => {
  it("sums daily metrics and summarizes reviews", () => {
    const p = parseGbpPerformance({ multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [{ dailyMetric: "CALL_CLICKS", timeSeries: { datedValues: [{ value: "3" }, {}, { value: "2" }] } }, { dailyMetric: "WEBSITE_CLICKS", timeSeries: { datedValues: [] } }] }] });
    expect(p.CALL_CLICKS).toBe(5);
    expect(p.WEBSITE_CLICKS).toBe(0);
    expect(p.BUSINESS_BOOKINGS).toBeNull();
    const r = parseGbpReviews({ averageRating: 4.6, totalReviewCount: 52, reviews: [{ starRating: "FIVE", comment: "Great", reviewReply: { comment: "Thanks" } }, { starRating: "TWO" }] });
    expect(r).toMatchObject({ average: 4.6, total: 52, unanswered: 1 });
    expect(r.recent[1].stars).toBe(2);
  });
});

describe("Automation monitoring", () => {
  it("reports Search Console changes and pages that lost clicks", () => {
    const prev = { totals: { clicks: 1000, impressions: 20000, ctr: 0.05, position: 8 }, by_page: [row("/a", 300, 5000, 4), row("/b", 50, 900, 6), row("/c", 40, 800, 9)] };
    const cur = { totals: { clicks: 700, impressions: 19000, ctr: 0.037, position: 10.5 }, by_page: [row("/a", 280, 5000, 4), row("/b", 10, 900, 9)] };
    const c = gscChanges(prev, cur);
    expect(c.totals).toMatchObject({ clicks: -30, position: 2.5 });
    expect(c.significant).toBe(true);
    expect(c.lostPages?.map((p) => p.page)).toEqual(["/b", "/c"]);
    expect(gscChanges(null, cur).messages).toEqual([]);
  });
  it("finds ranking movers and new keywords", () => {
    const m = movers([row("up", 1, 100, 9), row("down", 1, 100, 3), row("same", 1, 100, 5)], [row("up", 5, 120, 4), row("down", 0, 100, 7.5), row("same", 1, 100, 5.4), row("new", 0, 60, 15)], "query");
    expect(m.up.map((x) => [x.key, x.change])).toEqual([["up", 5]]);
    expect(m.down.map((x) => [x.key, x.change])).toEqual([["down", -4.5]]);
    expect(m.new.map((x) => x.key)).toEqual(["new"]);
    const pages = movers([row("/p", 50, 500, 3)], [row("/p", 20, 500, 3)], "page");
    expect(pages.down[0]).toMatchObject({ key: "/p", change: -30 });
  });
  it("flags critical technical problems", () => {
    const ok = { home: { status: 200, noindex: false, ms: 300 }, robots: { status: 200, disallowAll: false }, sitemap: { status: 200, isXml: true }, pages: [{ url: "/a", status: 200, was: 200 }] };
    expect(technicalProblems(ok)).toEqual([]);
    const bad = technicalProblems({ ...ok, home: { status: 200, noindex: true, ms: 6000 }, robots: { status: 200, disallowAll: true }, sitemap: { status: 404, isXml: false }, pages: [{ url: "/a", status: 500, was: 200 }] });
    expect(bad.filter((p) => p.severity === "critical")).toHaveLength(2);
    expect(bad.map((p) => p.message).join(" ")).toMatch(/noindex.*blocks all crawlers.*404.*\/a \(500\).*6000 ms/);
  });
});
