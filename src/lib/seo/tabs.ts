import type { SeoRole } from "./types";
import type { SiteContext } from "./context";

export const TAB_LABELS = {
  overview: "Overview", audit: "SEO Audit", keywords: "Keywords", rankings: "Google Rankings", "search-console": "Search Console",
  analytics: "Analytics", technical: "Technical SEO", content: "Content Manager", competitors: "Competitors", backlinks: "Backlinks",
  local: "Local SEO", international: "International SEO", security: "Security Center", automation: "Automation", reports: "Reports",
  settings: "Settings", assistant: "AI Assistant", approvals: "Approvals", tasks: "Tasks",
} as const;
export type TabKey = keyof typeof TAB_LABELS;

const data = (r: SeoRole) => r !== "client";
export const TAB_ACCESS: Record<TabKey, (r: SeoRole) => boolean> = {
  overview: data, audit: data, keywords: data, rankings: data, "search-console": data, analytics: data, technical: data, content: data,
  competitors: data, backlinks: data, local: data, international: data,
  security: (r) => ["owner", "seo_manager", "seo_executive"].includes(r),
  automation: data, reports: () => true, settings: (r) => r === "owner" || r === "seo_manager", assistant: data, approvals: data, tasks: data,
};


export type TabProps = { ctx: SiteContext; sp: Record<string, string | string[] | undefined> };
