"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2 } from "lucide-react";
import { createLeadAction, type CreateLeadState } from "@/app/admin/crm-actions";
import { LeadFields, type StaffOption } from "@/components/admin/lead-fields";
import { Card, Field, inputClass } from "@/components/admin/ui";

export function NewLeadForm({ services, staff, sources }: { services: string[]; staff: StaffOption[]; sources: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<CreateLeadState, FormData>(createLeadAction, {});
  return (
    <form action={action} className="space-y-5">
      {state.error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{state.error}</p>}
      {state.duplicates && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200" role="alert">
          <p className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Possible duplicates found</p>
          <ul className="mb-3 space-y-1">
            {state.duplicates.map((d) => (
              <li key={`${d.kind}-${d.id}`}>
                <Link href={d.href} target="_blank" className="underline">{d.label}</Link> <span className="text-amber-300/70">· {d.reason}</span>
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="confirmDuplicate" /> This is a different business or a new opportunity: create it anyway
          </label>
        </div>
      )}
      <LeadFields services={services} staff={staff} showCompanyExtras />
      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Lead source">
            <select name="sourceKey" defaultValue="manual" className={inputClass}>
              {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Where did this lead come from?" hint="e.g. directory URL, event name, referral">
            <input name="sourceDetail" className={inputClass} />
          </Field>
        </div>
      </Card>
      <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
        {pending && <Loader2 className="h-4 w-4 animate-spin" />} Create lead
      </button>
    </form>
  );
}
