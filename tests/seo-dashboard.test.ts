import { describe, expect, it } from "vitest";
import { attentionReasons, googleIndexed, priorityCounts } from "@/lib/seo/dashboard";
import { healthStatus } from "@/lib/seo/types";
import { TAB_LABELS } from "@/lib/seo/tabs";

const ok = { verified: true, score: 92, criticalAlerts: 0, highAlerts: 0, availability: "ok" as const, criticalIssues: 0, googleError: false };

describe("owner dashboard", () => {
  it("flags nothing for a healthy site", () => expect(attentionReasons(ok)).toEqual([]));
  it("lists each attention reason", () => {
    const r = attentionReasons({ ...ok, verified: false, score: 40, criticalAlerts: 2, availability: "failed", availabilityDetail: "HTTP 503", criticalIssues: 1, googleError: true });
    expect(r).toHaveLength(6);
    expect(r.join(" ")).toContain("HTTP 503");
    expect(r.join(" ")).toContain("Critical");
  });
  it("Good scores need no attention, Needs Improvement does", () => {
    expect(attentionReasons({ ...ok, score: 80 })).toEqual([]);
    expect(attentionReasons({ ...ok, score: 60 })[0]).toContain("Needs Improvement");
  });
  it("sums Google-reported indexed pages, null when unknown", () => {
    expect(googleIndexed([{ indexed: 10 }, { indexed: null }, { indexed: 5 }])).toBe(15);
    expect(googleIndexed([{ indexed: null }])).toBeNull();
    expect(googleIndexed(null)).toBeNull();
  });
  it("counts priorities", () => expect(priorityCounts([{ priority: "critical" }, { priority: "low" }, { priority: "low" }, { priority: "x" }])).toEqual({ critical: 1, high: 0, medium: 0, low: 2 }));
  it("health status thresholds", () => {
    expect([95, 80, 60, 20].map((s) => healthStatus(s))).toEqual(["Excellent", "Good", "Needs Improvement", "Critical"]);
  });
  it("has the 16 website tabs in spec order", () => {
    const spec = ["Overview", "SEO Audit", "Keywords", "Google Rankings", "Search Console", "Analytics", "Technical SEO", "Content Manager", "Competitors", "Backlinks", "Local SEO", "International SEO", "Security Center", "Automation", "Reports", "Settings"];
    const labels = Object.values(TAB_LABELS);
    expect(labels.filter((l) => spec.includes(l))).toEqual(spec);
  });
});

import { CHAT_LANGUAGES, CHAT_STARTERS, languageInstruction } from "@/lib/seo/chat-language";

describe("AI SEO chat", () => {
  it("offers all 14 example questions in English, Arabic, Urdu and Hindi", () => {
    for (const l of ["en", "ar", "ur", "hi"] as const) expect(CHAT_STARTERS[l]).toHaveLength(14);
  });
  it("auto replies in the user's language; a chosen language is enforced", () => {
    expect(languageInstruction("auto")).toBe("");
    expect(languageInstruction(undefined)).toBe("");
    expect(languageInstruction("ur")).toContain("Urdu");
    expect(CHAT_LANGUAGES.ar.rtl).toBe(true);
  });
});

import { competitorKeywordRows } from "@/lib/seo/competitors";

describe("competitor keywords", () => {
  it("dedupes, validates and marks keywords we already target", () => {
    const rows = competitorKeywordRows([
      { keyword: "Emergency plumber", intent: "commercial", evidence: "/emergency", priority: "high" },
      { keyword: "emergency plumber", intent: "commercial" },
      { keyword: "boiler repair", intent: "bogus", priority: "urgent" },
      { keyword: "  " },
    ], ["Boiler Repair"]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ keyword: "Emergency plumber", intent: "commercial", priority: "high", in_our_keywords: false, is_estimate: false });
    expect(rows[1]).toMatchObject({ keyword: "boiler repair", intent: null, priority: null, in_our_keywords: true });
  });
});
