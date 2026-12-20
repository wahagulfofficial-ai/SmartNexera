import { describe, expect, it } from "vitest";
import { INTERRUPTED_AFTER_MS, interruptedCutoff, isInterrupted } from "@/lib/seo/recovery";
import { complianceIssues } from "@/lib/seo/guardrails";

describe("error recovery (§17.16)", () => {
  const now = new Date("2026-12-20T10:00:00Z");

  it("treats runs older than the window as interrupted", () => {
    expect(isInterrupted("running", "2026-12-20T09:40:00Z", now)).toBe(true);
    expect(isInterrupted("running", "2026-12-20T09:55:00Z", now)).toBe(false);
  });

  it("never touches finished runs", () => {
    expect(isInterrupted("completed", "2026-12-01T00:00:00Z", now)).toBe(false);
    expect(isInterrupted("failed", "2026-12-01T00:00:00Z", now)).toBe(false);
  });

  it("cutoff is the window before now and outlasts the 300 s function limit", () => {
    expect(interruptedCutoff(now)).toBe(new Date(now.getTime() - INTERRUPTED_AFTER_MS).toISOString());
    expect(INTERRUPTED_AFTER_MS).toBeGreaterThan(300_000);
  });

  it("guardrails do not throw on empty or odd input", () => {
    expect(() => complianceIssues("")).not.toThrow();
    expect(complianceIssues("")).toEqual([]);
  });
});
