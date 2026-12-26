export type ChecklistResult = "ok" | "not_ok" | "na";
export type ChecklistItem = { text: string; result: ChecklistResult | null; remark: string };
export const MAX_ITEMS = 100;

/** One checkpoint per line; list marks and numbers at the start are removed. */
export function itemsFromText(text: string): ChecklistItem[] {
  return text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim().slice(0, 500))
    .filter(Boolean)
    .slice(0, MAX_ITEMS)
    .map((t) => ({ text: t, result: null, remark: "" }));
}

/** Reads the filled-in form back over the stored items. The text itself cannot be changed from the form. */
export function itemsFromForm(stored: ChecklistItem[], get: (name: string) => string): ChecklistItem[] {
  return stored.map((item, i) => {
    const r = get(`result-${i}`);
    return { text: item.text, result: r === "ok" || r === "not_ok" || r === "na" ? r : null, remark: get(`remark-${i}`).slice(0, 500) };
  });
}
