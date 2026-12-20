export type Priority = "critical" | "high" | "medium" | "low";
export type Agent = "technical" | "onpage" | "content" | "international" | "local" | "performance";
export type SeoRole = "owner" | "seo_manager" | "seo_executive" | "content_editor" | "client";

export type Issue = {
  agent: Agent;
  code: string;
  title: string;
  priority: Priority;
  urls: string[];
  count: number;
  evidence: string;
  recommendation: string;
};

export const PRIORITY_ORDER: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export const ROLE_LABELS: Record<SeoRole, string> = {
  owner: "Company Owner",
  seo_manager: "SEO Manager",
  seo_executive: "SEO Executive",
  content_editor: "Content Editor",
  client: "Read-only Client",
};

export type HealthStatus = "Excellent" | "Good" | "Needs Improvement" | "Critical";

export function healthStatus(score: number | null | undefined): HealthStatus | null {
  if (score === null || score === undefined) return null;
  if (score >= 90) return "Excellent";
  if (score >= 75) return "Good";
  if (score >= 50) return "Needs Improvement";
  return "Critical";
}

export const AGENT_LABELS: Record<Agent, string> = {
  technical: "Technical SEO",
  onpage: "On-Page SEO",
  content: "Content SEO",
  international: "International SEO",
  local: "Local SEO",
  performance: "Performance",
};
