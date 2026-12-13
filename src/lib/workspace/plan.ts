import "server-only";
import { getPublicClient } from "@/lib/supabase/public";
import { DEFAULT_PLAN, planFromRow, type Plan } from "./billing";

/** The active assistant plan for public pages; the brief's launch offer if the database is unreachable. */
export async function getPublicPlan(): Promise<Plan> {
  try {
    const db = getPublicClient();
    if (!db) return DEFAULT_PLAN;
    const { data } = await db.from("saas_plans").select("*").eq("key", "assistant_standard").eq("is_active", true).maybeSingle();
    return data ? planFromRow(data) : DEFAULT_PLAN;
  } catch {
    return DEFAULT_PLAN;
  }
}
