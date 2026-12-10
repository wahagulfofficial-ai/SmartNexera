import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeCompanyName, normalizeDomain, normalizeEmail, normalizePhone, normalizeWebsite } from "./normalize";
import { SALES_STAGES, type ConsentKey } from "./stages";

/**
 * Shared CRM write logic used by the website forms, the AI chat, manual
 * entry and CSV import. Works with either the service-role client (public
 * endpoints, after validation) or the signed-in user's client (RLS applies).
 */

export type LeadDraft = {
  name?: string | null;
  businessName?: string | null;
  email?: string | null;
  phone?: string | null; // WhatsApp or phone
  website?: string | null;
  country?: string | null;
  city?: string | null;
  industry?: string | null;
  jobTitle?: string | null;
  service?: string | null;
  message?: string | null;
  notes?: string | null;
  sourceKey: string;
  sourceDetail?: string | null;
  consent?: ConsentKey;
  consentEvidence?: string | null;
  stage?: string;
  score?: number | null;
  ownerId?: string | null;
  nextFollowUpAt?: string | null;
  estimatedValue?: number | null;
  currency?: string;
  createdBy?: string | null;
  /** Extra raw columns for the leads table (tracking fields from the website). */
  extra?: Record<string, unknown>;
};

export type LeadResult =
  | { status: "created"; leadId: string; companyId: string | null; contactId: string | null }
  | { status: "merged"; leadId: string; companyId: string | null; contactId: string | null }
  | { status: "duplicate"; leadId: string; reason: string }
  | { status: "error"; error: string };

const clean = (v: string | null | undefined, max: number) => {
  const s = (v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

const OPEN_STAGES = SALES_STAGES.filter((s) => s.open).map((s) => s.key);

export async function findCompany(db: SupabaseClient, name: string | null, website: string | null, country: string | null) {
  const domain = normalizeDomain(website);
  if (domain) {
    const { data } = await db.from("companies").select("id").eq("domain", domain).maybeSingle();
    if (data) return { id: data.id as string, matchedBy: "website" as const };
  }
  const norm = normalizeCompanyName(name);
  if (norm) {
    let q = db.from("companies").select("id, country").eq("normalized_name", norm).limit(5);
    if (country) q = q.or(`country.is.null,country.ilike."${country.replace(/[",()*%\\]/g, "")}"`);
    const { data } = await q;
    if (data && data.length) return { id: data[0].id as string, matchedBy: "name" as const };
  }
  return null;
}

export async function findOrCreateCompany(
  db: SupabaseClient,
  d: Pick<LeadDraft, "businessName" | "website" | "country" | "city" | "industry" | "sourceKey" | "sourceDetail" | "createdBy">,
): Promise<string | null> {
  const name = clean(d.businessName, 200);
  const website = normalizeWebsite(d.website);
  if (!name && !website) return null;
  const found = await findCompany(db, name, website, clean(d.country, 60));
  if (found) {
    // Fill gaps on the existing record without overwriting anything.
    const { data: existing } = await db.from("companies").select("website, country, city, industry").eq("id", found.id).single();
    const patch: Record<string, unknown> = {};
    if (existing && !existing.website && website) patch.website = website;
    if (existing && !existing.country && d.country) patch.country = clean(d.country, 60);
    if (existing && !existing.city && d.city) patch.city = clean(d.city, 80);
    if (existing && !existing.industry && d.industry) patch.industry = clean(d.industry, 100);
    if (Object.keys(patch).length) await db.from("companies").update(patch).eq("id", found.id);
    return found.id;
  }
  const row = {
    name: name ?? normalizeDomain(website)!,
    website,
    country: clean(d.country, 60),
    city: clean(d.city, 80),
    industry: clean(d.industry, 100),
    source_key: d.sourceKey,
    source_detail: clean(d.sourceDetail, 500),
    created_by: d.createdBy ?? null,
  };
  const { data, error } = await db.from("companies").insert(row).select("id").single();
  if (error) {
    // Another request created it at the same moment: use that one.
    const again = await findCompany(db, name, website, row.country);
    if (again) return again.id;
    throw new Error(`company: ${error.message}`);
  }
  return data.id as string;
}

export async function findContact(db: SupabaseClient, email: string | null, phoneE164: string | null) {
  if (email) {
    const { data } = await db.from("contacts").select("id, company_id, full_name, job_title, phone_e164, email").eq("email_normalized", email).maybeSingle();
    if (data) return data;
  }
  if (phoneE164) {
    const { data } = await db.from("contacts").select("id, company_id, full_name, job_title, phone_e164, email").eq("phone_e164", phoneE164).maybeSingle();
    if (data) return data;
  }
  return null;
}

export async function findOrCreateContact(
  db: SupabaseClient,
  d: Pick<LeadDraft, "name" | "email" | "phone" | "country" | "jobTitle" | "createdBy">,
  companyId: string | null,
): Promise<string | null> {
  const email = normalizeEmail(d.email);
  const phoneE164 = normalizePhone(d.phone, d.country);
  const fullName = clean(d.name, 120);
  if (!email && !phoneE164 && !fullName) return null;

  const found = await findContact(db, email, phoneE164);
  if (found) {
    const patch: Record<string, unknown> = {};
    if (!found.company_id && companyId) patch.company_id = companyId;
    if (!found.full_name && fullName) patch.full_name = fullName;
    if (!found.job_title && d.jobTitle) patch.job_title = clean(d.jobTitle, 120);
    if (!found.phone_e164 && phoneE164) {
      patch.phone_e164 = phoneE164;
      patch.phone = clean(d.phone, 40);
      patch.whatsapp = clean(d.phone, 40);
    }
    if (!found.email && email) patch.email = email;
    if (Object.keys(patch).length) await db.from("contacts").update(patch).eq("id", found.id);
    return found.id as string;
  }
  // A contact with only a name and no way to reach them is kept on the lead, not as a contact.
  if (!email && !phoneE164) return null;
  const { data, error } = await db
    .from("contacts")
    .insert({
      company_id: companyId,
      full_name: fullName,
      job_title: clean(d.jobTitle, 120),
      email,
      phone: clean(d.phone, 40),
      whatsapp: clean(d.phone, 40),
      phone_e164: phoneE164,
      created_by: d.createdBy ?? null,
    })
    .select("id")
    .single();
  if (error) {
    const again = await findContact(db, email, phoneE164);
    if (again) return again.id as string;
    throw new Error(`contact: ${error.message}`);
  }
  return data.id as string;
}

/** An open lead for the same contact or, without a contact, the same company. */
export async function findOpenLead(db: SupabaseClient, contactId: string | null, companyId: string | null) {
  if (!contactId && !companyId) return null;
  let q = db.from("leads").select("id, stage").in("stage", OPEN_STAGES).order("created_at", { ascending: false }).limit(1);
  // Same person, or (when there is no contact person) any open lead for the same company.
  q = contactId ? q.eq("contact_id", contactId) : q.eq("company_id", companyId!);
  const { data } = await q;
  return data?.[0] ?? null;
}

/**
 * Creates a lead with its company and contact, avoiding duplicates.
 * - mode "inbound": a new enquiry from someone who already has an open lead
 *   is added to that lead's history instead of creating a second lead.
 * - mode "manual": an existing open lead is reported as a duplicate unless
 *   allowDuplicate is set.
 */
export async function createLead(
  db: SupabaseClient,
  d: LeadDraft,
  opts: { mode: "inbound" | "manual"; allowDuplicate?: boolean },
): Promise<LeadResult> {
  try {
    const companyId = await findOrCreateCompany(db, d);
    const contactId = await findOrCreateContact(db, d, companyId);
    const existing = opts.allowDuplicate ? null : await findOpenLead(db, contactId, companyId);

    if (existing && opts.mode === "manual") {
      return { status: "duplicate", leadId: existing.id, reason: contactId ? "same contact" : "same company" };
    }

    if (contactId && d.consent && d.consent !== "unknown") {
      await db.from("communication_consents").insert({
        contact_id: contactId,
        channel: "all",
        basis: d.consent,
        evidence: clean(d.consentEvidence, 1000),
        recorded_by: d.createdBy ?? null,
      });
    }

    if (existing) {
      const body = [
        `New enquiry via ${d.sourceKey}`,
        d.service && `Service: ${d.service}`,
        d.message && `Message: ${d.message}`,
      ].filter(Boolean).join("\n");
      await db.from("lead_activities").insert({ lead_id: existing.id, kind: "system", body: body.slice(0, 8000), actor_label: d.sourceKey });
      await db.from("notifications").insert({
        kind: "repeat_enquiry",
        title: `Repeat enquiry: ${d.businessName || d.name || "existing lead"}`,
        body: (d.message ?? d.service ?? "").slice(0, 300) || null,
        link: `/admin/leads/${existing.id}`,
      });
      return { status: "merged", leadId: existing.id, companyId, contactId };
    }

    const phone = clean(d.phone, 32);
    const row: Record<string, unknown> = {
      name: clean(d.name, 120),
      business_name: clean(d.businessName, 160),
      email: normalizeEmail(d.email),
      whatsapp: phone,
      website: normalizeWebsite(d.website),
      country: clean(d.country, 60),
      industry: clean(d.industry, 100),
      service: clean(d.service, 100),
      message: clean(d.message, 4000),
      notes: clean(d.notes, 8000),
      source: d.sourceKey,
      lead_source_key: d.sourceKey,
      company_id: companyId,
      contact_id: contactId,
      consent_status: d.consent ?? "unknown",
      created_by: d.createdBy ?? null,
      ...(d.stage ? { stage: d.stage } : {}),
      ...(d.score !== undefined && d.score !== null ? { score: d.score } : {}),
      ...(d.ownerId ? { owner_id: d.ownerId } : {}),
      ...(d.nextFollowUpAt ? { next_follow_up_at: d.nextFollowUpAt } : {}),
      ...(d.estimatedValue !== undefined && d.estimatedValue !== null ? { estimated_value: d.estimatedValue } : {}),
      ...(d.currency ? { currency: d.currency } : {}),
      ...(d.extra ?? {}),
    };
    if (!row.name && !row.business_name && !companyId) return { status: "error", error: "A name or business name is required" };
    const { data, error } = await db.from("leads").insert(row).select("id").single();
    if (error) return { status: "error", error: error.message };
    return { status: "created", leadId: data.id as string, companyId, contactId };
  } catch (e) {
    return { status: "error", error: (e as Error).message };
  }
}
