import Link from "next/link";
import { Search } from "lucide-react";
import { requirePermission } from "@/lib/admin/auth";
import { Flash, PageHeader, inputClass } from "@/components/admin/ui";
import { qatarDate } from "@/components/admin/crm";

const PAGE_SIZE = 30;

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requirePermission("crm.read");
  const q = typeof sp.q === "string" ? sp.q.replace(/[%,()*\\"]/g, " ").trim().slice(0, 100) : "";
  const page = Math.max(1, Number(sp.page) || 1);
  let query = supabase.from("companies").select("id, name, website, country, industry, created_at, leads(count), contacts(count)", { count: "exact" });
  if (q) query = query.or(`name.ilike.%${q}%,website.ilike.%${q}%,industry.ilike.%${q}%,country.ilike.%${q}%`);
  const { data, count, error } = await query.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader title={`Companies (${count ?? 0})`} />
      <Flash searchParams={sp} />
      {error && <p className="mb-4 text-sm text-red-400">{error.message}</p>}
      <form className="relative mb-5 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input name="q" defaultValue={q} placeholder="Search companies" className={`${inputClass} pl-9`} />
      </form>
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Company</th>
              <th className="px-4 py-3">Industry · Country</th>
              <th className="px-4 py-3">Leads</th>
              <th className="px-4 py-3">Contacts</th>
              <th className="px-4 py-3">Added</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {(data ?? []).map((c) => (
              <tr key={c.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <Link href={`/admin/companies/${c.id}`} className="font-medium hover:text-cyan">{c.name}</Link>
                  {c.website && <p className="text-xs text-slate-500">{c.website}</p>}
                </td>
                <td className="px-4 py-3 text-xs text-slate-300">{[c.industry, c.country].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-4 py-3">{(c.leads as unknown as { count: number }[])?.[0]?.count ?? 0}</td>
                <td className="px-4 py-3">{(c.contacts as unknown as { count: number }[])?.[0]?.count ?? 0}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{qatarDate(c.created_at)}</td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No companies yet. They are created with leads.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex justify-between text-sm text-slate-400">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={`/admin/companies?${new URLSearchParams({ q, page: String(page - 1) })}`} className="rounded-lg border border-white/10 px-3 py-1.5">Previous</Link>}
            {page < pages && <Link href={`/admin/companies?${new URLSearchParams({ q, page: String(page + 1) })}`} className="rounded-lg border border-white/10 px-3 py-1.5">Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
