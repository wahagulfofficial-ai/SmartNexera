import Link from "next/link";
import { requirePermission } from "@/lib/admin/auth";
import { PageHeader, inputClass } from "@/components/admin/ui";
import { qatarDate } from "@/components/admin/crm";

const PAGE_SIZE = 50;

type Log = { id: number; actor_id: string | null; actor_label: string | null; action: string; entity: string; entity_id: string | null; before: unknown; after: unknown; created_at: string };

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requirePermission("audit.read");
  const entity = typeof sp.entity === "string" && /^[a-z_]{2,40}$/.test(sp.entity) ? sp.entity : "";
  const page = Math.max(1, Number(sp.page) || 1);
  let q = supabase.from("audit_logs").select("*", { count: "exact" });
  if (entity) q = q.eq("entity", entity);
  const [{ data, count }, staff] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.from("user_roles").select("user_id, full_name, role"),
  ]);
  const who = new Map((staff.data ?? []).map((s) => [s.user_id as string, (s.full_name as string) || (s.role as string)]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const entities = ["leads", "companies", "contacts", "opt_out_records", "communication_consents", "user_roles", "pricing", "services", "site_settings", "private_settings", "dm_plans", "dm_workspace_plans", "dm_settings"];

  return (
    <>
      <PageHeader title="Audit logs" />
      <p className="mb-4 text-sm text-slate-400">Every change to CRM records, consents, opt-outs, pricing, content, settings and roles, plus exports and imports. Entries cannot be edited or deleted.</p>
      <form className="mb-4 flex max-w-md gap-2">
        <select name="entity" defaultValue={entity} className={inputClass} aria-label="Record type">
          <option value="">All record types</option>
          {entities.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <button type="submit" className="rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-600">Filter</button>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Record</th><th className="px-4 py-3">Change</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {((data ?? []) as Log[]).map((l) => (
              <tr key={l.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400">{qatarDate(l.created_at, true)}</td>
                <td className="px-4 py-3 text-xs">{l.actor_id ? who.get(l.actor_id) ?? l.actor_id.slice(0, 8) : l.actor_label ?? "system"}</td>
                <td className="px-4 py-3 text-xs font-medium">{l.action}</td>
                <td className="px-4 py-3 text-xs">
                  {l.entity}
                  {l.entity === "leads" && l.entity_id && l.action !== "delete" ? (
                    <Link href={`/admin/leads/${l.entity_id}`} className="block text-cyan hover:underline">{l.entity_id.slice(0, 8)}</Link>
                  ) : l.entity_id && <span className="block text-slate-500">{l.entity_id.slice(0, 8)}</span>}
                </td>
                <td className="max-w-xl px-4 py-3">
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all text-[11px] text-slate-400">{JSON.stringify(l.action === "delete" ? l.before : l.after, null, 1)?.slice(0, 1500)}</pre>
                </td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">No entries.</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-4 flex justify-between text-sm text-slate-400">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={`/admin/audit?${new URLSearchParams({ entity, page: String(page - 1) })}`} className="rounded-lg border border-white/10 px-3 py-1.5">Previous</Link>}
            {page < pages && <Link href={`/admin/audit?${new URLSearchParams({ entity, page: String(page + 1) })}`} className="rounded-lg border border-white/10 px-3 py-1.5">Next</Link>}
          </div>
        </div>
      )}
    </>
  );
}
