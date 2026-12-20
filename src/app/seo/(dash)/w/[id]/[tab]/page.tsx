import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireSite } from "@/lib/seo/context";
import { TAB_ACCESS, TAB_LABELS, type TabKey, type TabProps } from "@/lib/seo/tabs";
import { Flash } from "@/components/seo/ui";
import { OverviewTab } from "@/components/seo/tabs/overview";
import { AuditTab, TechnicalTab } from "@/components/seo/tabs/audit";
import { KeywordsTab, RankingsTab } from "@/components/seo/tabs/keywords";
import { AnalyticsTab, SearchConsoleTab } from "@/components/seo/tabs/google";
import { ContentTab } from "@/components/seo/tabs/content";
import { BacklinksTab, CompetitorsTab } from "@/components/seo/tabs/competitors";
import { InternationalTab, LocalTab } from "@/components/seo/tabs/local";
import { SecurityTab } from "@/components/seo/tabs/security";
import { AutomationTab, ReportsTab } from "@/components/seo/tabs/automation";
import { SettingsTab } from "@/components/seo/tabs/settings";
import { AssistantTab, SiteApprovalsTab } from "@/components/seo/tabs/assistant";
import { TasksTab } from "@/components/seo/tabs/tasks";

export const maxDuration = 60;

export async function generateMetadata({ params }: PageProps<"/seo/w/[id]/[tab]">): Promise<Metadata> {
  const { tab } = await params;
  return { title: TAB_LABELS[tab as TabKey] ?? "Website" };
}

const TABS: Record<TabKey, (p: TabProps) => Promise<React.ReactNode>> = {
  overview: OverviewTab, audit: AuditTab, keywords: KeywordsTab, rankings: RankingsTab, "search-console": SearchConsoleTab,
  analytics: AnalyticsTab, technical: TechnicalTab, content: ContentTab, competitors: CompetitorsTab, backlinks: BacklinksTab,
  local: LocalTab, international: InternationalTab, security: SecurityTab, automation: AutomationTab, reports: ReportsTab,
  settings: SettingsTab, assistant: AssistantTab, approvals: SiteApprovalsTab, tasks: TasksTab,
};

export default async function TabPage({ params, searchParams }: PageProps<"/seo/w/[id]/[tab]">) {
  const { id, tab } = await params;
  const sp = await searchParams;
  if (!(tab in TABS)) notFound();
  const ctx = await requireSite(id);
  const key = tab as TabKey;
  if (!TAB_ACCESS[key](ctx.role)) redirect(`/seo/w/${id}/${ctx.role === "client" ? "reports" : "overview"}`);
  const Tab = TABS[key];
  return (
    <>
      <Flash searchParams={sp} />
      <Tab ctx={ctx} sp={sp} />
    </>
  );
}
