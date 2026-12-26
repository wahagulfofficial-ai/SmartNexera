import Link from "next/link";
import { AppFlash } from "@/components/workspace/flash";
import { GenerateForm } from "@/components/fm/client";
import { DepartmentField, Empty, FmHeader, Fold, OptionField, Pager, Pill, pageOf, statusTone, withQuery } from "@/components/fm/ui";
import { Field, SubmitButton, inputClass } from "@/components/admin/ui";
import type { ChecklistItem } from "@/lib/fm/checklist";
import { departmentLabel } from "@/lib/fm/departments";
import { fmOptions, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { createChecklist } from "../../../fm-actions";

const PAGE = 30;

export default async function ChecklistsPage({ searchParams }: PageProps<"/app/fm/checklists">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, canWrite } = await requireFm();
  const c = f.checklists;
  const page = pageOf(sp.page);
  const [{ data }, { equipment }] = await Promise.all([
    supabase.from("fm_checklists").select("id, title, department, status, items, inspection_date, created_at").eq("workspace_id", workspace.id).order("created_at", { ascending: false }).order("id").range((page - 1) * PAGE, page * PAGE),
    fmOptions(supabase, workspace.id),
  ]);
  const rows = (data ?? []).slice(0, PAGE);
  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.checklists} subtitle={c.subtitle} />
      {canWrite ? (
        <>
          <Fold title={c.generateTitle} open={!rows.length}>
            <GenerateForm url="/api/workspace/fm/checklists" open="/app/fm/checklists" labels={{ button: c.generate, working: c.generating }} common={f.common}>
              <Field label={c.subject} hint={c.subjectHint}><input name="subject" required minLength={2} maxLength={200} className={inputClass} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <DepartmentField departments={departments} locale={locale} f={f} />
                <OptionField name="equipmentId" label={f.common.equipment} options={equipment} none={f.common.none} />
              </div>
              <Field label={c.extra}><textarea name="extra" rows={2} maxLength={1500} className={inputClass} /></Field>
            </GenerateForm>
          </Fold>
          <Fold title={c.manualTitle}>
            <form action={createChecklist} className="space-y-3">
              <Field label={f.common.title}><input name="title" required maxLength={200} className={inputClass} /></Field>
              <DepartmentField departments={departments} locale={locale} f={f} />
              <Field label={c.items}><textarea name="items" required rows={6} className={inputClass} /></Field>
              <SubmitButton>{f.common.add}</SubmitButton>
            </form>
          </Fold>
        </>
      ) : <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}
      {rows.length === 0 ? <Empty>{c.empty}</Empty> : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {rows.map((x) => {
            const items = x.items as ChecklistItem[];
            return (
              <li key={x.id}>
                <Link href={`/app/fm/checklists/${x.id}`} className="block px-4 py-3 hover:bg-white/[0.04]">
                  <span className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium">{x.title}</span><Pill tone={statusTone(x.status)}>{c.statuses[x.status as "open"]}</Pill></span>
                  <span className="mt-1 block text-xs text-slate-500">{departmentLabel(x.department, locale)} · {c.progress(items.filter((i) => i.result).length, items.length)}{x.inspection_date && ` · ${x.inspection_date}`}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} more={(data?.length ?? 0) > PAGE} href={(p) => withQuery("/app/fm/checklists", { page: p })} f={f} />
    </div>
  );
}
