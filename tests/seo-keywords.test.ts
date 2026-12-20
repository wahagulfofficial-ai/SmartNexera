import { describe, expect, it } from "vitest";
import { brandTerms, guessIntent, parseKeywordMetrics, strikingDistance } from "@/lib/seo/keywords";

describe("search intent rules", () => {
  it("classifies common patterns and leaves unknowns blank", () => {
    expect(guessIntent("buy ai chatbot")).toBe("transactional");
    expect(guessIntent("chatbot price qatar")).toBe("transactional");
    expect(guessIntent("best ai agency doha")).toBe("commercial");
    expect(guessIntent("how to build a chatbot")).toBe("informational");
    expect(guessIntent("كيف اصمم موقع")).toBe("informational");
    expect(guessIntent("smartnexera login", ["smartnexera"])).toBe("navigational");
    expect(guessIntent("chatbot")).toBeNull();
  });
  it("derives brand terms from name and domain", () => {
    expect(brandTerms({ name: "SmartNexera", business_name: null, url: "https://www.smartnexera.com" })).toEqual(["smartnexera"]);
  });
});

describe("quick wins", () => {
  it("keeps positions 4-20 with enough impressions, by impressions", () => {
    const rows = [
      { keys: ["a"], clicks: 1, impressions: 500, ctr: 0.002, position: 2 },
      { keys: ["b"], clicks: 3, impressions: 300, ctr: 0.01, position: 8.44 },
      { keys: ["c"], clicks: 0, impressions: 10, ctr: 0, position: 9 },
      { keys: ["d"], clicks: 5, impressions: 900, ctr: 0.005, position: 14 },
      { keys: ["e"], clicks: 0, impressions: 900, ctr: 0, position: 35 },
    ];
    expect(strikingDistance(rows).map((r) => r.keyword)).toEqual(["d", "b"]);
    expect(strikingDistance(rows)[1].position).toBe(8.4);
  });
});

describe("keyword metrics import", () => {
  it("parses CSV, tabs, quoted cells and empty metrics, skipping the header", () => {
    const { rows, errors } = parseKeywordMetrics('Keyword,Volume,Difficulty\nai chatbot,1200,35\nweb design\t880\t\n"seo, doha";90;-');
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { keyword: "ai chatbot", volume: 1200, difficulty: 35 },
      { keyword: "web design", volume: 880, difficulty: null },
      { keyword: "seo, doha", volume: 90, difficulty: null },
    ]);
  });
  it("rejects invalid numbers instead of guessing", () => {
    const { rows, errors } = parseKeywordMetrics("good,10,20\nbad,10,150\nworse,abc,5");
    expect(rows.map((r) => r.keyword)).toEqual(["good"]);
    expect(errors).toHaveLength(2);
  });
});
