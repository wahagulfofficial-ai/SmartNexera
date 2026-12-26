import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getServerClient } from "@/lib/supabase/server";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { effectiveStatus, planFromRow, type Plan, type Subscription, type SubscriptionStatus } from "./billing";
import type { AccessRole, CustomJobRole } from "./role-packs";
import { isDepartment, type Department } from "@/lib/fm/departments";

export type Workspace = {
  id: string;
  name: string;
  industry: string;
  country: string | null;
  timeZone: string;
  preferredLanguage: string;
  companySize: string | null;
  status: "active" | "suspended";
};

export type Member = {
  id: string;
  userId: string;
  accessRole: AccessRole;
  jobRole: string;
  departmentId: string | null;
  fullName: string | null;
  title: string | null;
  /** Technical departments this member was given. Managers and above see all. */
  fmDepartments: Department[];
};

/** UI locale for the app: the NEXT_LOCALE cookie (set by the site), else English. */
export async function getAppLocale(): Promise<Locale> {
  const c = (await cookies()).get("NEXT_LOCALE")?.value;
  return isLocale(c) ? c : "en";
}

/** Signed-in user (or redirect to sign-in). Membership not required. */
export const requireUser = cache(async (next = "/app") => {
  const supabase = await getServerClient();
  const locale = await getAppLocale();
  if (!supabase) redirect(`/${locale}/sign-in?error=not_configured`);
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/${locale}/sign-in?next=${encodeURIComponent(next)}`);
  return { supabase, user: data.user, locale };
});

/**
 * Signed-in member with their workspace, subscription and plan.
 * Without a workspace the user goes to onboarding. Cached per request.
 */
export const requireMember = cache(async () => {
  const { supabase, user, locale } = await requireUser();
  const { data: m } = await supabase
    .from("workspace_members")
    .select("id, user_id, workspace_id, access_role, job_role, department_id, full_name, title, fm_departments")
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!m) redirect("/app/onboarding");

  const [{ data: w }, { data: s }, { data: roles }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", m.workspace_id).single(),
    supabase.from("workspace_subscriptions").select("*, saas_plans(*)").eq("workspace_id", m.workspace_id).single(),
    supabase.from("workspace_job_roles").select("key, label, responsibilities").eq("workspace_id", m.workspace_id),
  ]);
  if (!w || !s) redirect("/app/onboarding");

  const workspace: Workspace = {
    id: w.id,
    name: w.name,
    industry: w.industry,
    country: w.country,
    timeZone: w.time_zone,
    preferredLanguage: w.preferred_language,
    companySize: w.company_size,
    status: w.status,
  };
  const subscription: Subscription = {
    status: s.status,
    trialStartedAt: s.trial_started_at,
    trialEndsAt: s.trial_ends_at,
    currentPeriodEnd: s.current_period_end,
    graceUntil: s.grace_until,
  };
  const plan: Plan = planFromRow(s.saas_plans as Record<string, unknown>);
  const member: Member = {
    id: m.id,
    userId: m.user_id,
    accessRole: m.access_role,
    jobRole: m.job_role,
    departmentId: m.department_id,
    fullName: m.full_name,
    title: m.title,
    fmDepartments: ((m.fm_departments ?? []) as string[]).filter(isDepartment),
  };
  const status: SubscriptionStatus = effectiveStatus(subscription, workspace.status, new Date(), plan.graceDays);
  const isAdmin = member.accessRole === "owner" || member.accessRole === "admin";
  return {
    supabase,
    user,
    locale,
    workspace,
    subscription,
    plan,
    member,
    status,
    isAdmin,
    customRoles: (roles ?? []) as CustomJobRole[],
  };
});

/** Owner or workspace admin, otherwise back to My Day. */
export async function requireWorkspaceAdmin() {
  const ctx = await requireMember();
  if (!ctx.isAdmin) redirect("/app?error=forbidden");
  return ctx;
}
