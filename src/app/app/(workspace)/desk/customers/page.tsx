import Link from "next/link";
import type { Metadata } from "next";
import { requireDesk } from "@/lib/desk/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { inputClass } from "@/components/admin/ui";
import { DeskFlash, mainButton } from "@/components/desk/ui";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: PageProps<"/app/desk/customers">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, d } = await requireDesk();
  const t = d.customers;
  // Characters with a meaning in the filter syntax are dropped from the search.
  const q = (typeof sp.q === "string" ? sp.q : "").replace(/[%_*,()"\\:]/g, " ").trim().slice(0, 80);
  let query = supabase.from("fd_customers").select("id, name, phone").eq("workspace_id", workspace.id);
  const digits = q.replace(/[^\d]/g, "").replace(/^0+/, "");
  if (q) query = /^[\d\s+-]+$/.test(q) && digits ? query.ilike("phone", `%${digits}%`) : query.ilike("name", `%${q}%`);
  const { data, error } = await query.order("name").limit(51);
  if (error) throw new Error(`customers failed: ${error.message}`);
  return (
    <div className="max-w-3xl">
      <h1 className="mb-4 text-2xl font-bold">{t.title}</h1>
      <DeskFlash sp={sp} d={d} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <form className="mb-5 flex gap-2" role="search">
        <input name="q" type="search" defaultValue={q} placeholder={t.search} aria-label={t.search} className={`${inputClass} min-w-0`} />
        <button type="submit" className={mainButton}>{t.find}</button>
      </form>
      {data.length === 0 ? <p className="text-sm text-slate-400">{t.empty}</p> : (
        <ul className="divide-y divide-white/10 border-y border-white/10">
          {data.slice(0, 50).map((c) => (
            <li key={c.id}>
              <Link href={`/app/desk/customers/${c.id}`} className="flex flex-wrap justify-between gap-x-4 px-1 py-3 hover:bg-white/5">
                <span className="min-w-0 break-words font-medium">{c.name}</span><span dir="ltr" className="text-sm text-slate-400">+{c.phone}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.length > 50 && <p className="mt-3 text-sm text-slate-400">{t.limited}</p>}
    </div>
  );
}
