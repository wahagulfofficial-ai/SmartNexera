import "server-only";
import { redirect } from "next/navigation";
import { getServerClient } from "../supabase/server";

/**
 * Returns a Supabase client for the signed-in admin, or redirects to login.
 * Every admin page and server action calls this; RLS enforces the same rule
 * at the database level, so a bypass here still cannot read private data.
 */
export async function requireAdmin() {
  const supabase = await getServerClient();
  if (!supabase) redirect("/admin/login?error=not_configured");
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/admin/login");
  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error || !isAdmin) redirect("/admin/login?error=not_admin");
  return { supabase, user: data.user };
}
