import { describe, expect, it } from "vitest";
import { qualificationSummary, scoreLead, stageForScore, type Qualification } from "@/lib/chat/qualify";

const base: Qualification = {
  hasContact: true, hasBusiness: false, needClear: false, recommendedService: null,
  timeline: "unknown", budget: "unknown", decisionMaker: null, demoRequested: false,
};

describe("scoreLead", () => {
  it("scores a bare contact low", () => {
    expect(scoreLead(base).score).toBe(15);
    expect(stageForScore(15)).toBe("new_lead");
  });
  it("scores a ready buyer hot and caps at 100", () => {
    const { score } = scoreLead({ ...base, hasBusiness: true, needClear: true, recommendedService: "ai-chatbots", timeline: "asap", budget: "has_budget", decisionMaker: true, demoRequested: true });
    expect(score).toBe(100);
    expect(stageForScore(score)).toBe("qualified");
  });
  it("gives partial credit for later timelines", () => {
    expect(scoreLead({ ...base, timeline: "1_3_months" }).score).toBe(27);
    expect(scoreLead({ ...base, timeline: "later" }).score).toBe(15);
  });
});

describe("qualificationSummary", () => {
  it("says a demo is requested, not booked", () => {
    const q = { ...base, demoRequested: true, needs: "Restaurant orders on WhatsApp", budgetNote: null, preferredTime: "Sunday morning" };
    const { score, breakdown } = scoreLead(q);
    const s = qualificationSummary(q, breakdown, score);
    expect(s).toMatch(/not booked yet/);
    expect(s).toMatch(/Sunday morning/);
    expect(s).toMatch(/score 25\/100/);
  });
});

describe("qualificationSummary language", () => {
  it("records the chat language so the team replies in it", () => {
    const q = { ...base, needs: "WhatsApp orders", budgetNote: null, preferredTime: null, language: "urdu" as const };
    const { score, breakdown } = scoreLead(q);
    expect(qualificationSummary(q, breakdown, score)).toContain("Chat language: Urdu");
  });
  it("omits the line when the language is unknown", () => {
    const q = { ...base, needs: null, budgetNote: null, preferredTime: null };
    const { score, breakdown } = scoreLead(q);
    expect(qualificationSummary(q, breakdown, score)).not.toContain("Chat language");
  });
});
