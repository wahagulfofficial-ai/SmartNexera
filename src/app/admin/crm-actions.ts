"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/admin/auth";
import { str } from "@/lib/admin/form-utils";
import { createLead, findContact } from "@/lib/crm/records";
import { normalizeEmail, normalizePhone, normalizeWebsite } from "@/lib/crm/normalize";
import { BILLING_KEYS, CONSENT_KEYS, CURRENCIES, STAGE_KEYS, isStage, stageLabel } from "@/lib/crm/stages";

const uuid = z.string().uuid();

const optional = (max: number) =>
  z.string().trim().max(max).transform((v) => (v ? v : null)).nullable().optional();

const leadFields = z.object({
  name: optional(120),
  businessName: optional(160),
  email: z.string().trim().max(200).transform((v) => v || null).refine((v) => !v || !!normalizeEmail(v), "Email address is not valid"),
  phone: z.string().trim().max(40).transform((v) => v || null),
  website: z.string().trim().max(300).transform((v) => v || null).refine((v) => !v || !!normalizeWebsite(v), "Website is not valid"),
  country: optional(60),
  city: optional(80),
  industry: optional(100),
  jobTitle: optional(120),
  service: optional(100),
  recommendedService: optional(100),
  message: optional(4000),
  notes: optional(8000),
  sourceKey: z.string().trim().regex(/^[a-z0-9_]{2,40}$/).default("manual"),
  sourceDetail: optional(500),
  consent: z.enum(CONSENT_KEYS).default("unknown"),
  stage: z.enum(STAGE_KEYS).default("new_lead"),
  score: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().int().min(0).max(100).nullable()),
  ownerId: z.string().trim().transform((v) => v || null).refine((v) => !v || uuid.safeParse(v).success),
  nextFollowUpAt: z.string().trim().transform((v) => v || null).refine((v) => !v || !Number.isNaN(Date.parse(v)), "Follow-up date is not valid"),
  estimatedValue: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().min(0).max(1e9).nullable()),
  currency: z.enum(CURRENCIES).default("QAR"),
});

function formObject(fd: FormData) {
  const get = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    name: get("name"), businessName: get("businessName"), email: get("email"), phone: get("phone"), website: get("website"),
    country: get("country"), city: get("city"), industry: get("industry"), jobTitle: get("jobTitle"), service: get("service"),
    recommendedService: get("recommendedService"), message: get("message"), notes: get("notes"),
    sourceKey: get("sourceKey") || "manual", sourceDetail: get("sourceDetail"), consent: get("consent") || "unknown",
    stage: get("stage") || "new_lead", score: get("score"), ownerId: get("ownerId"), nextFollowUpAt: get("nextFollowUpAt"),
    estimatedValue: get("estimatedValue"), currency: get("currency") || "QAR",
  };
}

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Please check the form";
/** datetime-local inputs have no zone: they are entered in Qatar time. */
const qatarTime = (v: string | null) => (v ? new Date(/[zZ+]|-\d\d:\d\d$/.test(v) ? v : `${v}:00+03:00`).toISOString() : null);

/* ------------------------------ Create lead ----------------------------- */

export type CreateLeadState = {
  error?: string;
  duplicates?: { kind: "company" | "contact" | "lead"; id: string; label: string; href: string; reason: string }[];
};

export async function createLeadAction(_prev: CreateLeadState, fd: FormData): Promise<CreateLeadState> {
  const { supabase, user } = await requirePermission("crm.write");
  const parsed = leadFields.safeParse(formObject(fd));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = { ...parsed.data, consent: parsed.data.consent === "opted_out" ? ("unknown" as const) : parsed.data.consent };
  if (!d.name && !d.businessName) return { error: "Enter a contact name or a business name." };
  const confirmed = fd.get("confirmDuplicate") === "on";

  if (!confirmed) {
    const duplicates: NonNullable<CreateLeadState["duplicates"]> = [];
    if (d.businessName || d.website) {
      const { data } = await supabase.rpc("find_similar_companies", {
        p_name: d.businessName ?? "", p_website: d.website, p_country: d.country, p_exclude: null,
      });
      for (const c of (data ?? []) as { id: string; name: string; country: string | null; match_reason: string; similarity: number }[]) {
        duplicates.push({
          kind: "company", id: c.id, label: `${c.name}${c.country ? ` (${c.country})` : ""}`, href: `/admin/companies/${c.id}`,
          reason: c.match_reason === "same_website" ? "Same website" : `Similar name (${Math.round(c.similarity * 100)}%)`,
        });
      }
    }
    const contact = await findContact(supabase, normalizeEmail(d.email), normalizePhone(d.phone, d.country));
    if (contact) {
      duplicates.push({ kind: "contact", id: contact.id, label: contact.full_name ?? contact.email ?? "Existing contact", href: `/admin/leads?q=${encodeURIComponent(contact.email ?? contact.phone_e164 ?? "")}`, reason: "Same email or phone" });
    }
    if (duplicates.length) return { duplicates };
  }

  const result = await createLead(
    supabase,
    {
      ...d,
      nextFollowUpAt: qatarTime(d.nextFollowUpAt),
      consentEvidence: d.consent !== "unknown" ? `Recorded manually by ${user.email}` : null,
      createdBy: user.id,
      extra: d.recommendedService ? { recommended_service: d.recommendedService } : undefined,
    },
    { mode: "manual", allowDuplicate: confirmed },
  );
  if (result.status === "error") return { error: result.error };
  if (result.status === "duplicate") {
    return { duplicates: [{ kind: "lead", id: result.leadId, label: "An open lead already exists", href: `/admin/leads/${result.leadId}`, reason: result.reason }] };
  }
  revalidatePath("/admin/leads");
  redirect(`/admin/leads/${result.leadId}?saved=1`);
}

/* ------------------------------ Update lead ----------------------------- */

const updateFields = leadFields
  .omit({ sourceKey: true, sourceDetail: true, jobTitle: true, city: true })
  .extend({
    lostReason: optional(500),
    researchSummary: optional(8000),
    billingStatus: z.enum(BILLING_KEYS).default("none"),
    customerAccepted: z.boolean(),
  });

export async function updateLeadAction(fd: FormData) {
  const { supabase } = await requirePermission("crm.write");
  const id = uuid.parse(str(fd, "id"));
  const back = `/admin/leads/${id}`;
  const parsed = updateFields.safeParse({
    ...formObject(fd),
    lostReason: str(fd, "lostReason", 500),
    researchSummary: str(fd, "researchSummary", 8000),
    billingStatus: str(fd, "billingStatus") || "none",
    customerAccepted: fd.get("customerAccepted") === "on",
  });
  if (!parsed.success) redirect(`${back}?error=${encodeURIComponent(firstIssue(parsed.error))}`);
  const d = parsed.data;

  const { data: current } = await supabase.from("leads").select("customer_accepted_at").eq("id", id).single();
  const row = {
    name: d.name, business_name: d.businessName, email: normalizeEmail(d.email), whatsapp: d.phone, website: normalizeWebsite(d.website),
    country: d.country, industry: d.industry, service: d.service, recommended_service: d.recommendedService, message: d.message,
    notes: d.notes, consent_status: d.consent, stage: d.stage, score: d.score, owner_id: d.ownerId,
    next_follow_up_at: qatarTime(d.nextFollowUpAt), estimated_value: d.estimatedValue, currency: d.currency,
    lost_reason: d.lostReason, research_summary: d.researchSummary, billing_status: d.billingStatus,
    customer_accepted_at: d.customerAccepted ? (current?.customer_accepted_at ?? new Date().toISOString()) : null,
  };
  if (!row.name && !row.business_name) redirect(`${back}?error=${encodeURIComponent("Enter a contact name or a business name.")}`);
  const { error } = await supabase.from("leads").update(row).eq("id", id);
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/leads");
  revalidatePath("/admin/pipeline");
  redirect(`${back}?saved=1`);
}

/** Used by the Kanban board. Returns an error message instead of redirecting. */
export async function moveLeadStage(leadId: string, stage: string): Promise<{ ok: boolean; error?: string }> {
  const { supabase } = await requirePermission("crm.write");
  if (!uuid.safeParse(leadId).success || !isStage(stage)) return { ok: false, error: "Invalid request" };
  const { error } = await supabase.from("leads").update({ stage }).eq("id", leadId);
  if (error) {
    return {
      ok: false,
      error: error.code === "23514" ? `Cannot move to ${stageLabel(stage)}: record the customer's acceptance and billing on the lead first.` : error.message,
    };
  }
  revalidatePath("/admin/pipeline");
  revalidatePath("/admin/leads");
  return { ok: true };
}

export async function quickStage(fd: FormData) {
  const id = str(fd, "id");
  const res = await moveLeadStage(id, str(fd, "stage"));
  const back = str(fd, "back", 300) || "/admin/leads";
  const safeBack = back.startsWith("/admin") ? back : "/admin/leads";
  if (!res.ok) redirect(`${safeBack}${safeBack.includes("?") ? "&" : "?"}error=${encodeURIComponent(res.error ?? "Could not update")}`);
  redirect(safeBack);
}

/* ------------------------------ Notes, opt-out --------------------------- */

export async function addLeadNote(fd: FormData) {
  const { supabase, user } = await requirePermission("crm.write");
  const id = uuid.parse(str(fd, "id"));
  const body = str(fd, "body", 8000);
  if (!body) redirect(`/admin/leads/${id}?error=${encodeURIComponent("Write a note first.")}`);
  const { error } = await supabase.from("lead_activities").insert({ lead_id: id, kind: "note", body, actor_id: user.id });
  if (error) redirect(`/admin/leads/${id}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/admin/leads/${id}`);
  redirect(`/admin/leads/${id}#activity`);
}

export async function recordOptOut(fd: FormData) {
  const { supabase, user } = await requirePermission("crm.write");
  const id = uuid.parse(str(fd, "id"));
  const channel = z.enum(["all", "email", "whatsapp", "phone", "linkedin", "facebook", "instagram", "sms"]).parse(str(fd, "channel") || "all");
  const reason = str(fd, "reason", 500) || null;
  const { data: lead } = await supabase.from("leads").select("contact_id, email, whatsapp, country").eq("id", id).single();
  if (!lead) redirect(`/admin/leads/${id}?error=${encodeURIComponent("Lead not found")}`);
  let contactId = lead.contact_id as string | null;
  const email = normalizeEmail(lead.email);
  const phone = normalizePhone(lead.whatsapp, lead.country);
  if (!contactId && !email && !phone) {
    // Nothing to match on later: just close the lead.
    await supabase.from("leads").update({ stage: "opted_out" }).eq("id", id);
  } else {
    if (!contactId) contactId = (await findContact(supabase, email, phone))?.id ?? null;
    const { error } = await supabase.from("opt_out_records").insert({
      contact_id: contactId, email_normalized: email, phone_e164: phone, channel, reason, source: "manual", recorded_by: user.id,
    });
    if (error) redirect(`/admin/leads/${id}?error=${encodeURIComponent(error.message)}`);
    if (channel === "all") await supabase.from("leads").update({ stage: "opted_out" }).eq("id", id);
  }
  await supabase.from("lead_activities").insert({ lead_id: id, kind: "note", body: `Opt-out recorded (${channel})${reason ? `: ${reason}` : ""}`, actor_id: user.id });
  revalidatePath(`/admin/leads/${id}`);
  redirect(`/admin/leads/${id}?saved=1`);
}

export async function deleteLeadAction(fd: FormData) {
  const { supabase } = await requirePermission("crm.delete");
  const id = uuid.parse(str(fd, "id"));
  const { error } = await supabase.from("leads").delete().eq("id", id);
  if (error) redirect(`/admin/leads/${id}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/leads");
  redirect("/admin/leads?deleted=1");
}

/* ------------------------------ Companies ------------------------------- */

const companyFields = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200),
  website: z.string().trim().max(300).transform((v) => v || null).refine((v) => !v || !!normalizeWebsite(v), "Website is not valid"),
  country: optional(60),
  city: optional(80),
  industry: optional(100),
  phone: optional(40),
  email: z.string().trim().max(200).transform((v) => v || null).refine((v) => !v || !!normalizeEmail(v), "Email address is not valid"),
  address: optional(400),
  notes: optional(8000),
});

export async function updateCompanyAction(fd: FormData) {
  const { supabase } = await requirePermission("crm.write");
  const id = uuid.parse(str(fd, "id"));
  const back = `/admin/companies/${id}`;
  const parsed = companyFields.safeParse(Object.fromEntries(["name", "website", "country", "city", "industry", "phone", "email", "address", "notes"].map((k) => [k, str(fd, k, 8000)])));
  if (!parsed.success) redirect(`${back}?error=${encodeURIComponent(firstIssue(parsed.error))}`);
  const d = parsed.data;
  const { error } = await supabase.from("companies").update({ ...d, website: normalizeWebsite(d.website), email: normalizeEmail(d.email) }).eq("id", id);
  if (error) {
    const msg = error.code === "23505" ? "Another company already uses this website. Merge them instead." : error.message;
    redirect(`${back}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/admin/companies");
  redirect(`${back}?saved=1`);
}

export async function mergeCompaniesAction(fd: FormData) {
  const { supabase } = await requirePermission("crm.delete");
  const keep = uuid.parse(str(fd, "keep"));
  const merge = uuid.parse(str(fd, "merge"));
  const { error } = await supabase.rpc("merge_companies", { p_keep: keep, p_merge: merge });
  if (error) redirect(`/admin/companies/${keep}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/admin/companies");
  redirect(`/admin/companies/${keep}?saved=1`);
}

/* ------------------------------ CSV import ------------------------------ */

export type ImportRow = Record<string, string>;
export type ImportResult = { created: number; merged: number; duplicates: number; failed: { row: number; error: string }[] };

const MAX_IMPORT = 1000;

/** Rows come from the browser preview and are fully re-validated here. */
export async function importLeadsAction(rows: ImportRow[], options: { sourceKey: string; consent: string; skipDuplicates: boolean }): Promise<ImportResult> {
  const { supabase, user } = await requirePermission("crm.import");
  const source = z.string().regex(/^[a-z0-9_]{2,40}$/).catch("csv_import").parse(options.sourceKey);
  const consentKey = z.enum(CONSENT_KEYS).catch("unknown").parse(options.consent);
  // An opt-out must be recorded as an opt-out record, not as an import setting.
  const consent = consentKey === "opted_out" ? "unknown" : consentKey;
  const result: ImportResult = { created: 0, merged: 0, duplicates: 0, failed: [] };
  const list = Array.isArray(rows) ? rows.slice(0, MAX_IMPORT) : [];

  for (let i = 0; i < list.length; i++) {
    const r = list[i] ?? {};
    const pick = (...keys: string[]) => {
      for (const k of keys) if (typeof r[k] === "string" && r[k].trim()) return r[k].trim();
      return "";
    };
    const parsed = leadFields.safeParse({
      name: pick("name", "contact_name", "contact", "full_name", "contact_person"),
      businessName: pick("business_name", "company", "company_name", "business"),
      email: pick("email", "business_email", "email_address"),
      phone: pick("phone", "whatsapp", "mobile", "business_phone", "phone_number"),
      website: pick("website", "url", "site"),
      country: pick("country"),
      city: pick("city"),
      industry: pick("industry", "category", "business_category"),
      jobTitle: pick("job_title", "title", "position"),
      service: pick("service", "interested_service"),
      recommendedService: pick("recommended_service"),
      message: "",
      notes: pick("notes", "note"),
      sourceKey: source,
      sourceDetail: pick("source", "source_detail") || `CSV import by ${user.email}`,
      consent,
      stage: "new_lead",
      score: "",
      ownerId: "",
      nextFollowUpAt: "",
      estimatedValue: "",
      currency: "QAR",
    });
    if (!parsed.success) {
      result.failed.push({ row: i + 2, error: firstIssue(parsed.error) });
      continue;
    }
    const d = parsed.data;
    if (!d.name && !d.businessName) {
      result.failed.push({ row: i + 2, error: "No name or business name" });
      continue;
    }
    const res = await createLead(
      supabase,
      { ...d, createdBy: user.id, consentEvidence: consent !== "unknown" ? d.sourceDetail : null },
      { mode: "manual", allowDuplicate: !options.skipDuplicates },
    );
    if (res.status === "created") result.created++;
    else if (res.status === "merged") result.merged++;
    else if (res.status === "duplicate") result.duplicates++;
    else result.failed.push({ row: i + 2, error: res.error });
  }

  await supabase.rpc("log_audit", {
    p_action: "import", p_entity: "leads", p_entity_id: null,
    p_details: { rows: list.length, ...result, failed: result.failed.length, source },
  });
  revalidatePath("/admin/leads");
  return result;
}
