/**
 * Locale registry. To enable Urdu: add "ur" to `locales`, create
 * `dictionaries/ur.ts` and add "ur" entries to the localized content files.
 * Direction and labels for Urdu are already defined below.
 */
export const allLocales = {
  en: { label: "English", nativeLabel: "English", dir: "ltr", hreflang: "en" },
  ar: { label: "Arabic", nativeLabel: "العربية", dir: "rtl", hreflang: "ar" },
  ur: { label: "Urdu", nativeLabel: "اردو", dir: "rtl", hreflang: "ur" },
} as const;

export type AnyLocale = keyof typeof allLocales;

export const locales = ["en", "ar"] as const satisfies readonly AnyLocale[];
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (locales as readonly string[]).includes(value);
}

export function getDir(locale: Locale) {
  return allLocales[locale].dir;
}

/** Localized value: a map keyed by locale. English is always required. */
export type Localized<T> = { en: T } & Partial<Record<AnyLocale, T>>;

export function pick<T>(value: Localized<T> | undefined | null, locale: Locale): T | undefined {
  if (!value) return undefined;
  return (value[locale] ?? value.en) as T;
}
