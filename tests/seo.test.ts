import { describe, expect, it } from "vitest";
import { metaDescription, ogImageUrl } from "@/lib/seo";
import { analyzeHtml, sitemapUrls } from "@/lib/seo-audit";

describe("metaDescription", () => {
  it("pads short descriptions with the brand line", () => {
    const d = metaDescription("Customer support, FAQs and ticket integration where available.", "en");
    expect(d).toMatch(/SmartNexera, based in Qatar/);
    expect(d.length).toBeLessThanOrEqual(160);
  });
  it("keeps good descriptions unchanged", () => {
    const text = "x".repeat(60) + " " + "y".repeat(60);
    expect(metaDescription(text, "en")).toBe(text);
  });
  it("trims long descriptions at a word boundary", () => {
    const d = metaDescription("word ".repeat(60), "en");
    expect(d.length).toBeLessThanOrEqual(160);
    expect(d.endsWith("…")).toBe(true);
  });
  it("pads Arabic with the Arabic brand line", () => {
    expect(metaDescription("تواصل معنا.", "ar")).toMatch(/من قطر/);
  });
});

describe("ogImageUrl", () => {
  it("passes English titles and drops Arabic ones", () => {
    expect(ogImageUrl("en", "AI Helpdesk")).toMatch(/\/en\/og\?title=AI%20Helpdesk$/);
    expect(ogImageUrl("ar", "مكتب")).toMatch(/\/ar\/og$/);
  });
});

describe("analyzeHtml", () => {
  const good =
    '<title>AI Helpdesk | SmartNexera</title><meta name="description" content="' + "d".repeat(120) + '"/>' +
    '<link rel="canonical" href="https://x.test/en/a"/><link rel="alternate" hrefLang="en" href="x"/><link rel="alternate" hrefLang="ar" href="y"/>' +
    '<meta property="og:image" content="z"/><h1>Hi</h1><img src="a" alt="b"/>';
  it("passes a good page", () => {
    const r = analyzeHtml("/en/a", 200, good, "https://x.test/en/a");
    expect(r.issues).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
  it("flags missing basics", () => {
    const r = analyzeHtml("/en/a", 200, "<h1>a</h1><h1>b</h1><img src=x>", "https://x.test/en/a");
    expect(r.issues).toContain("Missing title");
    expect(r.issues).toContain("Missing canonical link");
    expect(r.warnings.join()).toMatch(/2 H1/);
    expect(r.warnings.join()).toMatch(/without alt/);
  });
  it("reads sitemap locations", () => {
    expect(sitemapUrls("<url><loc>https://a/en</loc></url><url><loc>https://a/ar</loc></url>")).toEqual(["https://a/en", "https://a/ar"]);
  });
});
