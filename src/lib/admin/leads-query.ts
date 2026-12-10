import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isStage } from "@/lib/crm/stages";

export type LeadFilters = {
  q?: string;
  stage?: string;
  source?: string;
  country?: string;
  industry?: string;
  band?: string;
  owner?: string;
  followUp?: string; // "due" | "week"
  from?: string;
  to?: string;
};

const KEYS: (keyof LeadFilters)[] = ["q", "stage", "source", "country", "industry", "band", "owner", "followUp", "from", "to"];

export function readLeadFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const out: LeadFilters = {};
  for (const k of KEYS) {
    const v = typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 100) : "";
    if (v) out[k] = v;
  }
  // Old links used ?status=...; map them to stages.
  if (!out.stage && typeof sp.status === "string") {
    const map: Record<string, string> = { new: "new_lead", contacted: "contacted", interested: "interested", quotation_sent: "proposal_sent", converted: "won", lost: "lost" };
    if (map[sp.status]) out.stage = map[sp.status];
  }
  return out;
}

export function filtersToQuery(f: LeadFilters, extra: Record<string, string> = {}) {
  return new URLSearchParams({ ...(Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as Record<string, string>), ...extra }).toString();
}

/** Removes characters with meaning in PostgREST filter syntax. */
const safe = (v: string) => v.replace(/[%,()*\\"]/g, " ").trim();
const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isUuid = (v?: string) => !!v && /^[0-9a-f-]{36}$/i.test(v);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyLeadFilters<T extends Record<string, any>>(query: T, f: LeadFilters): T {
  let q = query;
  if (f.q) {
    const term = safe(f.q);
    if (term) {
      q = q.or(
        ["name", "business_name", "email", "whatsapp", "website", "message", "industry", "country", "service", "notes"]
          .map((c) => `${c}.ilike.%${term}%`)
          .join(","),
      );
    }
  }
  if (f.stage && isStage(f.stage)) q = q.eq("stage", f.stage);
  if (f.stage === "open") q = q.not("stage", "in", "(won,lost,not_interested,opted_out)");
  if (f.source) q = q.eq("lead_source_key", safe(f.source));
  if (f.country) q = q.ilike("country", safe(f.country));
  if (f.industry) q = q.ilike("industry", `%${safe(f.industry)}%`);
  if (f.band && ["hot", "warm", "cold"].includes(f.band)) q = q.eq("score_band", f.band);
  if (f.band === "unscored") q = q.is("score", null);
  if (f.owner === "none") q = q.is("owner_id", null);
  else if (isUuid(f.owner)) q = q.eq("owner_id", f.owner);
  if (f.followUp === "due") q = q.lte("next_follow_up_at", new Date().toISOString());
  if (f.followUp === "week") q = q.lte("next_follow_up_at", new Date(Date.now() + 7 * 864e5).toISOString());
  if (isDate(f.from)) q = q.gte("created_at", `${f.from}T00:00:00+03:00`);
  if (isDate(f.to)) q = q.lte("created_at", `${f.to}T23:59:59+03:00`);
  return q;
}

export function leadsBase(supabase: SupabaseClient, columns = "*") {
  return supabase.from("leads").select(columns, { count: "exact" });
}

export const LEAD_LIST_COLUMNS =
  "id, name, business_name, whatsapp, email, website, industry, country, service, stage, score, score_band, consent_status, lead_source_key, source, owner_id, next_follow_up_at, created_at, company_id";
