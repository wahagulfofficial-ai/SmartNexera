import { notFound } from "next/navigation";
import Link from "next/link";
import { TemplateForm } from "@/components/docs/template-form";
import { DocsHeader } from "@/components/docs/ui";
import { requireDocs } from "@/lib/docmaster/page";
import { templateByKey } from "@/lib/docmaster/templates";

export default async function TemplatePage({ params }: PageProps<"/app/docs/new/[key]">) {
  const { supabase, ws, t, locale, canWrite, connected, workspace } = await requireDocs();
  const { key } = await params;
  const x = templateByKey(key);
  const [{ data: settings }, { data: brand }] = await Promise.all([
    supabase.from("dm_settings").select("disabled_templates").maybeSingle(),
    supabase.from("dm_brand").select("company_name, currency, vat_rate").eq("workspace_id", ws).maybeSingle(),
  ]);
  if (!x || ((settings?.disabled_templates ?? []) as string[]).includes(key)) notFound();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: workspace.timeZone }).format(new Date());
  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="templates" title={x.name[locale]} subtitle={x.about[locale]} canWrite={canWrite} connected={connected} />
      <div className="max-w-4xl">
      {x.legal && <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{t.templates.legal}</p>}
      {x.kind !== "sheet" && <p className="mb-4 text-sm text-slate-400">{brand?.company_name ? t.templates.brandNote : <Link href="/app/docs/brand" className="text-cyan underline underline-offset-4">{t.templates.brandMissing}</Link>}</p>}
      <TemplateForm templateKey={key} locale={locale} disabled={!canWrite || !connected} today={today} currency={brand?.currency ?? ""} vatRate={brand?.vat_rate != null ? String(brand.vat_rate) : ""} />
      </div>
    </div>
  );
}
