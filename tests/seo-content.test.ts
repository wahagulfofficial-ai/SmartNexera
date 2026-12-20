import { describe, expect, it } from "vitest";
import { checkContent, similarity } from "@/lib/seo/content-quality";

const brief = {
  search_intent: "commercial", primary_keyword: "ai chatbot", secondary_keywords: ["chatbot for restaurants"], seo_title: "AI Chatbot for Restaurants in Doha | SmartNexera",
  meta_description: "Answer bookings and menu questions around the clock with an AI chatbot built for restaurants. See features, setup steps and pricing options.",
  internal_links: [{ anchor: "pricing", url: "/pricing" }], external_references: [{ source: "Qatar Tourism", why: "visitor numbers" }], faq: [{ question: "q", answer: "a" }],
  schema_suggestions: ["Service", "FAQPage"], call_to_action: "Book a demo",
};
const body = `# AI chatbot for restaurants\n\nAn AI chatbot answers guests at any hour. ${"Guests ask about tables, menus and opening times, and staff are busy. ".repeat(30)}\n\n## How it works\n\nText here.\n\n## Pricing\n\nMore text.\n\n## FAQ\n\nQuestions.`;

describe("content quality checks", () => {
  it("passes a complete, natural draft", () => {
    const checks = checkContent(body, brief, "ai chatbot");
    const failed = checks.filter((c) => !c.ok).map((c) => c.label);
    expect(failed).toEqual([]);
  });
  it("flags missing elements, stuffing, open fact checks and broken heading structure", () => {
    const stuffed = `## Intro\n\n${"ai chatbot best ai chatbot ".repeat(80)} [CHECK]`;
    const checks = checkContent(stuffed, { primary_keyword: "ai chatbot" }, null);
    const by = Object.fromEntries(checks.map((c) => [c.label, c]));
    expect(by["Required SEO elements"].ok).toBe(false);
    expect(by["Required SEO elements"].detail).toContain("Call to action");
    expect(by["Natural keyword use"].ok).toBe(false);
    expect(by["Natural keyword use"].severity).toBe("high");
    expect(by["Facts confirmed"].ok).toBe(false);
  });
  it("detects doorway-style near duplicates", () => {
    const doha = body;
    const wakra = body.replace("Doha", "Al Wakra");
    expect(similarity(doha, wakra)).toBeGreaterThan(0.9);
    const checks = checkContent(doha, brief, "ai chatbot", [{ title: "Al Wakra page", body: wakra }, { title: "Other", body: "Completely different text about accounting software and invoices for small firms." }]);
    const orig = checks.find((c) => c.label.startsWith("Original"))!;
    expect(orig.ok).toBe(false);
    expect(orig.detail).toContain("Al Wakra page");
    expect(orig.detail).not.toContain("Other");
  });
});

import { observe, siteSections, securityHeaderCount } from "@/lib/seo/competitors";
import { extractPage } from "@/lib/seo/html";

describe("competitor observation", () => {
  it("measures a homepage the same way for any site", () => {
    const html = `<html lang="en"><head><title>Dental clinic in Doha</title><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://a.com/"><script type="application/ld+json">{"@type":"Dentist"}</script></head><body><h1>Clinic</h1><h2>Services</h2><a href="tel:+97412345678">Call</a><a href="/about">About</a><img src="x.jpg"></body></html>`;
    const o = observe(extractPage(html, "https://a.com/"), { status: 200, finalUrl: "https://a.com/", ms: 320, headers: new Headers({ "strict-transport-security": "max-age=1", "x-content-type-options": "nosniff" }) }, { robotsFound: true, sitemapEntries: 3, sitemapPaths: ["/blog/a", "/blog/b", "/services/x"] });
    expect(o).toMatchObject({ https: true, local_business_schema: true, phone_on_page: true, h2_count: 1, images_without_alt: 1, security_headers: 2, sitemap_entries: 3 });
    expect((o as { sections: unknown }).sections).toEqual([{ path: "/blog", pages: 2 }, { path: "/services", pages: 1 }]);
  });
  it("reports failures without inventing data", () => {
    expect(observe(null, { status: 503, finalUrl: "https://a.com/", ms: 0, headers: new Headers() }, { robotsFound: false, sitemapEntries: null, sitemapPaths: [] })).toEqual({ status: 503 });
    expect(siteSections([])).toEqual([]);
    expect(securityHeaderCount(new Headers({ "content-security-policy": "frame-ancestors 'none'" }))).toBe(2);
  });
});
