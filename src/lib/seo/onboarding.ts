/**
 * The 11-step "Add website" workflow from the brief. Steps 1-4 are the wizard form;
 * steps 5-11 are tracked on the website's Overview until done.
 */

export type StepStatus = "done" | "todo" | "optional" | "waiting";
export type OnboardingStep = { n: number; label: string; status: StepStatus; hint?: string };

export const ONBOARDING_LABELS = [
  "Website URL",
  "Business information",
  "Industry and target country",
  "Website language",
  "Connect Google Search Console",
  "Connect Google Analytics",
  "Connect CMS or website API (if supported)",
  "Verify website ownership and permissions",
  "Run initial SEO and security audits",
  "Generate the personalized 90-day SEO strategy",
  "Start approved monitoring and automation",
] as const;

export type OnboardingInput = {
  url: string | null;
  businessName: string | null;
  productsServices: string | null;
  industry: string | null;
  country: string | null;
  primaryLanguage: string | null;
  gsc: string | null | undefined; // integration status
  ga4: string | null | undefined;
  cmsConnected: boolean;
  technology: string[];
  verified: boolean;
  seoAudit: boolean;
  securityAudit: boolean;
  strategy: boolean;
  monitoringApproved: boolean;
};

/** Technologies the platform can connect to for applying or checking changes. */
export function cmsSupport(technology: string[]): string {
  const t = technology.map((x) => x.toLowerCase());
  if (t.some((x) => ["next.js", "react", "custom"].includes(x))) return "Connect the website's GitHub repository (Settings) for secret and dependency alerts. Approved on-page changes are applied by your developer.";
  if (t.includes("wordpress")) return "A WordPress connection is not available yet: approved changes are applied by your team and marked as applied in Approvals.";
  if (t.includes("shopify")) return "A Shopify connection is not available yet: approved changes are applied by your team and marked as applied in Approvals.";
  return "No supported CMS connection for this technology yet. You can skip this step: approved changes are applied by your team.";
}

export function onboardingSteps(i: OnboardingInput): OnboardingStep[] {
  const ok = (b: boolean): StepStatus => (b ? "done" : "todo");
  const google = (s: string | null | undefined, name: string): OnboardingStep["hint"] =>
    s === "connected" ? undefined : s === "needs_property" ? `Pick the ${name} property in Settings.` : s === "error" ? "Reconnect Google in Settings." : "Connect Google in Settings (read-only access).";
  return [
    { n: 1, label: ONBOARDING_LABELS[0], status: ok(Boolean(i.url)) },
    { n: 2, label: ONBOARDING_LABELS[1], status: ok(Boolean(i.businessName && i.productsServices)), hint: i.businessName && i.productsServices ? undefined : "Add the business name and main products or services in Settings." },
    { n: 3, label: ONBOARDING_LABELS[2], status: ok(Boolean(i.industry && i.country)), hint: i.industry && i.country ? undefined : "Add the industry and target country in Settings." },
    { n: 4, label: ONBOARDING_LABELS[3], status: ok(Boolean(i.primaryLanguage)) },
    { n: 5, label: ONBOARDING_LABELS[4], status: ok(i.gsc === "connected"), hint: google(i.gsc, "Search Console") },
    { n: 6, label: ONBOARDING_LABELS[5], status: ok(i.ga4 === "connected"), hint: google(i.ga4, "Analytics") },
    { n: 7, label: ONBOARDING_LABELS[6], status: i.cmsConnected ? "done" : "optional", hint: i.cmsConnected ? undefined : cmsSupport(i.technology) },
    { n: 8, label: ONBOARDING_LABELS[7], status: ok(i.verified), hint: i.verified ? undefined : "Add the meta tag or DNS record, or connect Search Console with owner access." },
    { n: 9, label: ONBOARDING_LABELS[8], status: i.seoAudit && i.securityAudit ? "done" : i.verified ? "todo" : "waiting", hint: i.verified ? undefined : "Runs after ownership is verified." },
    { n: 10, label: ONBOARDING_LABELS[9], status: i.strategy ? "done" : i.seoAudit ? "todo" : "waiting", hint: i.seoAudit ? undefined : "Needs the first SEO audit." },
    { n: 11, label: ONBOARDING_LABELS[10], status: i.monitoringApproved ? "done" : "todo", hint: i.monitoringApproved ? undefined : "Nothing runs on a schedule until you approve it. You can change schedules and tasks in Automation." },
  ];
}

/** True when every required step is done (step 7 is optional). */
export const onboardingComplete = (steps: OnboardingStep[]) => steps.every((s) => s.status === "done" || s.status === "optional");
