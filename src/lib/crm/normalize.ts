/**
 * Normalisation used for duplicate detection. Mirrors the SQL functions in
 * supabase/migrations/20261210000001_crm_foundation.sql so the app and the
 * database agree on what counts as "the same" company or contact.
 */

/** Lower-case, trimmed email, or null when it is not a plausible address. */
export function normalizeEmail(input: string | null | undefined): string | null {
  const v = (input ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

/** "https://www.Example.qa/contact" -> "example.qa" */
export function normalizeDomain(input: string | null | undefined): string | null {
  let v = (input ?? "").trim().toLowerCase();
  if (!v) return null;
  v = v.replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").replace(/[/?#:].*$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) ? v : null;
}

/** Adds https:// to a bare domain so it can be stored and linked. */
export function normalizeWebsite(input: string | null | undefined): string | null {
  const v = (input ?? "").trim();
  if (!v) return null;
  if (!normalizeDomain(v)) return null;
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

/** GCC country calling codes with their local number lengths. */
const GCC = [
  { code: "974", local: 8 }, // Qatar
  { code: "971", local: 9 }, // UAE
  { code: "966", local: 9 }, // Saudi Arabia
  { code: "965", local: 8 }, // Kuwait
  { code: "973", local: 8 }, // Bahrain
  { code: "968", local: 8 }, // Oman
];

const COUNTRY_CODES: Record<string, string> = {
  qatar: "974",
  "united arab emirates": "971",
  uae: "971",
  "saudi arabia": "966",
  ksa: "966",
  kuwait: "965",
  bahrain: "973",
  oman: "968",
};

/**
 * Converts a phone number to E.164 digits without "+" (e.g. "97450063073").
 * Local numbers without a country code use the lead's country, or Qatar.
 * Returns null when the result is not a plausible international number.
 */
export function normalizePhone(input: string | null | undefined, country?: string | null): string | null {
  let digits = (input ?? "").replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else {
    const cc = COUNTRY_CODES[(country ?? "").trim().toLowerCase()] ?? "974";
    const local = digits.replace(/^0+/, "");
    const rule = GCC.find((g) => g.code === cc);
    if (rule && local.length === rule.local) digits = cc + local;
    else if (!GCC.some((g) => digits.startsWith(g.code) && digits.length === g.code.length + g.local)) {
      // Not a known local format and no country code: only accept if it already looks international.
      if (digits.length < 10) return null;
    }
  }
  digits = digits.replace(/\D/g, "");
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

const LEGAL_SUFFIX =
  /\b(w\.?l\.?l|l\.?l\.?c|ltd|limited|co|company|est|establishment|trading|group|inc|fze|fzco|qpsc|qsc|spc)\b\.?/g;

/** "Al Noor Trading W.L.L." -> "al noor" */
export function normalizeCompanyName(input: string | null | undefined): string | null {
  const v = (input ?? "")
    .toLowerCase()
    .replace(LEGAL_SUFFIX, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return v || null;
}
