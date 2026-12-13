"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/auth";

const uuid = z.string().uuid();
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function extendTrial(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = `/admin/workspaces/${id}`;
  if (!uuid.safeParse(id).success) fail("/admin/workspaces", "Invalid workspace");
  const days = Number(str(formData, "days"));
  const reason = str(formData, "reason");
  if (!Number.isInteger(days) || days < 1 || days > 90) fail(back, "Days must be between 1 and 90");
  if (reason.length < 10) fail(back, "A reason of at least 10 characters is required");
  const { error } = await supabase.rpc("platform_extend_trial", { ws: id, p_days: days, p_reason: reason.slice(0, 500) });
  if (error) fail(back, error.message.includes("not_in_trial") ? "Only trial or expired-trial workspaces can be extended" : "Could not extend the trial");
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

export async function setWorkspaceStatus(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = `/admin/workspaces/${id}`;
  if (!uuid.safeParse(id).success) fail("/admin/workspaces", "Invalid workspace");
  const status = str(formData, "status") === "suspended" ? "suspended" : "active";
  const reason = str(formData, "reason");
  if (reason.length < 10) fail(back, "A reason of at least 10 characters is required");
  const { error } = await supabase.rpc("platform_set_workspace_status", { ws: id, p_status: status, p_reason: reason.slice(0, 500) });
  if (error) fail(back, "Could not change the workspace status");
  revalidatePath(back);
  redirect(`${back}?saved=1`);
}

const planSchema = z.object({
  name: z.string().min(1).max(80),
  price: z.string().max(12),
  currency: z.string().regex(/^[A-Z]{3}$/),
  billingUnit: z.enum(["per_active_user", "per_workspace"]),
  trialDays: z.coerce.number().int().min(0).max(90),
  graceDays: z.coerce.number().int().min(0).max(60),
  readOnlyDays: z.coerce.number().int().min(0).max(365),
  taxNote: z.string().max(300),
  paymentAccount: z.string().max(60),
  paymentAccountName: z.string().max(120),
  paymentInstructions: z.string().max(1000),
  localCurrency: z.string().regex(/^[A-Z]{3}$/),
  localRate: z.coerce.number().positive().max(100000),
});

export async function savePlan(formData: FormData) {
  const { supabase } = await requireAdmin();
  const parsed = planSchema.safeParse({
    name: str(formData, "name"),
    price: str(formData, "price"),
    currency: str(formData, "currency").toUpperCase(),
    billingUnit: str(formData, "billingUnit"),
    trialDays: str(formData, "trialDays"),
    graceDays: str(formData, "graceDays"),
    readOnlyDays: str(formData, "readOnlyDays"),
    taxNote: str(formData, "taxNote"),
    paymentAccount: str(formData, "paymentAccount"),
    paymentAccountName: str(formData, "paymentAccountName"),
    paymentInstructions: str(formData, "paymentInstructions"),
    localCurrency: str(formData, "localCurrency").toUpperCase() || "QAR",
    localRate: str(formData, "localRate") || "3.64",
  });
  if (!parsed.success) fail("/admin/workspaces", "Please check the plan fields");
  const v = parsed.data;
  let priceCents: number | null = null;
  if (v.price) {
    const n = Number(v.price);
    if (!Number.isFinite(n) || n < 0 || n > 100000) fail("/admin/workspaces", "Price must be a positive number");
    priceCents = Math.round(n * 100);
  }
  // checkout_enabled is deliberately not editable here: it stays off until a
  // payment provider is integrated and tested (Phase 3).
  const { error } = await supabase
    .from("saas_plans")
    .update({
      name: v.name,
      price_cents: priceCents,
      currency: v.currency,
      billing_unit: v.billingUnit,
      trial_days: v.trialDays,
      grace_days: v.graceDays,
      read_only_days: v.readOnlyDays,
      tax_note: v.taxNote || null,
      payment_account: v.paymentAccount || null,
      payment_account_name: v.paymentAccountName || null,
      payment_instructions: v.paymentInstructions || null,
      local_currency: v.localCurrency,
      local_rate: v.localRate,
    })
    .eq("key", "assistant_standard");
  if (error) fail("/admin/workspaces", "Could not save the plan");
  revalidatePath("/", "layout");
  redirect("/admin/workspaces?saved=1");
}

export async function confirmPayment(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = str(formData, "back").startsWith("/admin/workspaces") ? str(formData, "back") : "/admin/workspaces";
  if (!uuid.safeParse(id).success) fail(back, "Invalid payment");
  const { error } = await supabase.rpc("platform_confirm_payment", { p_id: id, p_note: str(formData, "note").slice(0, 500) });
  if (error) fail(back, error.message.includes("already_reviewed") ? "This payment was already reviewed" : "Could not confirm the payment");
  revalidatePath("/admin/workspaces", "layout");
  redirect(`${back}?saved=1`);
}

export async function rejectPayment(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = str(formData, "back").startsWith("/admin/workspaces") ? str(formData, "back") : "/admin/workspaces";
  if (!uuid.safeParse(id).success) fail(back, "Invalid payment");
  const reason = str(formData, "reason");
  if (reason.length < 5) fail(back, "A reason is required to reject a payment");
  const { error } = await supabase.rpc("platform_reject_payment", { p_id: id, p_reason: reason.slice(0, 500) });
  if (error) fail(back, error.message.includes("already_reviewed") ? "This payment was already reviewed" : "Could not reject the payment");
  revalidatePath("/admin/workspaces", "layout");
  redirect(`${back}?saved=1`);
}
