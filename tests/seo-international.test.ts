import { describe, expect, it } from "vitest";
import { countryCode, countryTargeting, languageCoverage, scriptFor, urlPattern, wrongScript } from "@/lib/seo/international";
import { extractPage } from "@/lib/seo/html";
import { analyzeCrawl } from "@/lib/seo/analyze";

describe("language scripts", () => {
  it("knows the script for English, Arabic, Urdu and Hindi", () => {
    expect(scriptFor("ar-QA")).toBe("arabic");
    expect(scriptFor("ur")).toBe("arabic");
    expect(scriptFor("hi")).toBe("devanagari");
    expect(scriptFor("en")).toBe("latin");
    expect(scriptFor("xx")).toBeNull();
  });
  it("detects text in the wrong script", () => {
    expect(wrongScript("Best AI chatbot services in Doha", "ar")).toBe(true);
    expect(wrongScript("أفضل خدمات روبوت الدردشة في الدوحة", "ar")).toBe(false);
    expect(wrongScript("सबसे अच्छी चैटबॉट सेवाएं", "hi")).toBe(false);
    expect(wrongScript("short", "ar")).toBe(false);
  });
});

describe("international URLs and targeting", () => {
  it("detects URL structures", () => {
    expect(urlPattern("https://me.com/ar/page", "ar", "https://me.com")).toBe("subdirectory");
    expect(urlPattern("https://ar.me.com/page", "ar", "https://me.com")).toBe("subdomain");
    expect(urlPattern("https://me.qa/page", "ar-qa", "https://me.com")).toBe("cctld");
    expect(urlPattern("https://me.com/page?lang=ar", "ar", "https://me.com")).toBe("parameter");
  });
  it("computes coverage and country share", () => {
    const cov = languageCoverage([{ url: "a", hreflang: [{ lang: "en", href: "a" }, { lang: "ar-qa", href: "b" }] }, { url: "c", hreflang: [{ lang: "en", href: "c" }] }], ["en", "ar"]);
    expect(cov.missing).toEqual({ en: 0, ar: 1 });
    expect(countryCode("Qatar")).toBe("qat");
    const t = countryTargeting([{ keys: ["qat"], clicks: 5, impressions: 300 }, { keys: ["ind"], clicks: 1, impressions: 700 }], ["Qatar", "Doha"]);
    expect(t[0]).toMatchObject({ code: "qat", share: 0.3 });
    expect(t[1].code).toBeNull();
  });
});

describe("international audit checks", () => {
  it("flags English metadata on Arabic pages, untranslated copies and cross-language canonicals", () => {
    const body = " نص عربي طويل عن خدماتنا".repeat(30);
    const ar = extractPage(`<html lang="ar"><head><title>Our AI services for business</title><link rel="canonical" href="https://me.com/en/"><link rel="alternate" hreflang="en" href="https://me.com/en/"><link rel="alternate" hreflang="ar" href="https://me.com/ar/"></head><body><h1>خدمات</h1>${body}</body></html>`, "https://me.com/ar/");
    const en = extractPage(`<html lang="en"><head><title>Our AI services for business</title><link rel="alternate" hreflang="en" href="https://me.com/en/"><link rel="alternate" hreflang="ar" href="https://me.com/ar/"></head><body><h1>خدمات</h1>${body}</body></html>`, "https://me.com/en/");
    const page = (url: string, data: unknown, depth: number) => ({ url, finalUrl: url, status: 200, chain: [], loop: false, ms: 100, depth, inSitemap: true, xRobots: null, data });
    const crawl = {
      startUrl: "https://me.com/en/", robots: { found: true, allow: [], disallow: [], sitemaps: [], crawlDelaySec: null, raw: "" }, sitemap: { found: true, files: [], urls: [], errors: [] },
      pages: [page("https://me.com/en/", en, 0), page("https://me.com/ar/", ar, 1)], blockedByRobots: [], inlinks: {}, external: [], httpToHttps: true, homepage: null, stoppedEarly: false,
    } as unknown as Parameters<typeof analyzeCrawl>[0];
    const codes = analyzeCrawl(crawl, { url: "https://me.com", isLocalBusiness: false, contactPhone: null, primaryLanguage: "en", secondaryLanguages: ["ar"] }).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["metadata_language_mismatch", "untranslated_duplicates", "canonical_cross_language", "lang_attribute_mismatch"]));
  });
});
