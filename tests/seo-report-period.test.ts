import { describe, expect, it } from "vitest";
import { change, gaWindow, gscWindow, nextPlanMonth } from "@/lib/seo/report-period";

const day = (i: number) => `2026-12-${String(i).padStart(2, "0")}`;
const gsc = Array.from({ length: 14 }, (_, i) => ({ keys: [day(i + 1)], clicks: i < 7 ? 10 : 20, impressions: 100, position: i < 7 ? 10 : 8 }));

describe("report periods", () => {
  it("weekly: last 7 days vs the 7 before", () => {
    const w = gscWindow([...gsc].reverse(), 7)!;
    expect(w.from).toBe(day(8));
    expect(w.current.clicks).toBe(140);
    expect(w.previous!.clicks).toBe(70);
    expect(w.current.ctr).toBeCloseTo(0.2);
    expect(w.current.position).toBe(8);
  });
  it("daily: latest day vs the day before", () => {
    const w = gscWindow(gsc, 1)!;
    expect(w.current.clicks).toBe(20);
    expect(w.previous!.clicks).toBe(20);
  });
  it("monthly with only 28 days stored: no invented previous period", () => {
    const rows = Array.from({ length: 28 }, (_, i) => ({ keys: [`2026-11-${String(i + 1).padStart(2, "0")}`], clicks: 1, impressions: 10, position: 5 }));
    expect(gscWindow(rows, 28)!.previous).toBeNull();
    expect(gscWindow([], 7)).toBeNull();
  });
  it("GA4 rows use YYYYMMDD dates and sum sessions", () => {
    const rows = Array.from({ length: 2 }, (_, i) => ({ date: `2026120${i + 1}`, sessions: 10 * (i + 1), engagedSessions: 5, totalUsers: 3, keyEvents: 1, totalRevenue: 0 }));
    const w = gaWindow(rows, 1)!;
    expect(w.from).toBe("2026-12-02");
    expect(w.current.sessions).toBe(20);
    expect(w.previous!.sessions).toBe(10);
    expect(w.current.engagementRate).toBeCloseTo(0.25);
  });
  it("percentage change needs a base", () => {
    expect(change(150, 100)).toBe(50);
    expect(change(5, 0)).toBeNull();
    expect(change(5, null)).toBeNull();
  });
  it("next month of a 90-day plan", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    expect(nextPlanMonth("2026-12-15T00:00:00Z", now)).toBe(2);
    expect(nextPlanMonth("2026-11-10T00:00:00Z", now)).toBe(3);
    expect(nextPlanMonth("2026-09-01T00:00:00Z", now)).toBeNull();
  });
});
