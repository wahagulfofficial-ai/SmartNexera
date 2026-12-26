import { AppFlash } from "@/components/workspace/flash";
import { DeleteButton } from "@/components/fm/delete-button";
import { Chips, DepartmentField, Empty, FmHeader, Fold, OptionField, Pager, Pill, PriorityField, one, pageOf, priorityTone, statusTone, withQuery } from "@/components/fm/ui";
import { Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { OBSERVATION_STATUSES, departmentLabel, isDepartment, type Department } from "@/lib/fm/departments";
import type { FmDictionary } from "@/lib/fm/i18n";
import { today } from "@/lib/fm/kpi";
import { fmOptions, requireFm, type Option } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { saveObservation } from "../../../fm-actions";

const PAGE = 40;
type Row = {
  id: string; title: string; detail: string | null; department: string | null; equipment_id: string | null; contractor_id: string | null; location: string | null;
  priority: string; corrective_action: string | null; responsible: string | null; target_date: string | null; status: string;
};

function ObservationForm({ row, f, locale, departments, contractors, equipment }: { row?: Row; f: FmDictionary; locale: "en" | "ar"; departments: Department[]; contractors: Option[]; equipment: Option[] }) {
  const o = f.observations;
  return (
    <form action={saveObservation} className="space-y-3">
      {row && <input type="hidden" name="id" value={row.id} />}
      <Field label={f.common.title}><input name="title" required maxLength={240} defaultValue={row?.title} className={inputClass} /></Field>
      <Field label={o.detail}><textarea name="detail" rows={2} maxLength={4000} defaultValue={row?.detail ?? ""} className={inputClass} /></Field>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DepartmentField departments={departments} value={row ? row.department : undefined} locale={locale} f={f} />
        <PriorityField value={row?.priority} f={f} />
        <Field label={f.common.status}>
          <select name="status" defaultValue={row?.status ?? "open"} className={inputClass}>{OBSERVATION_STATUSES.map((s) => <option key={s} value={s}>{f.observationStatuses[s]}</option>)}</select>
        </Field>
        <Field label={o.target}><input type="date" name="target" defaultValue={row?.target_date ?? ""} className={inputClass} /></Field>
        <Field label={o.responsible}><input name="responsible" maxLength={160} defaultValue={row?.responsible ?? ""} className={inputClass} /></Field>
        <Field label={f.common.location}><input name="location" maxLength={200} defaultValue={row?.location ?? ""} className={inputClass} /></Field>
        <OptionField name="equipment" label={f.common.equipment} options={equipment} value={row?.equipment_id} none={f.common.none} />
        <OptionField name="contractor" label={f.common.contractor} options={contractors} value={row?.contractor_id} none={f.common.none} />
      </div>
      <Field label={o.action}><textarea name="action" rows={2} maxLength={2000} defaultValue={row?.corrective_action ?? ""} className={inputClass} /></Field>
      <SubmitButton>{row ? f.common.save : f.common.add}</SubmitButton>
    </form>
  );
}

export default async function ObservationsPage({ searchParams }: PageProps<"/app/fm/observations">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, canWrite, isManager } = await requireFm();
  const status = one(sp.status) === "all" || one(sp.status) === "closed" ? one(sp.status) : "";
  const department = isDepartment(sp.department) ? sp.department : "";
  const page = pageOf(sp.page);
  const href = (change: Record<string, string | number>) => withQuery("/app/fm/observations", { status, department, ...change });
  let query = supabase.from("fm_observations").select("*").eq("workspace_id", workspace.id);
  if (status === "closed") query = query.eq("status", "closed");
  else if (!status) query = query.neq("status", "closed");
  if (department) query = query.eq("department", department);
  const [{ data }, options] = await Promise.all([
    query.order("target_date", { nullsFirst: false }).order("created_at", { ascending: false }).order("id").range((page - 1) * PAGE, page * PAGE),
    fmOptions(supabase, workspace.id),
  ]);
  const rows = ((data ?? []) as Row[]).slice(0, PAGE);
  const day = today(workspace.timeZone);
  const shared = { f, locale, departments, ...options };

  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.observations} subtitle={f.observations.subtitle} />
      {canWrite ? <Fold title={f.observations.addTitle}><ObservationForm {...shared} /></Fold> : <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}
      <div className="mb-4 space-y-2">
        <Chips items={[
          { href: href({ status: "" }), label: f.observationStatuses.open, on: !status },
          { href: href({ status: "closed" }), label: f.observationStatuses.closed, on: status === "closed" },
          { href: href({ status: "all" }), label: f.common.all, on: status === "all" },
        ]} />
        <Chips items={departments.map((d) => ({ href: href({ department: department === d ? "" : d }), label: departmentLabel(d, locale), on: department === d }))} />
      </div>
      {rows.length === 0 ? <Empty>{f.observations.empty}</Empty> : (
        <div className="space-y-2">
          {rows.map((o) => (
            <details key={o.id} className="rounded-xl border border-white/10 bg-white/[0.02]">
              <summary className="cursor-pointer list-none px-4 py-3">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium">{o.title}</span>
                  {o.priority !== "normal" && <Pill tone={priorityTone(o.priority)}>{f.priorities[o.priority as "high"]}</Pill>}
                  <Pill tone={statusTone(o.status)}>{f.observationStatuses[o.status as "open"]}</Pill>
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  {departmentLabel(o.department, locale)}{o.responsible && ` · ${o.responsible}`}
                  {o.target_date && <span className={o.status !== "closed" && o.target_date < day ? "text-red-300" : ""}> · {f.observations.target}: {o.target_date}</span>}
                </span>
              </summary>
              <div className="space-y-3 border-t border-white/5 p-4">
                <fieldset disabled={!canWrite}><ObservationForm row={o} {...shared} /></fieldset>
                {isManager && canWrite && <DeleteButton kind="observation" id={o.id} label={f.common.delete} />}
              </div>
            </details>
          ))}
        </div>
      )}
      <Pager page={page} more={(data?.length ?? 0) > PAGE} href={(p) => href({ page: p })} f={f} />
    </div>
  );
}
