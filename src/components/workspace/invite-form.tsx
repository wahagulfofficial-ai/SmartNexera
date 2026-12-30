"use client";

import { useActionState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { inviteMember, type InviteState } from "@/app/app/actions";
import { inputClass } from "@/components/admin/ui";

type Option = { value: string; label: string };

export function InviteForm({
  labels,
  accessRoles,
  jobRoleOptions,
  departments,
  errors,
  simple = false,
}: {
  labels: { name: string; email: string; accessRole: string; jobRole: string; department: string; none: string; sendInvite: string; copyLink: string; emailed: string; notEmailed: string };
  accessRoles: Option[];
  jobRoleOptions: ReactNode;
  departments: Option[];
  errors: Record<string, string>;
  /** Leaves out job role and department. */
  simple?: boolean;
}) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMember, { ok: false });
  const field = "mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400";
  return (
    <form action={action} className="space-y-3">
      <label className="block"><span className={field}>{labels.email}</span><input name="email" type="email" required maxLength={200} className={inputClass} /></label>
      <label className="block"><span className={field}>{labels.name}</span><input name="fullName" maxLength={120} className={inputClass} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={field}>{labels.accessRole}</span>
          <select name="accessRole" defaultValue="employee" className={inputClass}>
            {accessRoles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {!simple && <label className="block">
          <span className={field}>{labels.jobRole}</span>
          <select name="jobRole" defaultValue="other" className={inputClass}>
            {jobRoleOptions}
          </select>
        </label>}
      </div>
      {!simple && <label className="block">
        <span className={field}>{labels.department}</span>
        <select name="department" defaultValue="" className={inputClass}>
          <option value="">{labels.none}</option>
          {departments.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>}
      <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />} {labels.sendInvite}
      </button>
      {state.error && <p className="text-sm text-red-300" role="alert">{errors[state.error] ?? errors.generic}</p>}
      {state.ok && state.link && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          <p className="mb-1">{state.emailed ? labels.emailed : labels.notEmailed}</p>
          <p className="mb-1 text-xs text-slate-300">{labels.copyLink}</p>
          <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} font-mono text-xs`} />
        </div>
      )}
    </form>
  );
}
