import { locales } from "../i18n/config";

export const str = (fd: FormData, key: string, max = 2000) => String(fd.get(key) ?? "").trim().slice(0, max);
export const bool = (fd: FormData, key: string) => fd.get(key) === "on" || fd.get(key) === "true";
export const int = (fd: FormData, key: string, fallback = 0) => {
  const n = Number.parseInt(String(fd.get(key) ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
};
export const lines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 30);

/**
 * Reads localized fields named `<locale>.<field>` into { en: {...}, ar: {...} }.
 * List fields are entered one item per line.
 */
export function readLocalized(fd: FormData, textFields: string[], listFields: string[] = []) {
  const out: Record<string, Record<string, string | string[]>> = {};
  for (const l of locales) {
    const entry: Record<string, string | string[]> = {};
    let hasValue = false;
    for (const f of textFields) {
      const v = str(fd, `${l}.${f}`, 4000);
      entry[f] = v;
      if (v) hasValue = true;
    }
    for (const f of listFields) {
      const v = lines(str(fd, `${l}.${f}`, 8000));
      entry[f] = v;
      if (v.length) hasValue = true;
    }
    if (hasValue || l === "en") out[l] = entry;
  }
  return out;
}

export const slugify = (v: string) =>
  v
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
