"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/auth";
import { service } from "@/lib/docmaster/engine";
import { TEMPLATES } from "@/lib/docmaster/templates";

const PATH = "/admin/docmaster";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const fail = (m: string): never => redirect(`${PATH}?error=${encodeURIComponent(m)}`);

function done() {
  revalidatePath(PATH);
  revalidatePath("/app/docs", "layout");
  redirect(`${PATH}?saved=1`);
}

/** Empty means "no limit"; anything that isn't a whole number is refused. */
const limit = z.string().regex(/^\d{0,12}$/).transform((v) => (v === "" ? null : Number(v)));

const planSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  name: z.string().min(1).max(60),
  name_ar: z.string().max(60),
  description: z.string().max(400),
  description_ar: z.string().max(400),
  price: z.string().regex(/^(\d{1,7}(\.\d{1,2})?)?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  jobs_per_month: limit,
  ai_tokens_per_month: limit,
  storage_mb: limit,
  max_file_mb: z.coerce.number().int().min(1).max(50),
  sort: z.coerce.number().int().min(0).max(1000),
});

export async function saveDocPlan(fd: FormData) {
  const { supabase, user } = await requireAdmin();
  const keys = ["key", "name", "name_ar", "description", "description_ar", "price", "currency", "jobs_per_month", "ai_tokens_per_month", "storage_mb", "max_file_mb", "sort"];
  const parsed = planSchema.safeParse(Object.fromEntries(keys.map((k) => [k, k === "currency" ? str(fd, k).toUpperCase() : str(fd, k)])));
  if (!parsed.success) return fail(`Please check this field: ${parsed.error.issues[0]?.path.join(".").replaceAll("_", " ")}`);
  const { price, key, ...v } = parsed.data;
  const db = service();
  const { data: before } = await db.from("dm_plans").select("*").eq("key", key).maybeSingle();
  const makeDefault = fd.get("is_default") === "on";
  const row = {
    ...v, key, price_cents: price === "" ? null : Math.round(Number(price) * 100),
    allow_team_sharing: fd.get("allow_team_sharing") === "on",
    // The plan new customers get must stay available.
    is_active: fd.get("is_active") === "on" || makeDefault || Boolean(before?.is_default),
    updated_at: new Date().toISOString(),
  };
  if (fd.get("create") && before) return fail("A plan with this short name already exists.");
  const { error } = await db.from("dm_plans").upsert(row);
  if (error) { console.error("[docmaster] plan", error.message); return fail("Could not save the plan."); }
  if (makeDefault && !before?.is_default) {
    const { data: old } = await db.from("dm_plans").select("key").eq("is_default", true).maybeSingle();
    if (old) await db.from("dm_plans").update({ is_default: false }).eq("key", old.key);
    const { error: e2 } = await db.from("dm_plans").update({ is_default: true }).eq("key", key);
    if (e2) {
      if (old) await db.from("dm_plans").update({ is_default: true }).eq("key", old.key);
      return fail("The plan was saved, but it could not be made the starting plan.");
    }
  }
  await supabase.rpc("log_audit", { p_action: before ? "update" : "insert", p_entity: "dm_plans", p_entity_id: key, p_details: { before, after: { ...row, is_default: makeDefault || Boolean(before?.is_default) }, by: user.id } });
  done();
}

export async function assignDocPlan(fd: FormData) {
  const { supabase, user } = await requireAdmin();
  const ws = str(fd, "workspace_id");
  const plan = str(fd, "plan_key");
  if (!z.string().uuid().safeParse(ws).success) return fail("Choose a customer.");
  const db = service();
  const { data: p } = await db.from("dm_plans").select("key").eq("key", plan).maybeSingle();
  if (!p) return fail("Choose a plan.");
  const { data: before } = await db.from("dm_workspace_plans").select("plan_key").eq("workspace_id", ws).maybeSingle();
  const { error } = await db.from("dm_workspace_plans").upsert({ workspace_id: ws, plan_key: plan, note: str(fd, "note").slice(0, 400), updated_by: user.id, updated_at: new Date().toISOString() });
  if (error) return fail("Could not change the plan.");
  await supabase.rpc("log_audit", { p_action: "assign_plan", p_entity: "dm_workspace_plans", p_entity_id: ws, p_details: { from: before?.plan_key ?? null, to: plan } });
  done();
}

export async function saveDocSettings(fd: FormData) {
  const { supabase, user } = await requireAdmin();
  const provider = str(fd, "ai_provider");
  const model = str(fd, "ai_model");
  if (!["", "anthropic", "openai"].includes(provider) || !/^[\w.:/-]{0,80}$/.test(model)) return fail("Please check the AI provider and model.");
  if (Boolean(provider) !== Boolean(model)) return fail("Choose a provider and a model together, or leave both empty.");
  const on = new Set(fd.getAll("template").map(String));
  const values = { ai_provider: provider || null, ai_model: model || null, disabled_templates: TEMPLATES.map((t) => t.key).filter((k) => !on.has(k)) };
  const { error } = await service().from("dm_settings").update({ ...values, updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", true);
  if (error) return fail("Could not save the settings.");
  await supabase.rpc("log_audit", { p_action: "update", p_entity: "dm_settings", p_entity_id: "1", p_details: values });
  done();
}
