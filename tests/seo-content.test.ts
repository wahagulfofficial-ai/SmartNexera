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
