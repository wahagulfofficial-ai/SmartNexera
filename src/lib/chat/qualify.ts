/**
 * Lead qualification for the website sales chat. The AI collects the facts;
 * the score is computed here with a fixed, explainable rubric so the model
 * cannot inflate it.
 */
export const TIMELINES = ["asap", "within_1_month", "1_3_months", "3_6_months", "later", "unknown"] as const;
export type Timeline = (typeof TIMELINES)[number];

export const BUDGET_STATUSES = ["has_budget", "exploring", "unknown"] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export type Qualification = {
  hasContact: boolean;
  hasBusiness: boolean;
  needClear: boolean;
  recommendedService: string | null;
  timeline: Timeline;
  budget: BudgetStatus;
  decisionMaker: boolean | null;
  demoRequested: boolean;
};

export type ScoreItem = { label: string; points: number };

export function scoreLead(q: Qualification): { score: number; breakdown: ScoreItem[] } {
  const items: ScoreItem[] = [];
  const add = (cond: boolean, label: string, points: number) => cond && items.push({ label, points });
  add(q.hasContact, "Shared contact details", 15);
  add(q.hasBusiness, "Named their business", 10);
  add(q.needClear, "Clear need described", 15);
  add(Boolean(q.recommendedService), "Matched to a service", 10);
  add(q.timeline === "asap" || q.timeline === "within_1_month", "Wants to start within a month", 20);
  add(q.timeline === "1_3_months", "Wants to start within 3 months", 12);
  add(q.timeline === "3_6_months", "Wants to start within 6 months", 5);
  add(q.budget === "has_budget", "Has a budget", 15);
  add(q.budget === "exploring", "Exploring budget", 5);
  add(q.decisionMaker === true, "Decision maker", 10);
  add(q.demoRequested, "Asked for a demo or call", 10);
  const score = Math.min(100, items.reduce((s, i) => s + i.points, 0));
  return { score, breakdown: items };
}

const TIMELINE_LABEL: Record<Timeline, string> = {
  asap: "As soon as possible",
  within_1_month: "Within 1 month",
  "1_3_months": "1 to 3 months",
  "3_6_months": "3 to 6 months",
  later: "Later than 6 months",
  unknown: "Not stated",
};
const BUDGET_LABEL: Record<BudgetStatus, string> = {
  has_budget: "Has a budget",
  exploring: "Exploring",
  unknown: "Not stated",
};

export const CHAT_LANGUAGES = ["english", "arabic", "urdu", "hindi", "other"] as const;
export type ChatLanguage = (typeof CHAT_LANGUAGES)[number];
const LANGUAGE_LABEL: Record<ChatLanguage, string> = {
  english: "English",
  arabic: "Arabic",
  urdu: "Urdu",
  hindi: "Hindi",
  other: "Other",
};

export function qualificationSummary(
  q: Qualification & { needs: string | null; budgetNote: string | null; preferredTime: string | null; language?: ChatLanguage | null },
  breakdown: ScoreItem[],
  score: number,
): string {
  const lines = [
    `AI sales chat qualification (score ${score}/100)`,
    q.language ? `Chat language: ${LANGUAGE_LABEL[q.language]} (reply in this language)` : null,
    q.needs ? `Needs: ${q.needs}` : null,
    q.recommendedService ? `Recommended service: ${q.recommendedService}` : null,
    `Timeline: ${TIMELINE_LABEL[q.timeline]}`,
    `Budget: ${BUDGET_LABEL[q.budget]}${q.budgetNote ? ` (${q.budgetNote})` : ""}`,
    `Decision maker: ${q.decisionMaker === null ? "Not stated" : q.decisionMaker ? "Yes" : "No"}`,
    q.demoRequested ? `Demo/call requested${q.preferredTime ? `, preferred time: ${q.preferredTime}` : ""} (not booked yet: confirm with the visitor)` : null,
    `Score: ${breakdown.map((b) => `${b.label} +${b.points}`).join(", ") || "no signals yet"}`,
  ];
  return lines.filter(Boolean).join("\n");
}

/** Pipeline stage the chat may set. It never moves a lead past "qualified". */
export function stageForScore(score: number): "new_lead" | "qualified" {
  return score >= 45 ? "qualified" : "new_lead";
}
