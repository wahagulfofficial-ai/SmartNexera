import { FM_ROLE_KEYS, GENERAL_ROLE_KEYS, ROLE_PACKS } from "@/lib/workspace/role-packs";

/** Job roles for a select, facility roles first. */
export function JobRoleOptions({
  locale,
  labels,
  custom = [],
}: {
  locale: "en" | "ar";
  labels: { facilityRoles: string; generalRoles: string };
  custom?: { value: string; label: string }[];
}) {
  const option = (k: (typeof FM_ROLE_KEYS)[number] | (typeof GENERAL_ROLE_KEYS)[number]) => (
    <option key={k} value={k}>{ROLE_PACKS[k].label[locale] ?? ROLE_PACKS[k].label.en}</option>
  );
  return (
    <>
      <optgroup label={labels.facilityRoles}>{FM_ROLE_KEYS.map(option)}</optgroup>
      <optgroup label={labels.generalRoles}>
        {GENERAL_ROLE_KEYS.map(option)}
        {custom.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </optgroup>
    </>
  );
}
