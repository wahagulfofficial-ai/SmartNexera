import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { detectDrop, findCannibalization, matchGscProperty, totalsFromRows, flattenGa4, parseSitemaps } from "@/lib/seo/google";
import { parsePsi, cwvRating } from "@/lib/seo/pagespeed";
import { dueSchedules, taskEnabled, TASK_KEYS, weakPages } from "@/lib/seo/automation";
import { buildXlsx } from "@/lib/seo/xlsx";
import { reportToPdf, reportToXlsx } from "@/lib/seo/report-files";
import { xlsxToText } from "@/lib/workspace/attachments";
import { periodRange, type ReportData } from "@/lib/seo/report";
import { DECISION_RULES, SPECIALISTS } from "@/lib/seo/agents";

describe("Search Console helpers", () => {
  it("matches URL-prefix and Domain properties, ignoring unverified ones", () => {
    const sites = [{ siteUrl: "https://other.test/", permissionLevel: "siteOwner" }, { siteUrl: "sc-domain:acme.test", permissionLevel: "siteFullUser" }, { siteUrl: "https://www.acme.test/", permissionLevel: "siteUnverifiedUser" }];
    expect(matchGscProperty(sites, "https://www.acme.test")?.siteUrl).toBe("sc-domain:acme.test");
    expect(matchGscProperty([{ siteUrl: "https://acme.test/", permissionLevel: "siteOwner" }], "https://acme.test")?.siteUrl).toBe("https://acme.test/");
    expect(matchGscProperty(sites, "https://none.test")).toBeNull();
  });
  it("computes impression-weighted totals", () => {
    const t = totalsFromRows([{ keys: ["a"], clicks: 10, impressions: 100, ctr: 0.1, position: 2 }, { keys: ["b"], clicks: 0, impressions: 300, ctr: 0, position: 10 }]);
    expect(t).toEqual({ clicks: 10, impressions: 400, ctr: 0.025, position: 8 });
  });
  it("detects cannibalization only when several pages share real impressions", () => {
    const rows = [
      { keys: ["cleaning doha", "/a"], clicks: 5, impressions: 60, ctr: 0, position: 8 },
      { keys: ["cleaning doha", "/b"], clicks: 1, impressions: 40, ctr: 0, position: 12 },
      { keys: ["one page", "/a"], clicks: 5, impressions: 95, ctr: 0, position: 3 },
      { keys: ["one page", "/c"], clicks: 0, impressions: 5, ctr: 0, position: 40 },
    ];
    const c = findCannibalization(rows);
    expect(c).toHaveLength(1);
    expect(c[0].query).toBe("cleaning doha");
    expect(c[0].pages.map((p) => p.page)).toEqual(["/a", "/b"]);
  });
  it("detects significant drops and ignores tiny traffic", () => {
    const days = (a: number, b: number) => [...Array(7).fill(a), ...Array(7).fill(b)].map((value) => ({ value }));
    expect(detectDrop(days(100, 50), 30)?.drop).toBe(50);
    expect(detectDrop(days(100, 90), 30)).toBeNull();
    expect(detectDrop(days(2, 0), 30)).toBeNull();
    expect(detectDrop(days(100, 10).slice(0, 10), 30)).toBeNull();
  });
  it("flattens GA4 reports", () => {
    expect(flattenGa4({ dimensionHeaders: [{ name: "landingPage" }], metricHeaders: [{ name: "sessions" }], rows: [{ dimensionValues: [{ value: "/" }], metricValues: [{ value: "12" }] }] })).toEqual([{ landingPage: "/", sessions: 12 }]);
  });
});

describe("Search Console sitemaps", () => {
  it("sums submitted and indexed counts and keeps unknowns as null", () => {
    const [a, b] = parseSitemaps({ sitemap: [
      { path: "https://x.test/sitemap.xml", errors: "2", warnings: "0", isPending: false, contents: [{ type: "web", submitted: "120", indexed: "90" }, { type: "image", submitted: "10" }] },
      { path: "https://x.test/news.xml" },
    ] });
    expect(a).toMatchObject({ path: "https://x.test/sitemap.xml", errors: 2, submitted: 130, indexed: 90 });
    expect(b).toMatchObject({ errors: 0, submitted: null, indexed: null, lastSubmitted: null });
    expect(parseSitemaps({})).toEqual([]);
  });
});

describe("PageSpeed Insights", () => {
  it("separates lab and field data", () => {
    const r = parsePsi({
      lighthouseResult: { categories: { performance: { score: 0.91 }, seo: { score: 1 } }, audits: { "largest-contentful-paint": { numericValue: 2100.4 }, "cumulative-layout-shift": { numericValue: 0.0512 } } },
      loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2600, category: "AVERAGE" }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 5, category: "FAST" } } },
    }, "https://x.test", "mobile");
    expect(r.scores.performance).toBe(91);
    expect(r.scores.accessibility).toBeNull();
    expect(r.lab.lcp_ms).toBe(2100);
    expect(r.lab.cls).toBe(0.051);
    expect(r.field?.lcp_ms.p75).toBe(2600);
    expect(r.field?.cls.p75).toBe(0.05);
    expect(parsePsi({}, "u", "desktop").field).toBeNull();
  });
  it("lists failed checks per category and load-time opportunities", () => {
    const r = parsePsi({
      lighthouseResult: {
        categories: { accessibility: { score: 0.8, auditRefs: [{ id: "image-alt" }, { id: "color-contrast" }, { id: "manual-check" }] }, seo: { score: 1, auditRefs: [{ id: "meta-description" }] } },
        audits: {
          "image-alt": { title: "Images have alt text", score: 0 },
          "color-contrast": { title: "Contrast", score: 1 },
          "manual-check": { title: "Manual", score: 0, scoreDisplayMode: "manual" },
          "meta-description": { title: "Has meta description", score: 1 },
          "render-blocking-resources": { title: "Remove render-blocking", details: { type: "opportunity", overallSavingsMs: 640.2 } },
          "tiny": { title: "Tiny", details: { type: "opportunity", overallSavingsMs: 40 } },
        },
      },
    }, "https://x.test", "mobile");
    expect(r.audits.failed.accessibility).toEqual([{ id: "image-alt", title: "Images have alt text" }]);
    expect(r.audits.failed.seo).toEqual([]);
    expect(r.audits.opportunities).toEqual([{ id: "render-blocking-resources", title: "Remove render-blocking", savings_ms: 640 }]);
  });
  it("uses Google's Core Web Vitals thresholds", () => {
    expect(cwvRating("lcp_ms", 2500)).toBe("Good");
    expect(cwvRating("inp_ms", 300)).toBe("Needs Improvement");
    expect(cwvRating("cls", 0.3)).toBe("Poor");
  });
});

describe("automation schedule", () => {
  const all = { daily_enabled: true, weekly_enabled: true, monthly_enabled: true };
  it("runs weekly on Mondays and monthly on the 1st (UTC), respecting per-site switches", () => {
    expect(dueSchedules(new Date("2026-12-21T03:00:00Z"), all)).toEqual({ daily: true, weekly: true, monthly: false }); // Monday
    expect(dueSchedules(new Date("2027-01-01T03:00:00Z"), all)).toEqual({ daily: true, weekly: false, monthly: true });
    expect(dueSchedules(new Date("2027-01-01T03:00:00Z"), { ...all, monthly_enabled: false }).monthly).toBe(false);
  });
  it("follows each website's own weekday and day of month", () => {
    const custom = { daily_enabled: false, weekly_enabled: true, monthly_enabled: true, weekly_day: 5, monthly_day: 15 };
    expect(dueSchedules(new Date("2026-12-25T03:00:00Z"), custom)).toEqual({ daily: false, weekly: true, monthly: false }); // Friday
    expect(dueSchedules(new Date("2026-12-21T03:00:00Z"), custom).weekly).toBe(false);
    expect(dueSchedules(new Date("2027-01-15T03:00:00Z"), custom).monthly).toBe(true);
    expect(taskEnabled({ disabled_tasks: ["pagespeed"] }, "pagespeed")).toBe(false);
    expect(taskEnabled({ disabled_tasks: null }, "pagespeed")).toBe(true);
    expect(new Set(TASK_KEYS).size).toBe(TASK_KEYS.length);
  });
  it("picks the weakest pages for metadata drafts, skipping recent proposals", () => {
    const pages = [
      { url: "/ok", title: "A good descriptive page title", meta_description: "x".repeat(120), h1: "H" },
      { url: "/none", title: null, meta_description: null, h1: null },
      { url: "/dup1", title: "Same title for both pages", meta_description: "y".repeat(120), h1: "H" },
      { url: "/dup2", title: "Same title for both pages", meta_description: "z".repeat(120), h1: "H" },
    ];
    expect(weakPages(pages, new Set(), 5).map((p) => p.url)).toEqual(["/none", "/dup1", "/dup2"]);
    expect(weakPages(pages, new Set(["/none"]), 1).map((p) => p.url)).toEqual(["/dup1"]);
  });
  it("computes report periods", () => {
    expect(periodRange("weekly", new Date("2026-12-20T10:00:00Z"))).toEqual({ start: "2026-12-14", end: "2026-12-20" });
    expect(periodRange("daily", new Date("2026-12-20T10:00:00Z"))).toEqual({ start: "2026-12-20", end: "2026-12-20" });
  });
});

describe("reports", () => {
  const report: ReportData = {
    title: "SEO Report",
    website: { name: "Acme", url: "https://acme.test", business: "Acme LLC", country: "Qatar", languages: "en, ar" },
    period: { kind: "monthly", start: "2026-11-21", end: "2026-12-20" },
    generated_at: "2026-12-20T05:00:00.000Z",
    data_sources: [{ name: "Google Search Console", status: "not_connected" }],
    limitations: ["Google Search Console is not connected."],
    headline: [{ label: "SEO health", value: "72/100" }, { label: "Clicks", value: "N/C" }],
    sections: [
      { heading: "Keyword performance", columns: ["Keyword", "Position"], rows: [["office cleaning", 4.2], ["=HYPERLINK(\"evil\")", null], ["تنظيف المكاتب", 7]] },
      { heading: "Recommendations", text: ["[HIGH] Fix broken links → update internal links"] },
    ],
  };
  it("writes an Excel file that opens and neutralizes formulas", async () => {
    const bytes = await reportToXlsx(report);
    const { text, sheets } = await xlsxToText(bytes);
    expect(sheets).toBe(3);
    expect(text).toContain("office cleaning");
    expect(text).toContain("تنظيف المكاتب");
    const zip = await JSZip.loadAsync(bytes);
    const sheet2 = await zip.file("xl/worksheets/sheet2.xml")!.async("string");
    expect(sheet2).toContain("&apos;=HYPERLINK".replace("&apos;", "'"));
    expect(sheet2).not.toMatch(/<f>/);
  });
  it("handles long and duplicate sheet names", async () => {
    const zip = await JSZip.loadAsync(await buildXlsx([{ name: "A very long sheet name that exceeds the limit", rows: [["x"]] }, { name: "A very long sheet name that exceeds the limit", rows: [["y"]] }]));
    const wb = await zip.file("xl/workbook.xml")!.async("string");
    expect([...wb.matchAll(/name="([^"]+)"/g)].map((m) => m[1].length).every((n) => n <= 31)).toBe(true);
  });
  it("writes a valid PDF even with non-Latin text", async () => {
    const pdf = await reportToPdf(report);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  });
});

describe("AI agent rules", () => {
  it("has the nine specialists and the non-negotiable rules", () => {
    expect(SPECIALISTS.map((s) => s.id)).toEqual(["technical", "keyword", "onpage", "content", "competitor", "offpage", "local", "international", "security"]);
    expect(DECISION_RULES).toMatch(/Never fabricate rankings, traffic, backlinks, search volumes/);
    expect(DECISION_RULES).toMatch(/Never promise or guarantee rankings/);
    expect(DECISION_RULES).toMatch(/Never mention or mix in other websites/);
    expect(SPECIALISTS.find((s) => s.id === "keyword")!.rules.join(" ")).toMatch(/Never invent search volume/);
  });
});
