"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { normalizePhone } from "@/lib/crm/normalize";
import { deskSettings, requireDesk } from "@/lib/desk/server";
import { timeToMinutes } from "@/lib/desk/time";
import { zonedLocalToUtc } from "@/lib/workspace/time";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(v)));

function back(path: string, params: Record<string, string>): never {
  const url = new URL(path, "http://x");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  redirect(url.pathname + url.search);
}

/** A short code for the page to show in the reader's language. */
function code(err: { message?: string; code?: string } | null) {
  const m = err?.message ?? "";
  if (err?.code === "42501" || m.includes("row-level security") || m.includes("forbidden")) return "forbidden";
  if (err?.code === "23505" && m.includes("slug")) return "slug_taken";
  return ["already_answered", "time_passed"].find((k) => m.includes(k)) ?? "error";
}

/** Only pages of the dashboard, so a form can never send someone elsewhere. */
const safeBack = (v: string, fallback: string) => (/^\/app(\/desk\/[a-z0-9/-]+)?(\?[a-z=-]*)?$/.test(v) ? v : fallback);

export async function switchLanguage() {
  const jar = await cookies();
  jar.set("NEXT_LOCALE", jar.get("NEXT_LOCALE")?.value === "ar" ? "en" : "ar", { path: "/", maxAge: 31536000, sameSite: "lax" });
  revalidatePath("/app", "layout");
}

/* ------------------------------ Requests ------------------------------- */

export async function answerRequest(formData: FormData) {
  const { supabase, workspace } = await requireDesk();
  const id = str(formData, "id");
  const action = str(formData, "action");
  if (!uuid.safeParse(id).success) back("/app/desk/requests", { error: "validation" });
  const time = action === "suggest" ? zonedLocalToUtc(str(formData, "time"), workspace.timeZone) : null;
  if (action === "suggest" && !time) back("/app/desk/requests", { error: "validation" });
  const { error } = await supabase.rpc("fd_answer_request", { p_id: id, p_action: action, p_time: time?.toISOString() ?? null });
  revalidatePath("/app", "layout");
  if (error) back("/app/desk/requests", { error: code(error) });
  back("/app/desk/requests", { show: action === "confirm" ? "confirmed" : action === "decline" ? "past" : "waiting", answered: id });
}

/* ------------------------ Enquiries and follow-ups ---------------------- */

/** Reads name and phone from a form and returns the customer's id, adding them if new. */
async function customerFrom(formData: FormData, page: string) {
  const { supabase, workspace } = await requireDesk();
  const name = str(formData, "name").slice(0, 120);
  const phone = normalizePhone(str(formData, "phone"), workspace.country);
  if (!phone) back(page, { error: "phone" });
  if (!name) back(page, { error: "validation" });
  const { data, error } = await supabase.rpc("fd_customer_for", { ws: workspace.id, p_name: name, p_phone: phone });
  if (error || !data) back(page, { error: code(error) });
  return data as string;
}

export async function addEnquiry(formData: FormData) {
  const page = "/app/desk/enquiries";
  const { supabase, workspace, user } = await requireDesk();
  const question = str(formData, "question").slice(0, 1000);
  const channel = z.enum(["phone", "whatsapp", "instagram", "walk_in", "other"]).safeParse(str(formData, "channel"));
  if (!question || !channel.success) back(page, { error: "validation" });
  const customer = await customerFrom(formData, page);
  const { error } = await supabase.from("fd_enquiries").insert({ workspace_id: workspace.id, customer_id: customer, question, channel: channel.data, created_by: user.id });
  if (error) back(page, { error: code(error) });
  revalidatePath("/app", "layout");
  back(page, { saved: "1" });
}

export async function setEnquiryStatus(formData: FormData) {
  const page = "/app/desk/enquiries";
  const { supabase } = await requireDesk();
  const id = uuid.safeParse(str(formData, "id"));
  const status = z.enum(["new", "replied", "closed"]).safeParse(str(formData, "status"));
  if (!id.success || !status.success) back(page, { error: "validation" });
  const { data, error } = await supabase.from("fd_enquiries").update({ status: status.data }).eq("id", id.data).select("id");
  if (error || !data?.length) back(page, { error: error ? code(error) : "forbidden" });
  revalidatePath("/app", "layout");
}

export async function addFollowUp(formData: FormData) {
  const { supabase, workspace, user } = await requireDesk();
  const page = safeBack(str(formData, "back"), "/app/desk/follow-ups");
  const reason = str(formData, "reason").slice(0, 300);
  const due = day.safeParse(str(formData, "due"));
  if (!reason || !due.success) back(page, { error: "validation" });
  const known = uuid.safeParse(str(formData, "customer"));
  const customer = known.success ? known.data : await customerFrom(formData, page);
  const assignee = uuid.safeParse(str(formData, "assignee"));
  const { error } = await supabase.from("fd_followups").insert({
    workspace_id: workspace.id, customer_id: customer, reason, due_on: due.data, assignee_id: assignee.success ? assignee.data : null, created_by: user.id,
  });
  if (error) back(page, { error: code(error) });
  revalidatePath("/app", "layout");
  back(page, { saved: "1" });
}

export async function setFollowUpStatus(formData: FormData) {
  const page = "/app/desk/follow-ups";
  const { supabase } = await requireDesk();
  const id = uuid.safeParse(str(formData, "id"));
  const done = str(formData, "status") === "done";
  if (!id.success) back(page, { error: "validation" });
  const { data, error } = await supabase.from("fd_followups").update({ status: done ? "done" : "open", done_at: done ? new Date().toISOString() : null }).eq("id", id.data).select("id");
  if (error || !data?.length) back(page, { error: error ? code(error) : "forbidden" });
  revalidatePath("/app", "layout");
}

/* ------------------------------ Customers ------------------------------ */

export async function saveCustomer(formData: FormData) {
  const { supabase } = await requireDesk();
  const id = uuid.safeParse(str(formData, "id"));
  if (!id.success) back("/app/desk/customers", { error: "validation" });
  const page = `/app/desk/customers/${id.data}`;
  const name = str(formData, "name").slice(0, 120);
  if (!name) back(page, { error: "validation" });
  const { data, error } = await supabase.from("fd_customers").update({ name, notes: str(formData, "notes").slice(0, 2000) || null }).eq("id", id.data).select("id");
  if (error || !data?.length) back(page, { error: error ? code(error) : "forbidden" });
  revalidatePath("/app", "layout");
  back(page, { saved: "1" });
}

export async function deleteCustomer(formData: FormData) {
  const { supabase, isAdmin } = await requireDesk();
  const id = uuid.safeParse(str(formData, "id"));
  if (!id.success || !isAdmin) back("/app/desk/customers", { error: "forbidden" });
  const { data, error } = await supabase.from("fd_customers").delete().eq("id", id.data).select("id");
  if (error || !data?.length) back("/app/desk/customers", { error: error ? code(error) : "forbidden" });
  revalidatePath("/app", "layout");
  back("/app/desk/customers", { saved: "1" });
}

/* ------------------------------- Settings ------------------------------ */

const SETTINGS = "/app/desk/settings";

async function requireDeskAdmin() {
  const ctx = await requireDesk();
  if (!ctx.isAdmin) redirect("/app?error=forbidden");
  await deskSettings(ctx);
  return ctx;
}

export async function saveBookingPage(formData: FormData) {
  const { supabase, workspace } = await requireDeskAdmin();
  const slug = str(formData, "slug").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) back(SETTINGS, { error: "slug" });
  const whatsapp = str(formData, "whatsapp") ? normalizePhone(str(formData, "whatsapp"), workspace.country) : null;
  if (str(formData, "whatsapp") && !whatsapp) back(SETTINGS, { error: "phone" });
  const alert = str(formData, "alert").toLowerCase();
  if (alert && !z.string().email().max(200).safeParse(alert).success) back(SETTINGS, { error: "validation" });
  const enabled = formData.get("enabled") === "on";
  if (enabled) {
    const { count } = await supabase.from("fd_services").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("active", true);
    if (!count) back(SETTINGS, { error: "service_first" });
  }
  const { data, error } = await supabase.from("fd_settings").update({
    slug, whatsapp, alert_email: alert || null, booking_enabled: enabled,
    intro_en: str(formData, "introEn").slice(0, 400) || null, intro_ar: str(formData, "introAr").slice(0, 400) || null,
  }).eq("workspace_id", workspace.id).select("slug");
  if (error || !data?.length) back(SETTINGS, { error: error ? code(error) : "forbidden" });
  revalidatePath("/app", "layout");
  back(SETTINGS, { saved: "1" });
}

export async function addService(formData: FormData) {
  const { supabase, workspace } = await requireDeskAdmin();
  const en = str(formData, "nameEn").slice(0, 100);
  const ar = str(formData, "nameAr").slice(0, 100);
  if (!en && !ar) back(SETTINGS, { error: "validation" });
  const { error } = await supabase.from("fd_services").insert({ workspace_id: workspace.id, name_en: en || ar, name_ar: ar || null });
  if (error) back(SETTINGS, { error: code(error) });
  revalidatePath("/app", "layout");
  back(SETTINGS, { saved: "1" });
}

export async function changeService(formData: FormData) {
  const { supabase } = await requireDeskAdmin();
  const id = uuid.safeParse(str(formData, "id"));
  if (!id.success) back(SETTINGS, { error: "validation" });
  const { data, error } = str(formData, "action") === "remove"
    ? await supabase.from("fd_services").delete().eq("id", id.data).select("id")
    : await supabase.from("fd_services").update({ active: str(formData, "action") === "show" }).eq("id", id.data).select("id");
  if (error || !data?.length) back(SETTINGS, { error: error ? code(error) : "forbidden" });
  revalidatePath("/app", "layout");
}

export async function saveHours(formData: FormData) {
  const { supabase, workspace } = await requireDeskAdmin();
  const rows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => {
    const open = timeToMinutes(str(formData, `open${weekday}`));
    // Midnight as a closing time means the end of the day.
    const close = timeToMinutes(str(formData, `close${weekday}`)) || 1440;
    return { workspace_id: workspace.id, weekday, closed: formData.get(`closed${weekday}`) === "on", open_min: open ?? 540, close_min: close };
  });
  if (rows.some((r) => r.close_min <= r.open_min)) back(SETTINGS, { error: "hours" });
  const { error } = await supabase.from("fd_hours").upsert(rows, { onConflict: "workspace_id,weekday" });
  if (error) back(SETTINGS, { error: code(error) });
  revalidatePath("/app", "layout");
  back(SETTINGS, { saved: "1" });
}
