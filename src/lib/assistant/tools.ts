import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STAGE_KEYS, SALES_STAGES } from "@/lib/crm/stages";

/**
 * Read-only CRM tools for the dashboard sales assistant. Every query runs with
 * the signed-in user's Supabase client, so Row Level Security decides what the
 * assistant can see. Nothing here sends messages or changes records.
 */

const LEAD_COLUMNS =
  "id, name, business_name, industry, country, service, recommended_service, stage, score, score_band, consent_status, lead_source_key, next_follow_up_at, created_at, stage_changed_at, estimated_value, currency, contact_id, email, whatsapp";

export const assistantTools: Anthropic.Beta.BetaTool[] = [
  {
    name: "search_leads",
    description:
      "Search CRM leads. Returns up to 25 leads with stage, score, follow-up date and whether marketing contact is allowed. Use filters rather than fetching everything.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string", description: "Words to match in name, business, industry, service or country; empty string for none" },
        stage: { type: "string", enum: ["any", "open", ...STAGE_KEYS], description: "Pipeline stage; open = not won/lost/not interested/opted out" },
        band: { type: "string", enum: ["any", "hot", "warm", "cold", "unscored"] },
        follow_up: { type: "string", enum: ["any", "overdue", "next_7_days"] },
        created_within_days: { type: "integer", description: "Only leads created in the last N days; 0 for any" },
        sort: { type: "string", enum: ["score", "newest", "follow_up"] },
      },
      required: ["text", "stage", "band", "follow_up", "created_within_days", "sort"],
    },
  },
  {
    name: "get_lead",
    description: "Full details of one lead: fields, company, contact, consent and opt-out status, and the 15 most recent timeline entries (notes, stage changes, chat qualification).",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: { id: { type: "string", description: "Lead id (uuid)" } },
      required: ["id"],
    },
  },
  {
    name: "pipeline_summary",
    description: "Counts of open leads by stage and score band, overdue follow-ups, and leads created in the last 7 and 30 days.",
    strict: true,
    input_schema: { type: "object", additionalProperties: false, properties: {}, required: [] },
  },
];

const OPEN_EXCLUDED = ["won", "lost", "not_interested", "opted_out"];
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

type LeadRow = Record<string, unknown> & { id: string; contact_id: string | null; consent_status: string };

function compactLead(l: LeadRow) {
  return {
    id: l.id,
    link: `/admin/leads/${l.id}`,
    name: l.name,
    business: l.business_name,
    industry: l.industry,
    country: l.country,
    service: l.service ?? l.recommended_service,
    stage: l.stage,
    score: l.score,
    band: l.score_band,
    source: l.lead_source_key,
    next_follow_up_at: l.next_follow_up_at,
    created_at: l.created_at,
    estimated_value: l.estimated_value ? `${l.currency} ${l.estimated_value}` : null,
    has_email: Boolean(l.email),
    has_whatsapp: Boolean(l.whatsapp),
    consent: l.consent_status,
    do_not_contact: l.consent_status === "opted_out" || l.stage === "opted_out",
  };
}

export async function runAssistantTool(db: SupabaseClient, name: string, input: Record<string, unknown>): Promise<unknown> {
  if (name === "search_leads") {
    let q = db.from("leads").select(LEAD_COLUMNS);
    const text = typeof input.text === "string" ? input.text.replace(/[%,()*]/g, " ").trim().slice(0, 80) : "";
    if (text) {
      const like = `%${text}%`;
      q = q.or(["name", "business_name", "industry", "service", "country"].map((c) => `${c}.ilike.${like}`).join(","));
    }
    const stage = String(input.stage ?? "any");
    if (stage === "open") q = q.not("stage", "in", `(${OPEN_EXCLUDED.join(",")})`);
    else if ((STAGE_KEYS as readonly string[]).includes(stage)) q = q.eq("stage", stage);
    const band = String(input.band ?? "any");
    if (band === "unscored") q = q.is("score", null);
    else if (["hot", "warm", "cold"].includes(band)) q = q.eq("score_band", band);
    const now = new Date();
    if (input.follow_up === "overdue") q = q.lt("next_follow_up_at", now.toISOString());
    if (input.follow_up === "next_7_days") {
      q = q.gte("next_follow_up_at", now.toISOString()).lte("next_follow_up_at", new Date(now.getTime() + 7 * 864e5).toISOString());
    }
    const days = Number(input.created_within_days) || 0;
    if (days > 0) q = q.gte("created_at", new Date(now.getTime() - Math.min(days, 3650) * 864e5).toISOString());
    const sort = String(input.sort);
    q =
      sort === "newest"
        ? q.order("created_at", { ascending: false })
        : sort === "follow_up"
          ? q.order("next_follow_up_at", { ascending: true, nullsFirst: false })
          : q.order("score", { ascending: false, nullsFirst: false });
    const { data, error } = await q.limit(25);
    if (error) return { error: error.message };
    return { count: data.length, leads: (data as LeadRow[]).map(compactLead) };
  }

  if (name === "get_lead") {
    if (!isUuid(input.id)) return { error: "Invalid lead id" };
    const { data: lead, error } = await db.from("leads").select("*").eq("id", input.id).maybeSingle();
    if (error) return { error: error.message };
    if (!lead) return { error: "Lead not found or not visible to you" };
    const [activities, company, contact] = await Promise.all([
      db.from("lead_activities").select("kind, body, from_stage, to_stage, actor_label, created_at").eq("lead_id", lead.id).order("created_at", { ascending: false }).limit(15),
      lead.company_id ? db.from("companies").select("name, website, country, industry").eq("id", lead.company_id).maybeSingle() : Promise.resolve({ data: null }),
      lead.contact_id ? db.from("contacts").select("full_name, job_title, preferred_language").eq("id", lead.contact_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    let canEmail: boolean | null = null;
    let canWhatsApp: boolean | null = null;
    if (lead.contact_id) {
      const [e, w] = await Promise.all([
        db.rpc("can_contact", { p_contact_id: lead.contact_id, p_channel: "email", p_purpose: "marketing" }),
        db.rpc("can_contact", { p_contact_id: lead.contact_id, p_channel: "whatsapp", p_purpose: "marketing" }),
      ]);
      canEmail = (e.data as boolean | null) ?? null;
      canWhatsApp = (w.data as boolean | null) ?? null;
    }
    return {
      ...compactLead(lead as LeadRow),
      message: lead.message,
      research_summary: lead.research_summary,
      lost_reason: lead.lost_reason,
      website: lead.website,
      company: company.data,
      contact: contact.data,
      marketing_contact_allowed: { email: canEmail, whatsapp: canWhatsApp },
      timeline: activities.data ?? [],
    };
  }

  if (name === "pipeline_summary") {
    const { data, error } = await db.from("leads").select("stage, score_band, next_follow_up_at, created_at").limit(5000);
    if (error) return { error: error.message };
    const now = Date.now();
    const byStage: Record<string, number> = {};
    const byBand: Record<string, number> = { hot: 0, warm: 0, cold: 0, unscored: 0 };
    let overdue = 0;
    let last7 = 0;
    let last30 = 0;
    for (const l of data) {
      const t = new Date(l.created_at as string).getTime();
      if (now - t < 7 * 864e5) last7++;
      if (now - t < 30 * 864e5) last30++;
      if (OPEN_EXCLUDED.includes(l.stage as string)) continue;
      byStage[l.stage as string] = (byStage[l.stage as string] ?? 0) + 1;
      byBand[(l.score_band as string) ?? "unscored"]++;
      if (l.next_follow_up_at && new Date(l.next_follow_up_at as string).getTime() < now) overdue++;
    }
    const stageLabels = Object.fromEntries(SALES_STAGES.map((s) => [s.key, s.label]));
    return {
      total_leads: data.length,
      open_by_stage: Object.fromEntries(Object.entries(byStage).map(([k, v]) => [stageLabels[k] ?? k, v])),
      open_by_score_band: byBand,
      overdue_follow_ups: overdue,
      created_last_7_days: last7,
      created_last_30_days: last30,
    };
  }

  return { error: `Unknown tool ${name}` };
}
