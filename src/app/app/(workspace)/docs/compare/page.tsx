import { ComparePicker } from "@/components/docs/compare";
import { DocsHeader } from "@/components/docs/ui";
import { one } from "@/components/fm/ui";
import { requireDocs } from "@/lib/docmaster/page";

export default async function ComparePage({ searchParams }: PageProps<"/app/docs/compare">) {
  const sp = await searchParams;
  const { supabase, ws, t, locale, canWrite, connected } = await requireDocs();
  const { data } = await supabase.from("dm_documents").select("id, title, ext, current_version, dm_versions(number, ext)").eq("workspace_id", ws).is("deleted_at", null).gt("current_version", 0).order("updated_at", { ascending: false }).limit(100);
  const options = (data ?? []).flatMap((d) =>
    [...(d.dm_versions as { number: number; ext: string }[])].sort((a, b) => b.number - a.number).map((v) => ({ value: `${d.id}:${v.number}`, label: `${d.title} · ${t.doc.version(v.number)} (${v.ext.toUpperCase()})` })),
  );
  const pick = (v: string) => (options.some((o) => o.value === v) ? v : "");
  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="compare" title={t.compare.title} subtitle={t.compare.subtitle} canWrite={canWrite} connected={connected} />
      <div className="max-w-4xl">
      <ComparePicker locale={locale} options={options} a={pick(one(sp.a))} b={pick(one(sp.b))} disabled={!canWrite || !connected} />
      </div>
    </div>
  );
}
