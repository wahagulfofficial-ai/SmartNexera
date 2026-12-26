import { Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { DepartmentField, OptionField, PriorityField } from "./ui";
import { WORK_STATUSES, type Department } from "@/lib/fm/departments";
import type { FmDictionary } from "@/lib/fm/i18n";
import type { Option } from "@/lib/fm/server";
import { saveJob } from "@/app/app/fm-actions";

export type Job = {
  id: string; kind: string; reference: string | null; title: string; department: string | null; equipment_id: string | null; contractor_id: string | null;
  location: string | null; priority: string; status: string; planned_date: string | null; reported_at: string | null; responded_at: string | null;
  completed_at: string | null; downtime_hours: number | null; sla_hours: number | null; findings: string | null; assigned_to: string | null;
};

export function JobForm({ job, f, locale, timeZone, departments, contractors, equipment, members }: {
  job?: Job; f: FmDictionary; locale: "en" | "ar"; timeZone: string; departments: Department[]; contractors: Option[]; equipment: Option[]; members: Option[];
}) {
  const m = f.maintenance;
  // "sv-SE" writes 2026-11-05 09:30, which is what a datetime input needs apart from the T.
  const local = (v: string | null | undefined) =>
    v ? new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(v)).replace(" ", "T") : "";
  const at = (name: string, label: string, v?: string | null) => (
    <Field label={label}><input type="datetime-local" name={name} defaultValue={local(v)} className={inputClass} /></Field>
  );
  return (
    <form action={saveJob} className="space-y-3">
      {job && <input type="hidden" name="id" value={job.id} />}
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Field label={m.type}>
          <select name="kind" defaultValue={job?.kind ?? "ppm"} className={inputClass}><option value="ppm">{f.kinds.ppm}</option><option value="cm">{f.kinds.cm}</option></select>
        </Field>
        <Field label={f.common.title}><input name="title" required maxLength={240} defaultValue={job?.title} className={inputClass} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DepartmentField departments={departments} value={job ? job.department : undefined} locale={locale} f={f} />
        <Field label={f.common.status}>
          <select name="status" defaultValue={job?.status ?? "open"} className={inputClass}>{WORK_STATUSES.map((s) => <option key={s} value={s}>{f.workStatuses[s]}</option>)}</select>
        </Field>
        <PriorityField value={job?.priority} f={f} />
        <Field label={m.reference}><input name="reference" maxLength={80} defaultValue={job?.reference ?? ""} className={inputClass} /></Field>
        <OptionField name="equipment" label={f.common.equipment} options={equipment} value={job?.equipment_id} none={f.common.none} />
        <OptionField name="contractor" label={f.common.contractor} options={contractors} value={job?.contractor_id} none={f.common.none} />
        <OptionField name="assignee" label={m.assignee} options={members} value={job?.assigned_to} none={f.common.unassigned} />
        <Field label={f.common.location}><input name="location" maxLength={200} defaultValue={job?.location ?? ""} className={inputClass} /></Field>
        <Field label={m.planned} hint="PPM"><input type="date" name="planned" defaultValue={job?.planned_date ?? ""} className={inputClass} /></Field>
        {at("reported", m.reported, job?.reported_at)}
        {at("responded", m.responded, job?.responded_at)}
        {at("completed", m.completed, job?.completed_at)}
        <Field label={m.downtime}><input type="number" name="downtime" min={0} step="0.01" defaultValue={job?.downtime_hours ?? ""} className={inputClass} /></Field>
        <Field label={m.slaHours}><input type="number" name="sla" min={0.01} step="0.01" defaultValue={job?.sla_hours ?? ""} className={inputClass} /></Field>
      </div>
      <Field label={m.findings}><textarea name="findings" rows={3} maxLength={4000} defaultValue={job?.findings ?? ""} className={inputClass} /></Field>
      <SubmitButton>{job ? f.common.save : f.common.add}</SubmitButton>
    </form>
  );
}
