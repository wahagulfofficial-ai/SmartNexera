import "server-only";
import { requireMember } from "@/lib/workspace/context";
import { canUseAssistant } from "@/lib/workspace/billing";
import { engineConfigured } from "./engine";
import { getDmDictionary } from "./i18n";
import type { Usage } from "./types";

/** Page context for /app/docs. The database applies the same rules to every query. */
export async function requireDocs() {
  const ctx = await requireMember();
  const { data } = await ctx.supabase.rpc("dm_my_usage", { ws: ctx.workspace.id });
  return { ...ctx, ws: ctx.workspace.id, t: getDmDictionary(ctx.locale), canWrite: canUseAssistant(ctx.status), connected: engineConfigured(), usage: (data as Usage | null) ?? null };
}
