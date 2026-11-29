import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, PageHeader, StatusBadge, statusLabels } from "@/components/admin/ui";

export default async function AdminOverview() {
  const { supabase } = await requireAdmin();
  const statuses = Object.keys(statusLabels);
  const [counts, recent, convos] = await Promise.all([
    Promise.all(statuses.map((s) => supabase.from("leads").select("id", { count: "exact", head: true }).eq("status", s))),
    supabase.from("leads").select("id, name, business_name, service, status, source, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("conversations").select("id", { count: "exact", head: true }),
  ]);
  const total = counts.reduce((sum, c) => sum + (c.count ?? 0), 0);

  return (
    <>
      <PageHeader title="Overview" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-sm text-slate-400">Total leads</p>
          <p className="mt-1 text-3xl font-bold">{total}</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">New leads</p>
          <p className="mt-1 text-3xl font-bold text-cyan">{counts[0].count ?? 0}</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Converted</p>
          <p className="mt-1 text-3xl font-bold text-emerald-300">{counts[statuses.indexOf("converted")].count ?? 0}</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-400">Chat conversations</p>
          <p className="mt-1 text-3xl font-bold">{convos.count ?? 0}</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Recent leads</h2>
            <Link href="/admin/leads" className="text-sm text-cyan hover:underline">View all</Link>
          </div>
          <ul className="divide-y divide-white/5">
            {(recent.data ?? []).map((l) => (
              <li key={l.id}>
                <Link href={`/admin/leads/${l.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-cyan">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{l.name}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {[l.business_name, l.service, l.source].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <StatusBadge status={l.status} />
                </Link>
              </li>
            ))}
            {!recent.data?.length && <li className="py-6 text-center text-sm text-slate-500">No leads yet.</li>}
          </ul>
        </Card>
        <Card>
          <h2 className="mb-4 font-semibold">Pipeline</h2>
          <ul className="space-y-2">
            {statuses.map((s, i) => (
              <li key={s} className="flex items-center justify-between text-sm">
                <Link href={`/admin/leads?status=${s}`} className="hover:text-cyan"><StatusBadge status={s} /></Link>
                <span className="font-semibold">{counts[i].count ?? 0}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
