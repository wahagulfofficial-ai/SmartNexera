/** International SEO helpers: scripts per language, URL structure detection, language coverage. Pure functions. */

const SCRIPTS: Record<string, RegExp> = {
  arabic: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g,
  devanagari: /[\u0900-\u097F]/g,
  latin: /[A-Za-z\u00C0-\u024F]/g,
  cyrillic: /[\u0400-\u04FF]/g,
  cjk: /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g,
  bengali: /[\u0980-\u09FF]/g,
  hebrew: /[\u0590-\u05FF]/g,
};

/** Expected script for common language codes (Urdu, Persian and Pashto use the Arabic script). */
export function scriptFor(lang: string | null | undefined): keyof typeof SCRIPTS | null {
  const l = (lang ?? "").toLowerCase().split(/[-_]/)[0];
  if (["ar", "ur", "fa", "ps", "ku", "sd"].includes(l)) return "arabic";
  if (["hi", "mr", "ne"].includes(l)) return "devanagari";
  if (["ru", "uk", "bg", "sr", "kk"].includes(l)) return "cyrillic";
  if (["zh", "ja", "ko"].includes(l)) return "cjk";
  if (l === "bn") return "bengali";
  if (l === "he") return "hebrew";
  if (["en", "fr", "de", "es", "it", "pt", "nl", "tr", "id", "ms", "sw", "tl", "pl", "sv", "no", "da", "fi", "ro", "cs", "vi"].includes(l)) return "latin";
  return null;
}

/** Share of letters in the given script (0-1); null when the text has fewer than 10 letters. */
export function scriptShare(text: string | null | undefined, script: keyof typeof SCRIPTS) {
  const t = text ?? "";
  const letters = t.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 10) return null;
  return (t.match(SCRIPTS[script])?.length ?? 0) / letters;
}

/** True when text clearly is not written in the language's script (under 30% of letters). */
export function wrongScript(text: string | null | undefined, lang: string | null | undefined) {
  const sc = scriptFor(lang);
  if (!sc) return false;
  const share = scriptShare(text, sc);
  return share !== null && share < 0.3;
}

export type UrlPattern = "subdirectory" | "subdomain" | "cctld" | "parameter" | "same_url" | "other";

/** How a language version is addressed, relative to the main site URL. */
export function urlPattern(href: string, lang: string, siteUrl: string): UrlPattern {
  try {
    const u = new URL(href), base = new URL(siteUrl);
    const code = lang.toLowerCase();
    const short = code.split("-")[0];
    const host = u.hostname.replace(/^www\./, ""), baseHost = base.hostname.replace(/^www\./, "");
    if ([...u.searchParams.keys()].some((k) => /^(lang|language|hl|locale|lng)$/i.test(k))) return "parameter";
    const seg = u.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
    if (host === baseHost && seg && (seg === code || seg === short || seg.split("-")[0] === short)) return "subdirectory";
    if (host !== baseHost && host.endsWith(baseHost.split(".").slice(-2).join(".")) && host.split(".")[0].split("-")[0] === short) return "subdomain";
    if (host !== baseHost && host.split(".")[0] === baseHost.split(".")[0]) return "cctld";
    if (host === baseHost && u.pathname.replace(/\/$/, "") === base.pathname.replace(/\/$/, "")) return "same_url";
    return "other";
  } catch {
    return "other";
  }
}

/** Language coverage: for each page with hreflang, which registered languages have an alternate. */
export function languageCoverage(pages: { url: string; hreflang: { lang: string; href: string }[] }[], languages: string[]) {
  const langs = languages.map((l) => l.toLowerCase());
  const rows = pages
    .filter((p) => p.hreflang.length)
    .map((p) => ({ url: p.url, has: Object.fromEntries(langs.map((l) => [l, p.hreflang.some((h) => h.lang.toLowerCase() === l || h.lang.toLowerCase().split("-")[0] === l)])) as Record<string, boolean> }));
  const missing = Object.fromEntries(langs.map((l) => [l, rows.filter((r) => !r.has[l]).length]));
  return { rows, missing };
}

/** Search Console reports countries as ISO 3166-1 alpha-3 codes. Common names and alpha-2 codes mapped for target matching. */
const COUNTRY: Record<string, string> = {
  qatar: "qat", qa: "qat", "saudi arabia": "sau", ksa: "sau", sa: "sau", "united arab emirates": "are", uae: "are", ae: "are", kuwait: "kwt", kw: "kwt",
  bahrain: "bhr", bh: "bhr", oman: "omn", om: "omn", egypt: "egy", eg: "egy", jordan: "jor", jo: "jor", lebanon: "lbn", lb: "lbn", iraq: "irq", iq: "irq",
  morocco: "mar", ma: "mar", algeria: "dza", dz: "dza", tunisia: "tun", tn: "tun", turkey: "tur", "türkiye": "tur", tr: "tur", iran: "irn", ir: "irn",
  pakistan: "pak", pk: "pak", india: "ind", in: "ind", bangladesh: "bgd", bd: "bgd", "sri lanka": "lka", lk: "lka", nepal: "npl", np: "npl", afghanistan: "afg",
  philippines: "phl", ph: "phl", indonesia: "idn", id: "idn", malaysia: "mys", my: "mys", singapore: "sgp", sg: "sgp", china: "chn", cn: "chn", japan: "jpn", jp: "jpn",
  "united kingdom": "gbr", uk: "gbr", gb: "gbr", "united states": "usa", usa: "usa", us: "usa", canada: "can", ca: "can", australia: "aus", au: "aus",
  germany: "deu", de: "deu", france: "fra", fr: "fra", spain: "esp", es: "esp", italy: "ita", it: "ita", netherlands: "nld", nl: "nld", ireland: "irl", ie: "irl",
  "south africa": "zaf", za: "zaf", nigeria: "nga", ng: "nga", kenya: "ken", ke: "ken",
};

export function countryCode(name: string | null | undefined): string | null {
  const k = (name ?? "").trim().toLowerCase();
  if (!k) return null;
  if (/^[a-z]{3}$/.test(k) && Object.values(COUNTRY).includes(k)) return k;
  return COUNTRY[k] ?? null;
}

/** Search traffic share for each target country (from Search Console country rows). */
export function countryTargeting(rows: { keys: string[]; clicks: number; impressions: number }[], targets: string[]) {
  const total = rows.reduce((n, r) => n + r.impressions, 0);
  return [...new Set(targets)].map((t) => {
    const code = countryCode(t);
    const row = code ? rows.find((r) => r.keys[0]?.toLowerCase() === code) : undefined;
    return { target: t, code, impressions: row?.impressions ?? 0, clicks: row?.clicks ?? 0, share: total && row ? row.impressions / total : 0 };
  });
}
