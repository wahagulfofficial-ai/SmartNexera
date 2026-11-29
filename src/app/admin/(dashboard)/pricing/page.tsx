import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Flash, PageHeader, PrimaryLink } from "@/components/admin/ui";

export default async function PricingAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("pricing").select("*").order("sort_order");
  return (
    <>
      <PageHeader title="Pricing" action={<PrimaryLink href="/admin/pricing/new"><Plus className="h-4 w-4" /> Add plan</PrimaryLink>} />
      <Flash searchParams={sp} />
      <p className="mb-4 text-sm text-slate-400">Leave the price empty to show “Contact for Pricing” on the website. Only configured prices are shown to visitors and to the AI assistant.</p>
      {error && <p className="text-sm text-red-400">{error.message}</p>}
      <div className="overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr><th className="px-4 py-3">Plan</th><th className="px-4 py-3">Service key</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {(data ?? []).map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3"><Link href={`/admin/pricing/${p.id}`} className="font-medium hover:text-cyan">{p.content?.en?.name}</Link>{p.is_featured && <span className="ms-2 text-xs text-cyan">Featured</span>}</td>
                <td className="px-4 py-3 text-slate-400">{p.service_key}</td>
                <td className="px-4 py-3">{p.price === null ? <span className="text-slate-500">Contact for Pricing</span> : `${p.currency} ${Number(p.price).toLocaleString()}`}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{p.is_active ? "Active" : "Hidden"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
