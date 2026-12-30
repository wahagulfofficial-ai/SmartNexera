import { DocsHeader } from "@/components/docs/ui";
import { ColorField } from "@/components/docs/color";
import { Card, SubmitButton, inputClass } from "@/components/admin/ui";
import { DM_BUCKET, service } from "@/lib/docmaster/engine";
import { requireDocs } from "@/lib/docmaster/page";
import type { Brand } from "@/lib/docmaster/types";
import { saveBrand } from "../actions";

export default async function BrandPage({ searchParams }: PageProps<"/app/docs/brand">) {
  const sp = await searchParams;
  const { supabase, ws, t, canWrite, connected, isAdmin } = await requireDocs();
  const { data } = await supabase.from("dm_brand").select("*").eq("workspace_id", ws).maybeSingle();
  const b = data as Brand | null;
  const logo = b?.logo_path ? (await service().storage.from(DM_BUCKET).createSignedUrl(b.logo_path, 600)).data?.signedUrl : null;
  const x = t.brand;
  const text = (k: "company_name" | "address" | "phone" | "email" | "website" | "tax_number" | "currency", ltr = false) => (
    <label className="block text-sm"><span className="mb-1 block text-slate-300">{x[k]}</span><input name={k} dir={ltr ? "ltr" : "auto"} defaultValue={b?.[k] ?? ""} maxLength={k === "currency" ? 3 : 400} className={inputClass} /></label>
  );
  const can = isAdmin && canWrite;
  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="brand" title={x.title} subtitle={x.subtitle} canWrite={canWrite} connected={connected} />
      <div className="max-w-3xl">
      {typeof sp.error === "string" && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{sp.error === "logo" ? x.logoBad : t.errors[sp.error] ?? t.errors.error}</p>}
      {sp.saved && <p role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{t.doc.saved}</p>}
      {!isAdmin && <p className="mb-4 text-sm text-slate-400">{x.admin}</p>}
      <Card>
        <form action={saveBrand}>
          <fieldset disabled={!can} className="grid gap-4 sm:grid-cols-2">
            {text("company_name")}{text("address")}{text("phone", true)}{text("email", true)}{text("website", true)}{text("tax_number", true)}{text("currency", true)}
            <label className="block text-sm"><span className="mb-1 block text-slate-300">{x.vat_rate}</span><input name="vat_rate" dir="ltr" inputMode="decimal" defaultValue={b?.vat_rate ?? ""} className={inputClass} /><span className="mt-1 block text-xs text-slate-500">{x.vatHint}</span></label>
            <ColorField name="color" label={x.color} value={b?.color ?? ""} />
            <label className="block text-sm"><span className="mb-1 block text-slate-300">{x.font}</span><select name="font" defaultValue={b?.font ?? ""} className={inputClass}><option value="">{x.fontDefault}</option>{["Arial", "Calibri", "Times New Roman", "Noto Sans"].map((f) => <option key={f}>{f}</option>)}</select></label>
            <div className="text-sm sm:col-span-2">
              <label className="block"><span className="mb-1 block text-slate-300">{x.logo}</span><input type="file" name="logo" accept="image/png,image/jpeg" className="block w-full text-sm text-slate-300 file:me-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white" /><span className="mt-1 block text-xs text-slate-500">{x.logoHint}</span></label>
              {logo && (
                <div className="mt-3 flex items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private link that changes every time can't be optimised */}
                  <img src={logo} alt={x.logo} className="h-14 rounded bg-white p-1.5" />
                  <label className="flex items-center gap-2"><input type="checkbox" name="remove_logo" />{x.removeLogo}</label>
                </div>
              )}
            </div>
            {can && <div><SubmitButton>{x.save}</SubmitButton></div>}
          </fieldset>
        </form>
      </Card>
      </div>
    </div>
  );
}
