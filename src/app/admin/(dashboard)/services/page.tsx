import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Flash, PageHeader, PrimaryLink } from "@/components/admin/ui";
import { getIcon } from "@/lib/icons";

export default async function ServicesAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("services").select("*").order("sort_order");
  return (
    <>
      <PageHeader title="Services" action={<PrimaryLink href="/admin/services/new"><Plus className="h-4 w-4" /> Add service</PrimaryLink>} />
      <Flash searchParams={sp} />
      {error && <p className="text-sm text-red-400">{error.message}</p>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(data ?? []).map((s) => {
          const Icon = getIcon(s.icon);
          return (
            <Link key={s.id} href={`/admin/services/${s.id}`} className="flex items-center gap-4 rounded-2xl border border-white/10 p-4 hover:border-cyan/40">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/30"><Icon className="h-5 w-5 text-cyan" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{s.content?.en?.title ?? s.slug}</span>
                <span className="block text-xs text-slate-500">/services/{s.slug} · #{s.sort_order} · {s.is_active ? "Active" : "Hidden"}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
