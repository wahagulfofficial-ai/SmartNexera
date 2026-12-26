import { AppFlash } from "@/components/workspace/flash";
import { DeleteButton } from "@/components/fm/delete-button";
import { DepartmentField, Empty, FmHeader, Fold, Pager, Pill, ghostButton, one, pageOf, withQuery } from "@/components/fm/ui";
import { Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { departmentLabel, type Department } from "@/lib/fm/departments";
import type { FmDictionary } from "@/lib/fm/i18n";
import { requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { saveEquipment } from "../../../fm-actions";

const PAGE = 50;
type Row = { id: string; tag: string; name: string; department: string | null; location: string | null; manufacturer: string | null; model: string | null; operating_limits: string | null; status: string };

function EquipmentForm({ row, f, locale, departments }: { row?: Row; f: FmDictionary; locale: "en" | "ar"; departments: Department[] }) {
  const e = f.equipment;
  return (
    <form action={saveEquipment} className="space-y-3">
      {row && <input type="hidden" name="id" value={row.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={e.tag}><input name="tag" required maxLength={80} defaultValue={row?.tag} className={inputClass} /></Field>
        <Field label={e.name}><input name="name" required maxLength={160} defaultValue={row?.name} className={inputClass} /></Field>
        <DepartmentField departments={departments} value={row ? row.department : undefined} locale={locale} f={f} />
        <Field label={f.common.status}>
          <select name="status" defaultValue={row?.status ?? "in_service"} className={inputClass}>
            {(["in_service", "standby", "out_of_service"] as const).map((s) => <option key={s} value={s}>{e.statuses[s]}</option>)}
          </select>
        </Field>
        <Field label={f.common.location}><input name="location" maxLength={200} defaultValue={row?.location ?? ""} className={inputClass} /></Field>
        <Field label={e.manufacturer}><input name="manufacturer" maxLength={120} defaultValue={row?.manufacturer ?? ""} className={inputClass} /></Field>
        <Field label={e.model}><input name="model" maxLength={120} defaultValue={row?.model ?? ""} className={inputClass} /></Field>
      </div>
      <Field label={e.limits} hint={e.limitsHint}><textarea name="limits" rows={2} maxLength={2000} defaultValue={row?.operating_limits ?? ""} className={inputClass} /></Field>
      <SubmitButton>{row ? f.common.save : f.common.add}</SubmitButton>
    </form>
  );
}

export default async function EquipmentPage({ searchParams }: PageProps<"/app/fm/equipment">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, canWrite, isManager } = await requireFm();
  const search = one(sp.q).replace(/[^\p{L}\p{N} ._/-]/gu, "").trim().slice(0, 60);
  const page = pageOf(sp.page);
  let query = supabase.from("fm_equipment").select("*").eq("workspace_id", workspace.id);
  if (search) query = query.or(`tag.ilike.%${search}%,name.ilike.%${search}%`);
  const { data } = await query.order("tag").order("id").range((page - 1) * PAGE, page * PAGE);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE);
  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.equipment} subtitle={f.equipment.subtitle} />
      {canWrite ? <Fold title={f.equipment.addTitle}><EquipmentForm f={f} locale={locale} departments={departments} /></Fold> : <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={search} placeholder={f.common.search} aria-label={f.common.search} className={`${inputClass} sm:!w-72`} />
        <button type="submit" className={ghostButton}>{f.common.search}</button>
      </form>
      {rows.length === 0 ? <Empty>{f.equipment.empty}</Empty> : (
        <div className="space-y-2">
          {rows.map((e) => (
            <details key={e.id} className="rounded-xl border border-white/10 bg-white/[0.02]">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="font-semibold">{e.tag}</span><span className="min-w-0 flex-1 break-words">{e.name}</span>
                <span className="text-xs text-slate-500">{[departmentLabel(e.department, locale), e.location].filter(Boolean).join(" · ")}</span>
                <Pill tone={e.status === "in_service" ? "good" : e.status === "standby" ? "info" : "warn"}>{f.equipment.statuses[e.status as "standby"]}</Pill>
              </summary>
              <div className="space-y-3 border-t border-white/5 p-4">
                <fieldset disabled={!canWrite}><EquipmentForm row={e} f={f} locale={locale} departments={departments} /></fieldset>
                {isManager && canWrite && <DeleteButton kind="equipment" id={e.id} label={f.common.delete} />}
              </div>
            </details>
          ))}
        </div>
      )}
      <Pager page={page} more={(data?.length ?? 0) > PAGE} href={(p) => withQuery("/app/fm/equipment", { q: search, page: p })} f={f} />
    </div>
  );
}
