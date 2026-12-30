"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAppLocale, requireMember, requireUser, requireWorkspaceAdmin } from "@/lib/workspace/context";
import { sendInvitationEmail, sendPaymentSubmittedEmail } from "@/lib/workspace/email";
import { formatMoney } from "@/lib/workspace/billing";
import { COMPANY_SIZES, INDUSTRIES, WORKSPACE_LANGUAGES } from "@/lib/workspace/role-packs";
import { getServerClient } from "@/lib/supabase/server";
import { isDepartment } from "@/lib/fm/departments";
import { zonedLocalToUtc } from "@/lib/workspace/time";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const uuid = z.string().uuid();

/** Turns a database exception into a short code for the UI. */
function code(err: { message?: string } | null) {
  const m = err?.message ?? "";
  const known = [
    "forbidden", "already_in_workspace", "email_not_verified", "invalid_invitation", "email_mismatch",
    "already_member", "only_owner_can_invite_admin", "cannot_change_own_role", "owner_is_protected",
    "only_owner_manages_admins", "invalid_job_role", "invalid_department", "duplicate_reference",
    "too_many_pending", "payments_not_configured", "username_taken", "invalid_username", "reference_required", "suspended", "row-level security",
  ];
  const hit = known.find((k) => m.includes(k));
  return hit === "row-level security" ? "forbidden" : hit ?? "error";
}

function back(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
}

/* ----------------------------- Onboarding ----------------------------- */

const workspaceSchema = z.object({
  name: z.string().min(2).max(120),
  industry: z.enum(INDUSTRIES),
  country: z.string().max(60),
  timeZone: z.string().min(1).max(60),
  language: z.enum(WORKSPACE_LANGUAGES),
  size: z.union([z.enum(COMPANY_SIZES), z.literal("")]),
});

export async function createWorkspace(formData: FormData) {
  const { supabase, user } = await requireUser("/app/onboarding");
  const parsed = workspaceSchema.safeParse({
    name: str(formData, "name"),
    industry: str(formData, "industry"),
    country: str(formData, "country"),
    timeZone: str(formData, "timeZone") || "Asia/Qatar",
    language: str(formData, "language") || "en",
    size: str(formData, "size"),
  });
  const kind: Record<string, string> = str(formData, "industry") === "salon" ? { type: "salon" } : {};
  if (!parsed.success) back("/app/onboarding", { ...kind, error: "validation" });
  const v = parsed.data;
  const { error } = await supabase.rpc("create_workspace", {
    p_name: v.name,
    p_industry: v.industry,
    p_country: v.country,
    p_time_zone: v.timeZone,
    p_language: v.language,
    p_company_size: v.size,
    p_full_name: str(formData, "fullName").slice(0, 120),
    p_job_role: str(formData, "jobRole") || "ceo",
  });
  if (error && code(error) !== "already_in_workspace") back("/app/onboarding", { ...kind, error: code(error) });
  const technical = str(formData, "technicalDepartment");
  if (!error && isDepartment(technical)) {
    const { data: me } = await supabase.from("workspace_members").select("id").eq("user_id", user.id).eq("status", "active").maybeSingle();
    if (me) await supabase.rpc("set_member_fm_departments", { p_member: me.id, p_departments: [technical] });
  }
  redirect("/app");
}

export async function acceptInvitation(formData: FormData) {
  const token = str(formData, "token");
  const { supabase } = await requireUser(`/app/invite/${encodeURIComponent(token)}`);
  if (!/^[a-f0-9]{64}$/.test(token)) back(`/app/invite/${encodeURIComponent(token)}`, { error: "invalid_invitation" });
  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) back(`/app/invite/${token}`, { error: code(error) });
  redirect("/app");
}

/* -------------------------------- Tasks -------------------------------- */

const taskSchema = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().max(4000),
  due: z.string().max(40),
  priority: z.enum(["low", "normal", "high"]),
  visibility: z.enum(["private", "team"]),
  assignee: z.string().max(40),
});

export async function createTask(formData: FormData) {
  const { supabase, workspace, user } = await requireMember();
  const parsed = taskSchema.safeParse({
    title: str(formData, "title"),
    notes: str(formData, "notes"),
    due: str(formData, "due"),
    priority: str(formData, "priority") || "normal",
    visibility: str(formData, "visibility") || "private",
    assignee: str(formData, "assignee"),
  });
  if (!parsed.success) back("/app/tasks", { error: "validation" });
  const v = parsed.data;
  const due = v.due ? zonedLocalToUtc(v.due, workspace.timeZone) : null;
  const { error } = await supabase.from("workspace_tasks").insert({
    workspace_id: workspace.id,
    created_by: user.id,
    assignee_id: uuid.safeParse(v.assignee).success ? v.assignee : user.id,
    title: v.title,
    notes: v.notes || null,
    due_at: due ? due.toISOString() : null,
    priority: v.priority,
    visibility: v.visibility,
  });
  if (error) back("/app/tasks", { error: code(error) });
  revalidatePath("/app", "layout");
  back("/app/tasks", { saved: "1" });
}

export async function setTaskStatus(formData: FormData) {
  const { supabase } = await requireMember();
  const id = str(formData, "id");
  const status = str(formData, "status") === "done" ? "done" : "open";
  if (!uuid.safeParse(id).success) return;
  const { error } = await supabase
    .from("workspace_tasks")
    .update({ status, completed_at: status === "done" ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) back(str(formData, "back") || "/app/tasks", { error: code(error) });
  revalidatePath("/app", "layout");
}

export async function deleteTask(formData: FormData) {
  const { supabase } = await requireMember();
  const id = str(formData, "id");
  if (!uuid.safeParse(id).success) return;
  await supabase.from("workspace_tasks").delete().eq("id", id);
  revalidatePath("/app", "layout");
}

/* -------------------------------- Team --------------------------------- */

export type InviteState = { ok: boolean; error?: string; link?: string; emailed?: boolean };

const inviteSchema = z.object({
  email: z.string().email().max(200),
  accessRole: z.enum(["admin", "manager", "employee"]),
  jobRole: z.string().min(2).max(50),
  department: z.string().max(40),
  fullName: z.string().max(120),
});

export async function inviteMember(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const { supabase, workspace, member } = await requireWorkspaceAdmin();
  const parsed = inviteSchema.safeParse({
    email: str(formData, "email").toLowerCase(),
    accessRole: str(formData, "accessRole") || "employee",
    jobRole: str(formData, "jobRole") || "other",
    department: str(formData, "department"),
    fullName: str(formData, "fullName"),
  });
  if (!parsed.success) return { ok: false, error: "validation" };
  const v = parsed.data;
  const { data: token, error } = await supabase.rpc("create_invitation", {
    ws: workspace.id,
    p_email: v.email,
    p_access_role: v.accessRole,
    p_job_role: v.jobRole,
    p_department: uuid.safeParse(v.department).success ? v.department : null,
    p_full_name: v.fullName,
  });
  if (error || typeof token !== "string") return { ok: false, error: code(error) };
  const link = `${await origin()}/app/invite/${token}`;
  const mail = await sendInvitationEmail({ to: v.email, companyName: workspace.name, inviterName: member.fullName, link });
  revalidatePath("/app/team");
  return { ok: true, link, emailed: mail.sent };
}

export async function updateMember(formData: FormData) {
  const { supabase } = await requireWorkspaceAdmin();
  const id = str(formData, "id");
  if (!uuid.safeParse(id).success) back("/app/team", { error: "validation" });
  const dept = str(formData, "department");
  const { error } = await supabase.rpc("update_member", {
    p_member: id,
    p_access_role: str(formData, "accessRole"),
    p_job_role: str(formData, "jobRole"),
    p_department: uuid.safeParse(dept).success ? dept : null,
    p_status: str(formData, "status") === "deactivated" ? "deactivated" : "active",
    p_title: str(formData, "title").slice(0, 120),
  });
  if (error) back("/app/team", { error: code(error) });
  if (formData.has("fmAccess")) {
    const { error: accessError } = await supabase.rpc("set_member_fm_departments", {
      p_member: id,
      p_departments: formData.getAll("fmDepartments").filter(isDepartment),
    });
    if (accessError) back("/app/team", { error: code(accessError) });
  }
  revalidatePath("/app/team");
  back("/app/team", { saved: "1" });
}

export async function revokeInvitation(formData: FormData) {
  const { supabase } = await requireWorkspaceAdmin();
  const id = str(formData, "id");
  if (!uuid.safeParse(id).success) return;
  const { error } = await supabase.rpc("revoke_invitation", { p_id: id });
  if (error) back("/app/team", { error: code(error) });
  revalidatePath("/app/team");
}

export async function addDepartment(formData: FormData) {
  const { supabase, workspace } = await requireWorkspaceAdmin();
  const name = str(formData, "name").slice(0, 80);
  if (!name) back("/app/team", { error: "validation" });
  const { error } = await supabase.rpc("upsert_department", { ws: workspace.id, p_name: name });
  if (error) back("/app/team", { error: code(error) });
  revalidatePath("/app/team");
  back("/app/team", { saved: "1" });
}

export async function addCustomRole(formData: FormData) {
  const { supabase, workspace } = await requireWorkspaceAdmin();
  const label = str(formData, "label").slice(0, 80);
  if (label.length < 2) back("/app/team", { error: "validation" });
  const { error } = await supabase.rpc("add_custom_job_role", {
    ws: workspace.id,
    p_label: label,
    p_responsibilities: str(formData, "responsibilities").slice(0, 1500),
  });
  if (error) back("/app/team", { error: code(error) });
  revalidatePath("/app/team");
  back("/app/team", { saved: "1" });
}

/* ------------------------------ Payments ------------------------------- */

export async function submitPayment(formData: FormData) {
  const { supabase, workspace } = await requireWorkspaceAdmin();
  const months = Number(str(formData, "months"));
  const reference = str(formData, "reference").slice(0, 120);
  if (![1, 3, 6, 12].includes(months) || reference.length < 3) back("/app/billing", { error: "validation" });
  const { data: id, error } = await supabase.rpc("submit_payment", {
    ws: workspace.id,
    p_months: months,
    p_reference: reference,
    p_payer_name: str(formData, "payerName").slice(0, 120),
    p_note: str(formData, "note").slice(0, 500),
  });
  if (error || !id) back("/app/billing", { error: code(error) });
  const { data: pay } = await supabase
    .from("workspace_payments")
    .select("amount_cents, currency, local_amount, local_currency, months, seats")
    .eq("id", id)
    .maybeSingle();
  if (pay) {
    await sendPaymentSubmittedEmail({
      companyName: workspace.name,
      reference,
      amount: formatMoney(pay.amount_cents, pay.currency),
      localAmount: `${Number(pay.local_amount).toFixed(2)} ${pay.local_currency}`,
      months: pay.months,
      seats: pay.seats,
      adminUrl: `${await origin()}/admin/workspaces/${workspace.id}`,
    });
  }
  revalidatePath("/app/billing");
  back("/app/billing", { submitted: "1" });
}

/* ------------------------------ Settings ------------------------------- */

export async function updateWorkspaceSettings(formData: FormData) {
  const { supabase, workspace } = await requireWorkspaceAdmin();
  const parsed = workspaceSchema.safeParse({
    name: str(formData, "name"),
    industry: str(formData, "industry"),
    country: str(formData, "country"),
    timeZone: str(formData, "timeZone") || workspace.timeZone,
    language: str(formData, "language") || "en",
    size: str(formData, "size"),
  });
  if (!parsed.success) back("/app/settings", { error: "validation" });
  const v = parsed.data;
  const { error } = await supabase.rpc("update_workspace_settings", {
    ws: workspace.id,
    p_name: v.name,
    p_industry: v.industry,
    p_country: v.country,
    p_time_zone: v.timeZone,
    p_language: v.language,
    p_company_size: v.size,
  });
  if (error) back("/app/settings", { error: code(error) });
  revalidatePath("/app", "layout");
  back("/app/settings", { saved: "1" });
}

export async function updateProfile(formData: FormData) {
  const { supabase, workspace } = await requireMember();
  const { error } = await supabase.rpc("update_my_profile", {
    ws: workspace.id,
    p_full_name: str(formData, "fullName").slice(0, 120),
    p_title: str(formData, "title").slice(0, 120),
  });
  if (error) back("/app/account", { error: code(error) });
  const { error: detailsError } = await supabase.rpc("save_my_details", {
    p_username: str(formData, "username").slice(0, 40),
    p_mobile: str(formData, "mobile").slice(0, 30),
    p_country: str(formData, "country").slice(0, 60),
  });
  if (detailsError) back("/app/account", { error: code(detailsError) });
  revalidatePath("/app", "layout");
  back("/app/account", { saved: "1" });
}

export async function signOutApp() {
  const supabase = await getServerClient();
  await supabase?.auth.signOut();
  redirect(`/${await getAppLocale()}/sign-in`);
}
