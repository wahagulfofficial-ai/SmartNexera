import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getServerClient } from "@/lib/supabase/server";
import { getAppLocale } from "@/lib/workspace/context";
import type { SeoRole } from "./types";

export const ORG_COOKIE = "seo_org";

export type Org = { id: string; name: string; role: SeoRole; require_mfa: boolean; status: "active" | "suspended" };
export type SiteSummary = { id: string; name: string; url: string; verified_at: string | null; status: string };

/** Signed-in user, or the sign-in page (shared with the rest of SmartNexera). */
export const requireSeoUser = cache(async () => {
  const supabase = await getServerClient();
  const locale = await getAppLocale();
  if (!supabase) redirect(`/${locale}/sign-in?error=not_configured`);
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/${locale}/sign-in?next=${encodeURIComponent("/seo")}`);
  return { supabase, user: data.user };
});

/** Current and possible assurance level of this session (aal2 = signed in with a second factor). */
export const sessionAal = cache(async () => {
  const { supabase } = await requireSeoUser();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return { current: data?.currentLevel ?? "aal1", next: data?.nextLevel ?? "aal1" };
});

/** The user's organizations and the current one (cookie), or onboarding. */
export const requireOrg = cache(async () => {
  const { supabase, user } = await requireSeoUser();
  // A user with a verified second factor must use it before seeing any data (the database enforces this too).
  const aal = await sessionAal();
  if (aal.next === "aal2" && aal.current !== "aal2") redirect("/seo/mfa");
  const { data: mem } = await supabase
    .from("seo_members")
    .select("role, seo_organizations(id, name, require_mfa, status)")
    .eq("user_id", user.id)
    .eq("status", "active");
  const orgs: Org[] = (mem ?? [])
    .map((m) => {
      const o = m.seo_organizations as unknown as { id: string; name: string; require_mfa: boolean; status: Org["status"] } | null;
      return o ? { id: o.id, name: o.name, role: m.role as SeoRole, require_mfa: Boolean(o.require_mfa), status: o.status ?? "active" } : null;
    })
    .filter((o): o is Org => Boolean(o));
  if (!orgs.length) redirect("/seo/onboarding");
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const org = orgs.find((o) => o.id === wanted && o.status === "active") ?? orgs.find((o) => o.status === "active");
  // §16: a suspended organization is closed to all of its members (the database enforces this too).
  if (!org) redirect("/seo/suspended");
  if (org.require_mfa && aal.current !== "aal2") redirect("/seo/mfa?required=1");
  const { data: sites } = await supabase.from("seo_websites").select("id, name, url, verified_at, status").eq("org_id", org.id).order("name");
  return { supabase, user, orgs, org, sites: (sites ?? []) as SiteSummary[] };
});

export type SiteContext = Awaited<ReturnType<typeof requireSite>>;

/** One website the user may access, with their role on it. */
export const requireSite = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requireOrg();
  const { data: site } = await ctx.supabase.from("seo_websites").select("*").eq("id", id).maybeSingle();
  if (!site) notFound();
  const { data: role } = await ctx.supabase.rpc("seo_site_role", { site: id });
  if (!role) notFound();
  const r = role as SeoRole;
  const can = {
    view: r !== "client",
    analyst: ["owner", "seo_manager", "seo_executive"].includes(r),
    content: r !== "client",
    manage: r === "owner" || r === "seo_manager",
    owner: r === "owner",
  };
  return { ...ctx, site, role: r, can };
});

export function fmtDateTime(v: string | null | undefined) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(v)) + " UTC";
}
export function fmtDate(v: string | null | undefined) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(v));
}
export const fmtNum = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
export const fmtPct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${(n * 100).toFixed(1)}%`);
