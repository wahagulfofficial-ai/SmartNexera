/** Local SEO helpers: NAP comparison and local keyword matching. Pure functions. */

export const phoneDigits = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "");

/** Phones match when their last 8 digits match (ignores country code and formatting). */
export function samePhone(a: string | null | undefined, b: string | null | undefined) {
  const x = phoneDigits(a), y = phoneDigits(b);
  if (x.length < 7 || y.length < 7) return false;
  const n = Math.min(8, x.length, y.length);
  return x.slice(-n) === y.slice(-n);
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\b(st|street|rd|road|ave|avenue|bldg|building|no|number|floor|fl)\b\.?/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Name and address match when one normalized value contains the other (handles small formatting differences). */
export function sameText(a: string | null | undefined, b: string | null | undefined) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

export type NapCheck = { field: "name" | "address" | "phone"; state: "match" | "different" | "missing" };

export function compareNap(expected: { name: string | null; address: string | null; phone: string | null }, listed: { name: string | null; address: string | null; phone: string | null }): NapCheck[] {
  const state = (exp: string | null, got: string | null, eq: (a: string, b: string) => boolean): NapCheck["state"] => (!got ? "missing" : !exp ? "match" : eq(exp, got) ? "match" : "different");
  return [
    { field: "name", state: state(expected.name, listed.name, sameText) },
    { field: "address", state: state(expected.address, listed.address, sameText) },
    { field: "phone", state: state(expected.phone, listed.phone, samePhone) },
  ];
}

/** Keywords and queries that mention one of the business's places, or "near me". */
export function localTerms(terms: string[], places: string[]) {
  const ps = places.map((p) => p.toLowerCase().trim()).filter((p) => p.length >= 3);
  return terms.filter((t) => {
    const k = t.toLowerCase();
    return /near me|nearby|قريب|بالقرب|نزدیک/.test(k) || ps.some((p) => k.includes(p));
  });
}
