import Link from "next/link";
import { AlertCircle, Download, KanbanSquare, Plus, Search, Upload } from "lucide-react";
import { requirePermission } from "@/lib/admin/auth";
import { LEAD_LIST_COLUMNS, applyLeadFilters, filtersToQuery, leadsBase, readLeadFilters } from "@/lib/admin/leads-query";
import { COUNTRIES, SALES_STAGES } from "@/lib/crm/stages";
import { Flash, PageHeader, inputClass } from "@/components/admin/ui";
import { ScoreBadge, StageBadge, isOverdue, qatarDate } from "@/components/admin/crm";

const PAGE_SIZE = 25;

type LeadRow = {
  id: string; name: string | null; business_name: string | null; whatsapp: string | null; email: string | null; website: string | null;
  industry: string | null; country: string | null; service: string | null; stage: string; score: number | null;
  lead_source_key: string | null; source: string; next_follow_up_at: string | null; created_at: string; owner_id: string | null;
};

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, can } = await requirePermission("crm.read");
  const filters = readLeadFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const sort = sp.sort === "score" ? "score" : sp.sort === "follow_up" ? "next_follow_up_at" : "created_at";

  const [{ data, count, error }, sources, staff] = await Promise.all([
    applyLeadFilters(leadsBase(supabase, LEAD_LIST_COLUMNS), filters)
      .order(sort, { ascending: sort === "next_follow_up_at", nullsFirst: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.from("lead_sources").select("key, label").order("label"),
    supabase.from("user_roles").select("user_id, full_name, role"),
  ]);
  const leads = (data ?? []) as unknown as LeadRow[];
  const sourceLabel = new Map((sources.data ?? []).map((s) => [s.key as string, s.label as string]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const qs = filtersToQuery(filters);

  return (
    <>
      <PageHeader
        title={`CRM leads (${count ?? 0})`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/pipeline" className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
              <KanbanSquare className="h-4 w-4" /> Pipeline
            </Link>
            {can("crm.export") && (
              <a href={`/admin/export?${qs}`} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
                <Download className="h-4 w-4" /> Export CSV
              </a>
            )}
            {can("crm.import") && (
              <Link href="/admin/leads/import" className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
                <Upload className="h-4 w-4" /> Import CSV
              </Link>
            )}
            {can("crm.write") && (
              <Link href="/admin/leads/new" className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold hover:bg-brand-600">
                <Plus className="h-4 w-4" /> New lead
              </Link>
            )}
          </div>
        }
      />
      <Flash searchParams={sp} />
      {error && <p className="mb-4 text-sm text-red-400">{error.message}</p>}

      <form className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input name="q" defaultValue={filters.q} placeholder="Search name, company, email, phone, website..." className={`${inputClass} pl-9`} />
        </div>
        <select name="stage" defaultValue={filters.stage ?? ""} className={inputClass} aria-label="Stage">
          <option value="">All stages</option>
          <option value="open">All open stages</option>
          {SALES_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select name="band" defaultValue={filters.band ?? ""} className={inputClass} aria-label="Lead score">
          <option value="">Any score</option>
          <option value="hot">Hot (75–100)</option>
          <option value="warm">Warm (45–74)</option>
          <option value="cold">Cold (0–44)</option>
          <option value="unscored">Not scored</option>
        </select>
        <select name="country" defaultValue={filters.country ?? ""} className={inputClass} aria-label="Country">
          <option value="">All countries</option>
          {COUNTRIES.filter((c) => c !== "Other").map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input name="industry" defaultValue={filters.industry} placeholder="Industry" className={inputClass} />
        <select name="source" defaultValue={filters.source ?? ""} className={inputClass} aria-label="Source">
          <option value="">All sources</option>
          {(sources.data ?? []).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select name="followUp" defaultValue={filters.followUp ?? ""} className={inputClass} aria-label="Follow-up">
          <option value="">Any follow-up</option>
          <option value="due">Follow-up overdue / due</option>
          <option value="week">Due within 7 days</option>
        </select>
        <select name="owner" defaultValue={filters.owner ?? ""} className={inputClass} aria-label="Sales owner">
          <option value="">Any owner</option>
          <option value="none">Unassigned</option>
          {(staff.data ?? []).map((u) => <option key={u.user_id} value={u.user_id}>{u.full_name || u.role}</option>)}
        </select>
        <input type="date" name="from" defaultValue={filters.from} className={inputClass} aria-label="Created from" />
        <input type="date" name="to" defaultValue={filters.to} className={inputClass} aria-label="Created to" />
        <select name="sort" defaultValue={typeof sp.sort === "string" ? sp.sort : ""} className={inputClass} aria-label="Sort">
          <option value="">Newest first</option>
          <option value="score">Highest score</option>
          <option value="follow_up">Next follow-up</option>
        </select>
        <div className="flex gap-2">
          <button type="submit" className="flex-1 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">Filter</button>
          {qs && <Link href="/admin/leads" className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-400 hover:bg-white/5">Clear</Link>}
        </div>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[1000px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Lead</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Industry · Country</th>
              <th className="px-4 py-3">Score</th>
              <th className="px-4 py-3">Stage</th>
              <th className="px-4 py-3">Next follow-up</th>
              <th className="px-4 py-3">Source · Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <Link href={`/admin/leads/${l.id}`} className="font-medium hover:text-cyan">{l.business_name || l.name}</Link>
                  {l.business_name && l.name && <p className="text-xs text-slate-500">{l.name}</p>}
                  {l.service && <p className="text-xs text-slate-500">{l.service}</p>}
                </td>
                <td className="px-4 py-3 text-xs text-slate-300">
                  {l.whatsapp && <span className="block">{l.whatsapp}</span>}
                  {l.email && <span className="block text-slate-400">{l.email}</span>}
                  {!l.whatsapp && !l.email && <span className="text-slate-600">—</span>}
                </td>
                <td className="px-4 py-3 text-xs text-slate-300">{[l.industry, l.country].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-4 py-3"><ScoreBadge score={l.score} /></td>
                <td className="px-4 py-3"><StageBadge stage={l.stage} /></td>
                <td className={`px-4 py-3 text-xs ${isOverdue(l.next_follow_up_at) ? "text-red-300" : "text-slate-400"}`}>
                  {isOverdue(l.next_follow_up_at) && <AlertCircle className="me-1 inline h-3.5 w-3.5" />}
                  {qatarDate(l.next_follow_up_at)}
                </td>
                <td className="px-4 py-3 text-xs text-slate-400">
                  {sourceLabel.get(l.lead_source_key ?? "") ?? l.source}
                  <span className="block text-slate-500">{qatarDate(l.created_at)}</span>
                </td>
              </tr>
            ))}
            {leads.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">No leads match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={`/admin/leads?${filtersToQuery(filters, { page: String(page - 1), ...(typeof sp.sort === "string" ? { sort: sp.sort } : {}) })}`} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">Previous</Link>}
            {page < pages && <Link href={`/admin/leads?${filtersToQuery(filters, { page: String(page + 1), ...(typeof sp.sort === "string" ? { sort: sp.sort } : {}) })}`} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
