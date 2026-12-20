/** SEO task list (spec §18 "Manage SEO tasks"). Pure helpers, safe on client and server. */

export const TASK_STATUSES = ["todo", "in_progress", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = { todo: "To do", in_progress: "In progress", done: "Done", cancelled: "Cancelled" };

const PRIORITIES = ["critical", "high", "medium", "low"] as const;
export type TaskPriority = (typeof PRIORITIES)[number];
export const normalizePriority = (p: string | null | undefined): TaskPriority =>
  (PRIORITIES as readonly string[]).includes(String(p)) ? (p as TaskPriority) : "medium";
export const isTaskStatus = (s: string): s is TaskStatus => (TASK_STATUSES as readonly string[]).includes(s);

export type NewTask = { title: string; detail: string | null; priority: TaskPriority; source: "issue" | "strategy"; issue_id?: number };

type IssueLike = { id: number; title: string; priority: string; affected_count: number; recommendation: string | null; evidence: string | null; status: string };

/** Open critical and high issues not already on the list become tasks, highest priority first. */
export function tasksFromIssues(issues: IssueLike[], existingIssueIds: Set<number>, limit = 20): NewTask[] {
  const rank = (p: string) => PRIORITIES.indexOf(normalizePriority(p));
  return issues
    .filter((i) => i.status === "open" && (i.priority === "critical" || i.priority === "high") && !existingIssueIds.has(i.id))
    .sort((a, b) => rank(a.priority) - rank(b.priority) || b.affected_count - a.affected_count)
    .slice(0, limit)
    .map((i) => ({
      title: i.title.slice(0, 300),
      detail: [i.recommendation, i.evidence ? `Evidence: ${i.evidence}` : null, `${i.affected_count} URL(s) affected.`].filter(Boolean).join("\n").slice(0, 4000),
      priority: normalizePriority(i.priority),
      source: "issue" as const,
      issue_id: i.id,
    }));
}

type StrategyLike = { months: { month: number; theme: string; tasks: { title: string; priority: string; why: string; evidence: string; specialist: string }[] }[] };

/** One month of the 90-day strategy as tasks, skipping titles already on the list. */
export function tasksFromStrategy(plan: StrategyLike, month: number, existingTitles: Set<string>): NewTask[] {
  const m = plan.months.find((x) => x.month === month);
  if (!m) return [];
  const seen = new Set([...existingTitles].map((t) => t.trim().toLowerCase()));
  const out: NewTask[] = [];
  for (const t of m.tasks) {
    const key = t.title.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: t.title.slice(0, 300),
      detail: [`Month ${m.month}: ${m.theme}`, `Why: ${t.why}`, t.evidence ? `Evidence: ${t.evidence}` : null, `Specialist: ${t.specialist}`].filter(Boolean).join("\n").slice(0, 4000),
      priority: normalizePriority(t.priority),
      source: "strategy",
    });
  }
  return out;
}

/** Overdue when a due date has passed and the task is still open. */
export function isOverdue(status: string, due: string | null, today: string): boolean {
  return Boolean(due) && (status === "todo" || status === "in_progress") && String(due) < today;
}
