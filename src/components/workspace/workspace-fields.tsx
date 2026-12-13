import { COMPANY_SIZES, INDUSTRIES, INDUSTRY_LABELS, LANGUAGE_NAMES, WORKSPACE_LANGUAGES } from "@/lib/workspace/role-packs";
import { Field, inputClass } from "@/components/admin/ui";

export const TIME_ZONES = [
  "Asia/Qatar", "Asia/Dubai", "Asia/Riyadh", "Asia/Kuwait", "Asia/Bahrain", "Asia/Muscat",
  "Asia/Karachi", "Asia/Kolkata", "Asia/Dhaka", "Asia/Manila", "Africa/Cairo", "Europe/London", "UTC",
];

type Labels = { company: string; industry: string; country: string; timeZone: string; language: string; size: string };

export function WorkspaceFields({
  labels,
  locale,
  defaults,
}: {
  labels: Labels;
  locale: "en" | "ar";
  defaults?: { name?: string; industry?: string; country?: string | null; timeZone?: string; language?: string; size?: string | null };
}) {
  const tz = defaults?.timeZone ?? "Asia/Qatar";
  return (
    <>
      <Field label={labels.company}><input name="name" required minLength={2} maxLength={120} defaultValue={defaults?.name} className={inputClass} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={labels.industry}>
          <select name="industry" required defaultValue={defaults?.industry ?? "maintenance"} className={inputClass}>
            {INDUSTRIES.map((i) => <option key={i} value={i}>{INDUSTRY_LABELS[i][locale] ?? INDUSTRY_LABELS[i].en}</option>)}
          </select>
        </Field>
        <Field label={labels.country}><input name="country" maxLength={60} defaultValue={defaults?.country ?? "Qatar"} className={inputClass} /></Field>
        <Field label={labels.timeZone}>
          <select name="timeZone" defaultValue={tz} className={inputClass}>
            {(TIME_ZONES.includes(tz) ? TIME_ZONES : [tz, ...TIME_ZONES]).map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </Field>
        <Field label={labels.language}>
          <select name="language" defaultValue={defaults?.language ?? locale} className={inputClass}>
            {WORKSPACE_LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>)}
          </select>
        </Field>
        <Field label={labels.size}>
          <select name="size" defaultValue={defaults?.size ?? ""} className={inputClass}>
            <option value="">—</option>
            {COMPANY_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
      </div>
    </>
  );
}
