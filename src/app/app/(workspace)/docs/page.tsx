import Link from "next/link";
import { FileInput, FilePlus2, FileText, FolderOpen, GitCompareArrows, Languages, Receipt, ShoppingBag, TableProperties, Upload as UploadIcon } from "lucide-react";
import { AskBox } from "@/components/docs/ask";
import { DocRow, DocsHeader, FileIcon, LIST, Meter, Stat, dates, type Listed } from "@/components/docs/ui";
import { Upload } from "@/components/docs/upload";
import { Card } from "@/components/admin/ui";
import { sizeLabel } from "@/lib/docmaster/formats";
import { requireDocs } from "@/lib/docmaster/page";

const compact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export default async function DocsHome({ searchParams }: PageProps<"/app/docs">) {
  const sp = await searchParams;
  const { supabase, ws, t, locale, usage, canWrite, connected, workspace, user } = await requireDocs();
  const task = typeof sp.task === "string" ? sp.task : "";
  const month = new Date(new Date().toISOString().slice(0, 7) + "-01T00:00:00Z").toISOString();
  const docs = () => supabase.from("dm_documents").select("id", { count: "exact", head: true }).eq("workspace_id", ws).is("deleted_at", null).gt("current_version", 0);
  const [total, created, edited, { data: recent }, { data: favs }, { data: activity }, { data: downloads }, { data: running }, { data: saved }, { data: people }] = await Promise.all([
    docs(),
    docs().eq("origin", "created").gte("created_at", month),
    supabase.from("dm_versions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).gt("number", 1).gte("created_at", month),
    supabase.from("dm_documents").select(LIST).eq("workspace_id", ws).is("deleted_at", null).or("current_version.gt.0,origin.eq.created").order("updated_at", { ascending: false }).limit(6),
    supabase.from("dm_favourites").select(`dm_documents!inner(${LIST}, deleted_at)`).is("dm_documents.deleted_at", null).order("created_at", { ascending: false }).limit(5),
    supabase.from("dm_activity").select("id, user_id, document_id, action, title, created_at").eq("workspace_id", ws).neq("action", "download").order("created_at", { ascending: false }).limit(8),
    supabase.from("dm_activity").select("id, document_id, title, details, created_at").eq("workspace_id", ws).eq("user_id", user.id).eq("action", "download").order("created_at", { ascending: false }).limit(5),
    supabase.from("dm_jobs").select("id, kind, document_id, dm_documents(title)").eq("workspace_id", ws).eq("status", "running").gte("created_at", new Date(new Date().getTime() - 360_000).toISOString()).limit(5),
    supabase.from("dm_templates").select("id, name, ext").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(5),
    supabase.from("workspace_members").select("user_id, full_name").eq("workspace_id", ws),
  ]);
  const when = dates(locale, workspace.timeZone);
  const names = new Map((people ?? []).map((p) => [p.user_id as string, p.full_name as string | null]));
  const plan = usage?.plan;
  const of = (used: string, max: string | null) => (max === null ? `${used} (${t.stats.unlimited})` : t.stats.of(used, max));
  const buttons = [
    ["create", "/app/docs/new", FilePlus2], ["upload", "/app/docs#upload", UploadIcon], ["edit", "/app/docs/all", FolderOpen], ["invoice", "/app/docs/new/sales_invoice", Receipt], ["quotation", "/app/docs/new/quotation", FileText],
    ["catalogue", "/app/docs/new/product_catalogue", ShoppingBag], ["convert", "/app/docs?task=convert#upload", FileInput], ["extract", "/app/docs?task=extract#upload", TableProperties], ["compare", "/app/docs/compare", GitCompareArrows], ["translate", "/app/docs?task=translate#upload", Languages],
  ] as const;
  const favourites = (favs ?? []).map((f) => f.dm_documents as unknown as Listed);

  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="home" title={t.title} subtitle={t.subtitle} canWrite={canWrite} connected={connected} />

      <div className="grid gap-4 lg:grid-cols-2">
        <AskBox locale={locale} disabled={!canWrite || !connected} />
        <section id="upload" aria-label={t.upload.title} className="scroll-mt-6">
          {t.asks[task] && <p className="mb-2 rounded-lg border border-cyan/30 bg-cyan/5 px-3 py-2 text-sm text-cyan">{t.actions[task as "convert"]}: {t.upload.drop}</p>}
          <Upload locale={locale} maxMb={plan?.max_file_mb ?? 10} ask={t.asks[task]} disabled={!canWrite || !connected} />
        </section>
      </div>

      <div className="my-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {buttons.map(([k, href, Icon]) => <Link key={k} href={href} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3 text-sm hover:border-cyan/40 hover:bg-cyan/5"><Icon className="h-4 w-4 shrink-0 text-cyan" /><span className="min-w-0">{t.actions[k]}</span></Link>)}
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label={t.stats.total} value={total.count ?? 0} />
        <Stat label={t.stats.created} value={created.count ?? 0} />
        <Stat label={t.stats.edited} value={edited.count ?? 0} />
        {usage && plan && (
          <>
            <Meter label={t.stats.jobs} value={of(String(usage.jobs), plan.jobs_per_month === null ? null : String(plan.jobs_per_month))} share={plan.jobs_per_month ? usage.jobs / plan.jobs_per_month : null} warn={t.stats.nearLimit} />
            <Meter label={t.stats.storage} value={of(sizeLabel(usage.storage_bytes), plan.storage_mb === null ? null : sizeLabel(plan.storage_mb * 1048576))} share={plan.storage_mb ? usage.storage_bytes / (plan.storage_mb * 1048576) : null} warn={t.stats.nearLimit} />
            <Meter label={t.stats.ai} value={of(compact(usage.ai_tokens), plan.ai_tokens_per_month === null ? null : compact(plan.ai_tokens_per_month))} share={plan.ai_tokens_per_month ? usage.ai_tokens / plan.ai_tokens_per_month : null} warn={t.stats.nearLimit} />
          </>
        )}
      </div>

      {(running ?? []).length > 0 && (
        <Card className="mb-6">
          <h2 className="mb-2 font-semibold">{t.home.running}</h2>
          <ul className="space-y-1 text-sm">{running!.map((j) => <li key={j.id}><Link href={`/app/docs/${j.document_id}`} className="text-cyan hover:underline" dir="auto">{(j.dm_documents as unknown as { title: string } | null)?.title ?? "-"}</Link> <span className="text-slate-400">· {j.kind === "analyze" ? t.chat.analyze : j.kind === "plan" ? t.chat.thinking : t.chat.execute}</span></li>)}</ul>
        </Card>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <section className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] lg:col-span-2">
          <div className="flex items-center justify-between px-4 pt-4"><h2 className="font-semibold">{t.home.recent}</h2><Link href="/app/docs/all" className="text-sm text-cyan hover:underline">{t.home.viewAll}</Link></div>
          {recent?.length ? <ul className="mt-2 divide-y divide-white/5">{(recent as Listed[]).map((d) => <DocRow key={d.id} d={d} t={t} when={when} />)}</ul> : <p className="p-4 text-sm text-slate-400">{t.home.empty}</p>}
        </section>
        <section className="rounded-2xl border border-white/10 bg-white/[0.03]">
          <h2 className="px-4 pt-4 font-semibold">{t.home.favourites}</h2>
          {favourites.length ? <ul className="mt-2 divide-y divide-white/5">{favourites.map((d) => <DocRow key={d.id} d={d} t={t} when={when} />)}</ul> : <p className="p-4 text-sm text-slate-400">{t.home.none}</p>}
        </section>
        <Card>
          <h2 className="mb-2 font-semibold">{t.home.activity}</h2>
          {activity?.length ? <ul className="space-y-2 text-sm">{activity.map((a) => <li key={a.id}><span className="text-slate-300">{a.user_id === user.id ? t.activity.you : names.get(a.user_id) || t.activity.someone}</span> {t.activity[a.action] ?? a.action} {a.document_id ? <Link dir="auto" href={`/app/docs/${a.document_id}`} className="break-words font-medium hover:text-cyan">{a.title}</Link> : <span dir="auto">{a.title}</span>}<span className="block text-xs text-slate-500">{when.format(new Date(a.created_at))}</span></li>)}</ul> : <p className="text-sm text-slate-400">{t.home.none}</p>}
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">{t.home.downloads}</h2>
          {downloads?.length ? <ul className="space-y-2 text-sm">{downloads.map((a) => <li key={a.id}>{a.document_id ? <Link dir="auto" href={`/app/docs/${a.document_id}`} className="break-words font-medium hover:text-cyan">{a.title}</Link> : a.title}<span className="block text-xs text-slate-500">{String((a.details as { format?: string }).format ?? "").toUpperCase()} · {when.format(new Date(a.created_at))}</span></li>)}</ul> : <p className="text-sm text-slate-400">{t.home.none}</p>}
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">{t.home.saved}</h2>
          {saved?.length ? <ul className="space-y-2 text-sm">{saved.map((x) => <li key={x.id}><Link href="/app/docs/new#saved" className="flex items-center gap-2 hover:text-cyan"><FileIcon ext={x.ext} /><span dir="auto" className="min-w-0 truncate">{x.name}</span></Link></li>)}</ul> : <p className="text-sm text-slate-400">{t.templates.mineEmpty}</p>}
        </Card>
      </div>
    </div>
  );
}
