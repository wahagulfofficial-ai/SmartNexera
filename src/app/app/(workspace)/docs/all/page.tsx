import { ActionButton } from "@/components/docs/ask";
import { DocRow, DocsHeader, LIST, dates, type Listed } from "@/components/docs/ui";
import { Chips, Empty, ghostButton, one, pageOf, withQuery } from "@/components/fm/ui";
import { inputClass } from "@/components/admin/ui";
import Link from "next/link";
import { requireDocs } from "@/lib/docmaster/page";

const PAGE = 30;
const FILTERS = ["all", "mine", "team", "favourites", "trash"] as const;

export default async function AllDocs({ searchParams }: PageProps<"/app/docs/all">) {
  const sp = await searchParams;
  const { supabase, ws, t, locale, canWrite, connected, workspace, user } = await requireDocs();
  const show = FILTERS.find((f) => f === one(sp.show)) ?? "all";
  const q = one(sp.q).trim().slice(0, 100);
  const page = pageOf(sp.page);
  const { data: favs } = show === "favourites" ? await supabase.from("dm_favourites").select("document_id").limit(500) : { data: null };
  let query = supabase.from("dm_documents").select(LIST).eq("workspace_id", ws).or("current_version.gt.0,origin.eq.created");
  query = show === "trash" ? query.not("deleted_at", "is", null).eq("owner_id", user.id) : query.is("deleted_at", null);
  if (show === "mine") query = query.eq("owner_id", user.id);
  if (show === "team") query = query.eq("visibility", "team");
  if (show === "favourites") query = query.in("id", (favs ?? []).map((f) => f.document_id));
  if (q) query = query.ilike("title", `%${q.replace(/[%_\\]/g, "\\$&")}%`);
  const { data } = await query.order("updated_at", { ascending: false }).order("id").range((page - 1) * PAGE, page * PAGE);
  const rows = ((data ?? []) as Listed[]).slice(0, PAGE);
  const when = dates(locale, workspace.timeZone);
  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="all" title={t.tabs.all} canWrite={canWrite} connected={connected} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Chips items={FILTERS.map((f) => ({ href: withQuery("/app/docs/all", { show: f === "all" ? "" : f, q }), label: t.list[f], on: f === show }))} />
        <form className="flex gap-2">{show !== "all" && <input type="hidden" name="show" value={show} />}<input name="q" defaultValue={q} placeholder={t.list.search} aria-label={t.list.search} className={inputClass} /></form>
      </div>
      {show === "trash" && <p className="mb-3 text-sm text-slate-400">{t.list.trashNote}</p>}
      {rows.length === 0 ? <Empty>{t.home.none}</Empty> : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {rows.map((d) => show === "trash" ? (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span dir="auto" className="min-w-0 flex-1 basis-40 truncate text-sm font-medium">{d.title} <span className="text-xs uppercase text-slate-500">{d.ext}</span></span>
              <ActionButton locale={locale} path={`/${d.id}`} body={{ action: "untrash" }} label={t.list.restore} />
              <ActionButton locale={locale} path={`/${d.id}`} body={{ action: "destroy" }} label={t.list.destroy} ask={t.list.destroyAsk} bad />
            </li>
          ) : <DocRow key={d.id} d={d} t={t} when={when} />)}
        </ul>
      )}
      <div className="mt-4 flex justify-between">
        {page > 1 ? <Link className={ghostButton} href={withQuery("/app/docs/all", { show, q, page: page - 1 })}>{t.list.previous}</Link> : <span />}
        {(data?.length ?? 0) > PAGE && <Link className={ghostButton} href={withQuery("/app/docs/all", { show, q, page: page + 1 })}>{t.list.next}</Link>}
      </div>
    </div>
  );
}
