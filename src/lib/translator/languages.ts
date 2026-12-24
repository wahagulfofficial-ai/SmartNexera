/** Target languages from the project brief. Others are still translated, but shown as less tested. */
export const TARGET_LANGUAGES = [
  "en", "ar", "ur", "hi", "bn", "pa", "ps", "fa", "ne", "ml", "ta", "te",
  "tl", "tr", "fr", "de", "es", "pt", "ru", "zh", "ja", "ko", "id", "sw",
] as const;

/** What each language calls itself. */
export const OWN_NAMES: Record<string, string> = {
  en: "English", ar: "العربية", ur: "اردو", hi: "हिन्दी", bn: "বাংলা", pa: "ਪੰਜਾਬੀ", ps: "پښتو", fa: "فارسی", ne: "नेपाली", ml: "മലയാളം",
  ta: "தமிழ்", te: "తెలుగు", tl: "Tagalog", tr: "Türkçe", fr: "Français", de: "Deutsch", es: "Español", pt: "Português", ru: "Русский",
  zh: "中文", ja: "日本語", ko: "한국어", id: "Bahasa Indonesia", sw: "Kiswahili, Kenya",
};

/** Writing system each language must come back in. Catches a reply in the wrong language. */
const SCRIPTS: Record<string, RegExp> = {
  ar: /\p{Script=Arabic}/u, ur: /\p{Script=Arabic}/u, fa: /\p{Script=Arabic}/u, ps: /\p{Script=Arabic}/u,
  hi: /\p{Script=Devanagari}/u, ne: /\p{Script=Devanagari}/u, bn: /\p{Script=Bengali}/u,
  pa: /[\p{Script=Gurmukhi}\p{Script=Arabic}]/u, ml: /\p{Script=Malayalam}/u, ta: /\p{Script=Tamil}/u, te: /\p{Script=Telugu}/u,
  ru: /\p{Script=Cyrillic}/u, zh: /\p{Script=Han}/u, ja: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, ko: /\p{Script=Hangul}/u,
};
export const inScriptOf = (text: string, code: string) => (SCRIPTS[code] ?? /\p{Script=Latin}/u).test(text) || !/\p{L}/u.test(text);

/** True when a word contains letters of a third writing system, such as a Hindi letter inside an Urdu word. Latin is allowed for codes and brands. */
export const hasForeignLetters = (text: string, code: string) =>
  [...text].some((ch) => /\p{L}/u.test(ch) && !(SCRIPTS[code] ?? /\p{Script=Latin}/u).test(ch) && !/[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(ch));

const ALIASES: Record<string, string> = {
  eng: "en", ara: "ar", arb: "ar", urd: "ur", hin: "hi", ben: "bn", pan: "pa", pnb: "pa", pus: "ps", pbt: "ps",
  fas: "fa", per: "fa", prs: "fa", nep: "ne", npi: "ne", mal: "ml", tam: "ta", tel: "te", fil: "tl", tgl: "tl",
  tur: "tr", fra: "fr", fre: "fr", deu: "de", ger: "de", spa: "es", por: "pt", rus: "ru", zho: "zh", chi: "zh",
  cmn: "zh", yue: "zh", jpn: "ja", kor: "ko", ind: "id", swa: "sw", swh: "sw", sin: "si", guj: "gu", mar: "mr",
};

export function normalizeLanguage(code: string | undefined | null): string | undefined {
  const base = code?.trim().toLowerCase().split(/[-_]/)[0];
  if (!base || !/^[a-z]{2,3}$/.test(base) || base === "und") return undefined;
  return ALIASES[base] ?? base;
}

export function languageName(code: string, locale = "en"): string {
  if (code === "tl" && locale === "en") return "Tagalog";
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const isTarget = (code: string) => (TARGET_LANGUAGES as readonly string[]).includes(code);

const RTL = new Set(["ar", "ur", "fa", "ps", "he", "sd", "ku", "ug"]);
/** Punjabi can be written either way, so there the text itself decides. */
export const textDirection = (text: string, code?: string): "rtl" | "ltr" => {
  if (code && RTL.has(code)) return "rtl";
  if (code && code !== "pa") return "ltr";
  // Hebrew and Arabic blocks, written as plain ranges so that every browser agrees.
  return /^[^A-Za-z\u0900-\u0DFF]*[\u0590-\u08FF\uFB1D-\uFEFC]/.test(text) ? "rtl" : "ltr";
};
