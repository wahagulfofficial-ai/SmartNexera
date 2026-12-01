import Link from "next/link";
import { Download, Search } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { applyLeadFilters, leadsBase, readLeadFilters } from "@/lib/admin/leads-query";
import { Flash, PageHeader, StatusBadge, inputClass, statusLabels } from "@/components/admin/ui";
import { updateLeadStatus } from "../../actions";

const PAGE_SIZE = 25;

type LeadRow = {
  id: string; name: string; business_name: string | null; whatsapp: string | null; email: string | null;
  industry: string | null; country: string | null; service: string | null; status: string; source: string; created_at: string;
};

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const filters = readLeadFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const query = applyLeadFilters(
    leadsBase(supabase, "id, name, business_name, whatsapp, email, industry, country, service, status, source, created_at"),
    filters,
  )
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const { data, count, error } = await query;
  const leads = (data ?? []) as unknown as LeadRow[];
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title={`Leads (${count ?? 0})`}
        action={
          <a href={`/admin/export?${qs}`} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm hover:bg-white/5">
            <Download className="h-4 w-4" /> Export CSV
          </a>
        }
      />
      <Flash searchParams={sp} />
      {error && <p className="mb-4 text-sm text-red-400">{error.message}</p>}

      <form className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input name="q" defaultValue={filters.q} placeholder="Search name, business, email, phone..." className={`${inputClass} pl-9`} />
        </div>
        <select name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">All statuses</option>
          {Object.entries(statusLabels).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select name="source" defaultValue={filters.source ?? ""} className={inputClass}>
          <option value="">All sources</option>
          <option value="chatbot">Chatbot</option>
          <option value="homepage_form">Homepage form</option>
          <option value="contact_page">Contact page</option>
          <option value="service_page">Service pages</option>
          <option value="gcc_page">GCC country pages</option>
        </select>
        <input type="date" name="from" defaultValue={filters.from} className={inputClass} aria-label="From date" />
        <div className="flex gap-2">
          <input type="date" name="to" defaultValue={filters.to} className={inputClass} aria-label="To date" />
          <button type="submit" className="rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-600">Filter</button>
        </div>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Interest</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <Link href={`/admin/leads/${l.id}`} className="font-medium hover:text-cyan">{l.name}</Link>
                  {l.business_name && <p className="text-xs text-slate-500">{l.business_name}</p>}
                </td>
                <td className="px-4 py-3 text-slate-300">
                  {l.whatsapp && (
                    <a href={`https://wa.me/${l.whatsapp.replace(/\D/g, "").replace(/^00/, "")}`} target="_blank" rel="noopener noreferrer" className="block text-[#25D366] hover:underline">
                      {l.whatsapp}
                    </a>
                  )}
                  {l.email && <a href={`mailto:${l.email}`} className="block text-xs text-slate-400 hover:underline">{l.email}</a>}
                </td>
                <td className="px-4 py-3 text-slate-300">
                  {l.service ?? "—"}
                  {(l.industry || l.country) && <p className="text-xs text-slate-500">{[l.industry, l.country].filter(Boolean).join(" · ")}</p>}
                </td>
                <td className="px-4 py-3 text-xs text-slate-400">{l.source}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{new Date(l.created_at).toLocaleString("en-GB", { timeZone: "Asia/Qatar" })}</td>
                <td className="px-4 py-3">
                  <form action={updateLeadStatus} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={l.id} />
                    <select name="status" defaultValue={l.status} className="rounded-md border border-white/10 bg-navy px-2 py-1 text-xs">
                      {Object.entries(statusLabels).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                    <button type="submit" className="text-xs text-cyan hover:underline">Save</button>
                  </form>
                </td>
              </tr>
            ))}
            {leads.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">No leads found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={`/admin/leads?${new URLSearchParams({ ...Object.fromEntries(qs), page: String(page - 1) })}`} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">Previous</Link>}
            {page < pages && <Link href={`/admin/leads?${new URLSearchParams({ ...Object.fromEntries(qs), page: String(page + 1) })}`} className="rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5">Next</Link>}
          </div>
        </div>
      )}
      <p className="mt-6 text-xs text-slate-500">Current statuses: <StatusBadge status="new" /> → <StatusBadge status="contacted" /> → <StatusBadge status="interested" /> → <StatusBadge status="quotation_sent" /> → <StatusBadge status="converted" /> / <StatusBadge status="lost" /></p>
    </>
  );
}
