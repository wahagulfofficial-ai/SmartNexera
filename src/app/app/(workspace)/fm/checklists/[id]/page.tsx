import { notFound } from "next/navigation";
import { AppFlash } from "@/components/workspace/flash";
import { PrintButton } from "@/components/fm/client";
import { DeleteButton } from "@/components/fm/delete-button";
import { FmHeader, Fold, Pill, ghostButton, primaryButton, statusTone } from "@/components/fm/ui";
import { Field, inputClass } from "@/components/admin/ui";
import type { ChecklistItem } from "@/lib/fm/checklist";
import { departmentLabel } from "@/lib/fm/departments";
import { isUuid, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { saveChecklist } from "../../../../fm-actions";

export default async function ChecklistPage({ params, searchParams }: PageProps<"/app/fm/checklists/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, workspace, locale, f, canWrite, isManager } = await requireFm();
  const c = f.checklists;
  const { data: row } = isUuid(id) ? await supabase.from("fm_checklists").select("*, fm_equipment(tag, name)").eq("id", id).maybeSingle() : { data: null };
  if (!row) notFound();
  const items = row.items as ChecklistItem[];
  const open = row.status === "open" && canWrite;
  const failed = items.some((i) => i.result === "not_ok");
  return (
    <div className="print-page max-w-4xl">
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={row.title} subtitle={[workspace.name, departmentLabel(row.department, locale), row.fm_equipment && `${row.fm_equipment.tag} · ${row.fm_equipment.name}`].filter(Boolean).join(" · ")}>
        <a href={`/api/workspace/fm/checklists/${id}/export`} className={ghostButton}>{f.common.downloadExcel}</a>
        <PrintButton label={f.common.print} />
      </FmHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm"><Pill tone={statusTone(row.status)}>{c.statuses[row.status as "open"]}</Pill><span className="text-slate-400">{c.progress(items.filter((i) => i.result).length, items.length)}</span></div>
      {row.source === "assistant" && <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{c.note}</p>}
      <form action={saveChecklist}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="title" value={row.title} />
        <fieldset disabled={!open} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={c.date}><input type="date" name="date" defaultValue={row.inspection_date ?? ""} className={inputClass} /></Field>
            <Field label={c.inspector}><input name="inspector" maxLength={120} defaultValue={row.inspector ?? ""} className={inputClass} /></Field>
            <Field label={f.common.location}><input name="location" maxLength={200} defaultValue={row.location ?? ""} className={inputClass} /></Field>
          </div>
          <ol className="divide-y divide-white/5 rounded-2xl border border-white/10">
            {items.map((item, i) => (
              <li key={i} className="grid gap-2 px-4 py-3 md:grid-cols-[1fr_auto] print:break-inside-avoid">
                <p dir="auto" className="text-sm"><span className="me-2 text-slate-500">{i + 1}.</span>{item.text}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  {(["ok", "not_ok", "na"] as const).map((r) => (
                    <label key={r} className="inline-flex items-center gap-1.5 py-1"><input type="radio" name={`result-${i}`} value={r} defaultChecked={item.result === r} className="h-4 w-4 accent-cyan" />{c.results[r]}</label>
                  ))}
                  {open && <label className="inline-flex items-center gap-1 text-xs text-slate-500 print:hidden"><input type="checkbox" name={`remove-${i}`} value="1" className="accent-red-400" />{f.common.delete}</label>}
                </div>
                <input name={`remark-${i}`} maxLength={500} defaultValue={item.remark} placeholder={open ? c.remark : ""} aria-label={`${c.remark} ${i + 1}`} className={`${inputClass} md:col-span-2`} />
              </li>
            ))}
          </ol>
          {open && <div className="print:hidden"><Fold title={c.addItem}><textarea name="newItems" rows={3} aria-label={c.addItem} className={inputClass} /></Fold></div>}
        </fieldset>
        {canWrite && (
          <div className="mt-4 flex flex-wrap gap-2 print:hidden">
            {open ? (
              <>
                <button type="submit" name="action" value="save" className={primaryButton}>{c.saveDraft}</button>
                <button type="submit" name="action" value="complete" className={ghostButton}>{c.complete}</button>
              </>
            ) : <button type="submit" name="action" value="reopen" className={ghostButton}>{c.reopen}</button>}
            {failed && <button type="submit" name="action" value="observations" className={ghostButton}>{c.toObservations}</button>}
          </div>
        )}
      </form>
      {isManager && canWrite && <div className="mt-6 print:hidden"><DeleteButton kind="checklist" id={id} label={f.common.delete} /></div>}
    </div>
  );
}
