import "server-only";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/workspace/context";
import { canUseAssistant } from "@/lib/workspace/billing";
import { getDeskDictionary } from "./i18n";
import { localParts } from "./time";

export const isSalon = (industry: string) => industry === "salon";

/** Signed-in member of a salon workspace. Other businesses go back to their own home page. */
export async function requireDesk() {
  const ctx = await requireMember();
  if (!isSalon(ctx.workspace.industry)) redirect("/app");
  return {
    ...ctx,
    d: getDeskDictionary(ctx.locale),
    writable: canUseAssistant(ctx.status),
    today: localParts(new Date(), ctx.workspace.timeZone).day,
  };
}

/** Settings row, created the first time a salon opens its dashboard. */
export async function deskSettings(ctx: Awaited<ReturnType<typeof requireDesk>>) {
  const { data } = await ctx.supabase.from("fd_settings").select("*").eq("workspace_id", ctx.workspace.id).maybeSingle();
  if (data) return data;
  // The function returns the row: React would answer a second identical read from memory.
  const { data: created, error } = await ctx.supabase.rpc("fd_setup", { ws: ctx.workspace.id });
  if (error || !created) throw new Error(`front desk set-up failed: ${error?.message}`);
  return created;
}
