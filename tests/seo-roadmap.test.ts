import { describe, expect, it } from "vitest";
import { ROADMAP_KEYS, ROADMAP_TEMPLATE, roadmapGaps, roadmapLabel, templatePrompt } from "@/lib/seo/roadmap";

describe("90-day roadmap", () => {
  it("contains every item of the brief, month by month", () => {
    expect(ROADMAP_TEMPLATE.map((m) => m.items.length)).toEqual([6, 5, 6]);
    expect(roadmapLabel("m3_next")).toBe("Prepare the next 90-day strategy");
    expect(templatePrompt()).toContain("[m2_backlinks] Develop legitimate backlink opportunities");
  });
  it("reports template items a plan neither schedules nor explains", () => {
    const plan = {
      months: [{ tasks: ROADMAP_KEYS.filter((k) => k !== "m2_local" && k !== "m1_google").map((k) => ({ template_item: k })) }],
      adjustments: [{ template_item: "m1_google", decision: "already_done", reason: "Search Console and GA4 are connected." }],
    };
    expect(roadmapGaps(plan)).toEqual(["m2_local"]);
    expect(roadmapGaps({ months: [], adjustments: [{ template_item: "m2_local", decision: "not_relevant", reason: " " }] })).toHaveLength(17);
  });
});
