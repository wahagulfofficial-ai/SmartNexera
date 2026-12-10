import Link from "next/link";
import { Table } from "lucide-react";
import { requirePermission } from "@/lib/admin/auth";
import { applyLeadFilters, filtersToQuery, readLeadFilters } from "@/lib/admin/leads-query";
import { COUNTRIES } from "@/lib/crm/stages";
import { Flash, PageHeader, inputClass } from "@/components/admin/ui";
import { PipelineBoard, type BoardLead } from "./board";

const LIMIT = 500;

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, can } = await requirePermission("crm.read");
  const filters = readLeadFilters(sp);
  const showClosed = sp.closed === "1";
  let query = applyLeadFilters(
    supabase.from("leads").select("id, name, business_name, service, industry, country, stage, score, next_follow_up_at", { count: "exact" }),
    filters,
  );
  if (!showClosed) query = query.not("stage", "in", "(lost,not_interested,opted_out)");
  const { data, count, error } = await query.order("score", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(LIMIT);

  const leads: BoardLead[] = (data ?? []).map((l) => ({
    id: l.id, title: l.business_name || l.name || "Lead", subtitle: [l.business_name ? l.name : null, l.service, l.industry].filter(Boolean).join(" · ") || null,
    stage: l.stage, score: l.score, next_follow_up_at: l.next_follow_up_at, country: l.country,
  }));

  return (
    <>
      <PageHeader
        title="Sales pipeline"
        action={
          <Link href={`/admin/leads?${filtersToQuery(filters)}`} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
            <Table className="h-4 w-4" /> Table view
          </Link>
        }
      />
      <Flash searchParams={sp} />
      {error && <p className="mb-4 text-sm text-red-400">{error.message}</p>}
      <form className="mb-4 grid items-center gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <input name="q" defaultValue={filters.q} placeholder="Search" className={inputClass} />
        <select name="country" defaultValue={filters.country ?? ""} className={inputClass} aria-label="Country">
          <option value="">All countries</option>
          {COUNTRIES.filter((c) => c !== "Other").map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input name="industry" defaultValue={filters.industry} placeholder="Industry" className={inputClass} />
        <select name="band" defaultValue={filters.band ?? ""} className={inputClass} aria-label="Score">
          <option value="">Any score</option>
          <option value="hot">Hot</option>
          <option value="warm">Warm</option>
          <option value="cold">Cold</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-400">
          <input type="checkbox" name="closed" value="1" defaultChecked={showClosed} /> Show lost / opted out
        </label>
        <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">Apply</button>
      </form>
      {(count ?? 0) > LIMIT && <p className="mb-3 text-xs text-amber-300">Showing the top {LIMIT} of {count} leads. Use filters to narrow down.</p>}
      <p className="mb-3 text-xs text-slate-500">Drag a card to another column, or use the menu on the card. Won needs customer acceptance and billing recorded on the lead.</p>
      <PipelineBoard leads={leads} canWrite={can("crm.write")} showClosed={showClosed} />
    </>
  );
}
