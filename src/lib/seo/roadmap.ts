/** The brief's 90-day roadmap template (section 15) and checks that a generated plan covers it. */

export const ROADMAP_TEMPLATE: { month: 1 | 2 | 3; theme: string; items: { key: string; label: string }[] }[] = [
  { month: 1, theme: "Foundation: audit, fixes, data and research", items: [
    { key: "m1_audit", label: "Complete technical SEO audit" },
    { key: "m1_fixes", label: "Fix high-priority technical problems" },
    { key: "m1_google", label: "Set up Google integrations" },
    { key: "m1_keywords", label: "Conduct keyword research" },
    { key: "m1_competitors", label: "Analyze competitors" },
    { key: "m1_pages", label: "Optimize important existing pages" },
  ] },
  { month: 2, theme: "Growth: content, structure, local and links", items: [
    { key: "m2_content", label: "Publish approved SEO content" },
    { key: "m2_internal", label: "Improve internal linking" },
    { key: "m2_service_pages", label: "Optimize service and product pages" },
    { key: "m2_local", label: "Improve local SEO" },
    { key: "m2_backlinks", label: "Develop legitimate backlink opportunities" },
  ] },
  { month: 3, theme: "Review and scale: results, content refresh, conversions", items: [
    { key: "m3_rankings", label: "Analyze ranking improvements" },
    { key: "m3_refresh", label: "Improve underperforming content" },
    { key: "m3_new_keywords", label: "Identify new keyword opportunities" },
    { key: "m3_competitors", label: "Review competitors" },
    { key: "m3_conversions", label: "Optimize conversion opportunities" },
    { key: "m3_next", label: "Prepare the next 90-day strategy" },
  ] },
];
export const ROADMAP_KEYS = ROADMAP_TEMPLATE.flatMap((m) => m.items.map((i) => i.key));
const LABEL = new Map(ROADMAP_TEMPLATE.flatMap((m) => m.items.map((i) => [i.key, i.label] as const)));
export const roadmapLabel = (key: string) => LABEL.get(key) ?? key;

export function templatePrompt() {
  return ROADMAP_TEMPLATE.map((m) => `Month ${m.month} (${m.theme}):\n${m.items.map((i) => `- [${i.key}] ${i.label}`).join("\n")}`).join("\n");
}

type PlanLike = { months?: { tasks?: { template_item?: string }[] }[]; adjustments?: { template_item: string; decision: string; reason: string }[] };

/** Template items the plan neither schedules nor explains (shown to the owner, never hidden). */
export function roadmapGaps(plan: PlanLike) {
  const covered = new Set<string>();
  for (const m of plan.months ?? []) for (const t of m.tasks ?? []) if (t.template_item) covered.add(t.template_item);
  for (const a of plan.adjustments ?? []) if (a.reason?.trim()) covered.add(a.template_item);
  return ROADMAP_KEYS.filter((k) => !covered.has(k));
}
