import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { requireMember } from "@/lib/workspace/context";
import { canUseAssistant } from "@/lib/workspace/billing";
import { DEPARTMENTS, isDepartment, type Department } from "./departments";
import { getFmDictionary } from "./i18n";
import type { KpiRow, Period } from "./kpi";

export const FM_BUCKET = "fm-documents";

/** Page context: the member, what they may see, and the strings. RLS enforces the same rules in the database. */
export async function requireFm() {
  const ctx = await requireMember();
  const isManager = ctx.member.accessRole !== "employee";
  return {
    ...ctx,
    isManager,
    canWrite: canUseAssistant(ctx.status),
    departments: isManager ? [...DEPARTMENTS] : ctx.member.fmDepartments,
    f: getFmDictionary(ctx.locale),
  };
}

export type FmApi = {
  supabase: SupabaseClient;
  userId: string;
  ws: string;
  timeZone: string;
  companyName: string;
  fullName: string | null;
  isManager: boolean;
  departments: Department[];
};

/** The same for API routes, with JSON errors. `write` also needs an active trial or subscription. */
export async function fmApi(opts: { write?: boolean; limit?: { key: string; max: number; minutes: number } } = {}): Promise<FmApi | NextResponse> {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  const supabase = await getServerClient();
  if (!supabase) return fail("not_configured", 503);
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return fail("unauthorized", 401);
  const { data: m } = await supabase
    .from("workspace_members")
    .select("workspace_id, access_role, full_name, fm_departments, workspaces(name, time_zone)")
    .eq("user_id", auth.user.id)
    .eq("status", "active")
    .maybeSingle();
  if (!m) return fail("forbidden", 403);
  if (opts.limit && !rateLimit(`fm:${opts.limit.key}:${auth.user.id}`, opts.limit.max, opts.limit.minutes * 60_000).ok) return fail("rate_limited", 429);
  if (opts.write) {
    const { data: ok } = await supabase.rpc("ws_can_write", { ws: m.workspace_id });
    if (!ok) return fail("inactive", 402);
  }
  const workspace = m.workspaces as unknown as { name: string; time_zone: string } | null;
  const isManager = m.access_role !== "employee";
  return {
    supabase,
    userId: auth.user.id,
    ws: m.workspace_id as string,
    timeZone: workspace?.time_zone ?? "UTC",
    companyName: workspace?.name ?? "",
    fullName: m.full_name as string | null,
    isManager,
    departments: isManager ? [...DEPARTMENTS] : ((m.fm_departments ?? []) as string[]).filter(isDepartment),
  };
}

export async function kpiRows(supabase: SupabaseClient, ws: string, period: Period): Promise<KpiRow[]> {
  const { data, error } = await supabase.rpc("fm_kpi_rows", { ws, p_from: period.from, p_to: period.to });
  // A failed query must not look like "no work done".
  if (error) throw new Error(`fm_kpi_rows: ${error.message}`);
  return (data ?? []) as KpiRow[];
}

export type Option = { id: string; name: string };
export async function fmOptions(supabase: SupabaseClient, ws: string) {
  const [{ data: contractors }, { data: equipment }] = await Promise.all([
    supabase.from("fm_contractors").select("id, name, is_active").eq("workspace_id", ws).order("name"),
    supabase.from("fm_equipment").select("id, tag, name").eq("workspace_id", ws).order("tag").limit(1000),
  ]);
  return {
    contractors: (contractors ?? []) as (Option & { is_active: boolean })[],
    equipment: (equipment ?? []).map((e) => ({ id: e.id as string, name: `${e.tag} · ${e.name}` })),
  };
}

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
