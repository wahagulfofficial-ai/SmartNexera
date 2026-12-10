import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getServerClient } from "../supabase/server";

export type Role = "owner" | "admin" | "sales" | "viewer";
export type Permission =
  | "crm.read" | "crm.write" | "crm.delete" | "crm.import" | "crm.export"
  | "content.write" | "settings.write" | "users.manage" | "audit.read"
  | "approvals.decide" | "pricing.approve";

/** Same table as role_permissions in the database; used only to shape the UI. RLS is the real check. */
const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: ["crm.read", "crm.write", "crm.delete", "crm.import", "crm.export", "content.write", "settings.write", "users.manage", "audit.read", "approvals.decide", "pricing.approve"],
  admin: ["crm.read", "crm.write", "crm.delete", "crm.import", "crm.export", "content.write", "settings.write", "audit.read"],
  sales: ["crm.read", "crm.write", "crm.import", "crm.export"],
  viewer: ["crm.read"],
};

/**
 * The signed-in dashboard user and their role, or a redirect to login.
 * Cached per request so layouts and pages share one lookup.
 */
export const requireStaff = cache(async () => {
  const supabase = await getServerClient();
  if (!supabase) redirect("/admin/login?error=not_configured");
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/admin/login");
  const { data: role, error } = await supabase.rpc("current_role_key");
  if (error || !role) redirect("/admin/login?error=not_admin");
  const r = role as Role;
  const can = (p: Permission) => ROLE_PERMISSIONS[r]?.includes(p) ?? false;
  return { supabase, user: data.user, role: r, can };
});

/** Requires a specific permission (checked again by RLS in the database). */
export async function requirePermission(permission: Permission) {
  const ctx = await requireStaff();
  if (!ctx.can(permission)) redirect("/admin?error=" + encodeURIComponent("You do not have permission for that."));
  return ctx;
}

/**
 * Owner or admin. Used by content, settings and existing admin pages.
 * Every admin page and server action calls this or requirePermission();
 * RLS enforces the same rules at the database level.
 */
export async function requireAdmin() {
  const ctx = await requireStaff();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/admin?error=" + encodeURIComponent("Owner or admin access required."));
  return ctx;
}
