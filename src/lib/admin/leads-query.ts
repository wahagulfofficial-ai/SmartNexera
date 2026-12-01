import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type LeadFilters = { q?: string; status?: string; source?: string; service?: string; from?: string; to?: string };

const STATUSES = ["new", "contacted", "interested", "quotation_sent", "converted", "lost"];

export function readLeadFilters(sp: Record<string, string | string[] | undefined>): LeadFilters {
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 100) : undefined) || undefined;
  return { q: get("q"), status: get("status"), source: get("source"), service: get("service"), from: get("from"), to: get("to") };
}

/** Applies filters to a leads query. Search input is sanitised for PostgREST filter syntax. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyLeadFilters<T extends { or: any; eq: any; ilike: any; gte: any; lte: any }>(query: T, f: LeadFilters): T {
  let q = query;
  if (f.q) {
    const term = f.q.replace(/[%,()*\\]/g, " ").trim();
    if (term) {
      q = q.or(
        ["name", "business_name", "email", "whatsapp", "message", "industry", "country"].map((c) => `${c}.ilike.%${term}%`).join(","),
      );
    }
  }
  if (f.status && STATUSES.includes(f.status)) q = q.eq("status", f.status);
  if (f.source) q = q.ilike("source", `${f.source.replace(/[%*]/g, "")}%`);
  if (f.service) q = q.eq("service", f.service);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) q = q.gte("created_at", `${f.from}T00:00:00Z`);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) q = q.lte("created_at", `${f.to}T23:59:59Z`);
  return q;
}

export function leadsBase(supabase: SupabaseClient, columns = "*") {
  return supabase.from("leads").select(columns, { count: "exact" });
}
