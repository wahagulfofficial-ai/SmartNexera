import Link from "next/link";
import { ActionButton, AskBox } from "@/components/docs/ask";
import { DocsHeader, FileIcon } from "@/components/docs/ui";
import { removeTemplate } from "../actions";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { requireDocs } from "@/lib/docmaster/page";
import { CATEGORIES, TEMPLATES, type Category } from "@/lib/docmaster/templates";

export default async function NewDoc() {
  const { supabase, ws, t, locale, canWrite, connected, isAdmin, user } = await requireDocs();
  const [{ data: settings }, { data: saved }] = await Promise.all([
    supabase.from("dm_settings").select("disabled_templates").maybeSingle(),
    supabase.from("dm_templates").select("id, name, ext, created_by").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(100),
  ]);
  const off = new Set((settings?.disabled_templates ?? []) as string[]);
  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="templates" title={t.templates.title} subtitle={t.templates.subtitle} canWrite={canWrite} connected={connected} />
      <AskBox locale={locale} disabled={!canWrite || !connected} />
      <section id="saved" className="mt-8 scroll-mt-6">
        <h2 className="mb-3 text-lg font-semibold">{t.templates.mine}</h2>
        {saved?.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {saved.map((x) => (
              <li key={x.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <FileIcon ext={x.ext} /><span dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium">{x.name}</span>
                <ActionButton locale={locale} path="" body={{ action: "saved", templateId: x.id }} label={t.templates.use} open />
                {(isAdmin || x.created_by === user.id) && <form action={removeTemplate}><input type="hidden" name="id" value={x.id} /><ConfirmButton message={t.templates.removeAsk}>{t.templates.remove}</ConfirmButton></form>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-400">{t.templates.mineEmpty}</p>}
      </section>
      {(Object.keys(CATEGORIES) as Category[]).map((c) => {
        const list = TEMPLATES.filter((x) => x.category === c && !off.has(x.key));
        return list.length > 0 && (
          <section key={c} className="mt-8">
            <h2 className="mb-3 text-lg font-semibold">{CATEGORIES[c][locale]}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((x) => (
                <li key={x.key}><Link href={`/app/docs/new/${x.key}`} className="flex h-full gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 hover:border-cyan/40 hover:bg-cyan/5"><FileIcon ext={x.kind === "sheet" ? "xlsx" : "docx"} /><span className="min-w-0"><span className="block font-medium">{x.name[locale]}</span><span className="mt-1 block text-sm text-slate-400">{x.about[locale]}</span></span></Link></li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
