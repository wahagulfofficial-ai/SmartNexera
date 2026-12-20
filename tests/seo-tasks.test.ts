import { describe, expect, it } from "vitest";
import { isOverdue, normalizePriority, tasksFromIssues, tasksFromStrategy } from "@/lib/seo/tasks";

describe("SEO tasks (§18)", () => {
  const issues = [
    { id: 1, title: "Missing titles", priority: "high", affected_count: 3, recommendation: "Add titles", evidence: "3 pages", status: "open" },
    { id: 2, title: "Broken links", priority: "critical", affected_count: 1, recommendation: null, evidence: null, status: "open" },
    { id: 3, title: "Long URLs", priority: "low", affected_count: 9, recommendation: null, evidence: null, status: "open" },
    { id: 4, title: "Fixed one", priority: "critical", affected_count: 9, recommendation: null, evidence: null, status: "fixed" },
    { id: 5, title: "Already a task", priority: "high", affected_count: 9, recommendation: null, evidence: null, status: "open" },
  ];

  it("turns open critical/high issues into tasks, critical first, skipping existing", () => {
    const t = tasksFromIssues(issues, new Set([5]));
    expect(t.map((x) => x.issue_id)).toEqual([2, 1]);
    expect(t[1].detail).toContain("Add titles");
    expect(t.every((x) => x.source === "issue")).toBe(true);
  });

  it("imports a strategy month without duplicates", () => {
    const plan = { months: [{ month: 1, theme: "Foundations", tasks: [
      { title: "Connect Google", priority: "critical", why: "data", evidence: "not connected", specialist: "Technical" },
      { title: "connect google ", priority: "high", why: "dup", evidence: "", specialist: "Technical" },
      { title: "Fix titles", priority: "weird", why: "CTR", evidence: "", specialist: "On-page" },
    ] }] };
    const t = tasksFromStrategy(plan, 1, new Set(["Fix titles"]));
    expect(t).toHaveLength(1);
    expect(t[0].detail).toContain("Month 1: Foundations");
    expect(tasksFromStrategy(plan, 2, new Set())).toEqual([]);
    expect(normalizePriority("weird")).toBe("medium");
  });

  it("flags overdue open tasks only", () => {
    expect(isOverdue("todo", "2026-12-01", "2026-12-20")).toBe(true);
    expect(isOverdue("done", "2026-12-01", "2026-12-20")).toBe(false);
    expect(isOverdue("todo", null, "2026-12-20")).toBe(false);
  });
});
