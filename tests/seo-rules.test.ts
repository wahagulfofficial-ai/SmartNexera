import { describe, expect, it } from "vitest";
import { DECISION_RULE_LIST, DECISION_RULES } from "@/lib/seo/agents";
import { complianceIssues, complianceNote, withReason } from "@/lib/seo/guardrails";

describe("AI decision-making rules", () => {
  it("contains the brief's 15 rules in order", () => {
    expect(DECISION_RULE_LIST).toHaveLength(15);
    const keys = ["Analyze first", "real data", "Never fabricate", "distinguish", "business impact", "outdated", "Search Essentials", "black-hat", "spam content", "guarantee", "audit history", "confidential", "authorization", "approval before high-risk", "reason"];
    keys.forEach((k, i) => expect(DECISION_RULE_LIST[i]).toContain(k));
    expect(DECISION_RULES).toContain("15. Always give the reason");
  });
  it("flags guarantees and black-hat tactics, not warnings against them", () => {
    expect(complianceIssues("We guarantee first-page rankings within 30 days.")).toHaveLength(1);
    expect(complianceIssues("Buy backlinks from high-DA sites.")[0]).toContain("buy links");
    expect(complianceIssues("Build a PBN to boost authority.")[0]).toContain("private blog networks");
    expect(complianceIssues("Write 20 five-star reviews for the shop.")[0]).toContain("fake reviews");
    expect(complianceIssues("Never buy links or use a PBN. Nobody can guarantee first-page rankings.")).toEqual([]);
    expect(complianceIssues("Improve the title and add FAQ schema.")).toEqual([]);
    expect(complianceNote([])).toBe("");
    expect(complianceNote(["x"])).toContain("Compliance check");
  });
  it("drops recommendations without a reason", () => {
    expect(withReason([{ why: "Search Console shows 400 impressions at position 8" }, { why: "" }, { why: "ok" }], "why")).toHaveLength(1);
  });
});
