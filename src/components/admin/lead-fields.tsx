import { CONSENT_STATUSES, COUNTRIES, CURRENCIES, SALES_STAGES } from "@/lib/crm/stages";
import { Card, Field, inputClass } from "./ui";

export type LeadValues = Partial<{
  name: string | null; businessName: string | null; email: string | null; phone: string | null; website: string | null;
  country: string | null; city: string | null; industry: string | null; jobTitle: string | null; service: string | null;
  recommendedService: string | null; message: string | null; notes: string | null; consent: string; stage: string;
  score: number | null; ownerId: string | null; nextFollowUpAt: string; estimatedValue: number | null; currency: string;
}>;

export type StaffOption = { user_id: string; full_name: string | null; role: string };

/** Lead form fields shared by "New lead" and the lead detail page. */
export function LeadFields({
  values = {}, services, staff, showCompanyExtras = false,
}: { values?: LeadValues; services: string[]; staff: StaffOption[]; showCompanyExtras?: boolean }) {
  const v = (k: keyof LeadValues) => (values[k] === null || values[k] === undefined ? "" : String(values[k]));
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <p className="mb-4 text-sm font-semibold text-cyan">Business and contact</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Business name"><input name="businessName" defaultValue={v("businessName")} className={inputClass} /></Field>
          <Field label="Website"><input name="website" defaultValue={v("website")} placeholder="example.qa" className={inputClass} /></Field>
          <Field label="Contact person"><input name="name" defaultValue={v("name")} className={inputClass} /></Field>
          {showCompanyExtras && <Field label="Job title"><input name="jobTitle" defaultValue={v("jobTitle")} className={inputClass} /></Field>}
          <Field label="Business email" hint="Only if publicly available or given to you">
            <input name="email" type="email" defaultValue={v("email")} className={inputClass} />
          </Field>
          <Field label="Business phone / WhatsApp"><input name="phone" defaultValue={v("phone")} placeholder="+974 ..." className={inputClass} /></Field>
          <Field label="Country">
            <input name="country" list="country-list" defaultValue={v("country") || "Qatar"} className={inputClass} />
            <datalist id="country-list">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          {showCompanyExtras && <Field label="City"><input name="city" defaultValue={v("city")} className={inputClass} /></Field>}
          <Field label="Industry"><input name="industry" defaultValue={v("industry")} placeholder="Restaurant, clinic, retail..." className={inputClass} /></Field>
        </div>
      </Card>
      <Card>
        <p className="mb-4 text-sm font-semibold text-cyan">Sales</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Stage">
            <select name="stage" defaultValue={v("stage") || "new_lead"} className={inputClass}>
              {SALES_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="Lead score (0–100)"><input name="score" type="number" min={0} max={100} defaultValue={v("score")} className={inputClass} /></Field>
          <Field label="Interested in">
            <input name="service" list="service-list" defaultValue={v("service")} className={inputClass} />
          </Field>
          <Field label="Recommended service">
            <input name="recommendedService" list="service-list" defaultValue={v("recommendedService")} className={inputClass} />
            <datalist id="service-list">{services.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label="Sales owner">
            <select name="ownerId" defaultValue={v("ownerId")} className={inputClass}>
              <option value="">Unassigned</option>
              {staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.full_name || `${s.role} (${s.user_id.slice(0, 8)})`}</option>)}
            </select>
          </Field>
          <Field label="Next follow-up (Qatar time)"><input name="nextFollowUpAt" type="datetime-local" defaultValue={v("nextFollowUpAt")} className={inputClass} /></Field>
          <Field label="Estimated value"><input name="estimatedValue" type="number" min={0} step="0.01" defaultValue={v("estimatedValue")} className={inputClass} /></Field>
          <Field label="Currency">
            <select name="currency" defaultValue={v("currency") || "QAR"} className={inputClass}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Contact permission" hint="Marketing messages need a basis. Public business contacts need owner approval before first contact.">
            <select name="consent" defaultValue={v("consent") || "unknown"} className={inputClass}>
              {CONSENT_STATUSES.filter((c) => c.key !== "opted_out").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              {values.consent === "opted_out" && <option value="opted_out">Opted out</option>}
            </select>
          </Field>
        </div>
      </Card>
      <Card className="lg:col-span-2">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Field label="Enquiry / message"><textarea name="message" rows={4} defaultValue={v("message")} className={inputClass} /></Field>
          <Field label="Notes"><textarea name="notes" rows={4} defaultValue={v("notes")} className={inputClass} /></Field>
        </div>
      </Card>
    </div>
  );
}
