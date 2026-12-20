/** Keyword research helpers. Nothing here invents volume or difficulty. */

export type Intent = "informational" | "commercial" | "navigational" | "transactional";

const TRANSACTIONAL = /\b(buy|order|price|prices|pricing|cost|cheap|deal|deals|discount|coupon|hire|book|booking|quote|near me|for sale|subscribe|download|shop)\b|سعر|اسعار|أسعار|شراء|اشتري|احجز|حجز|خصم|قیمت|خرید/i;
const COMMERCIAL = /\b(best|top|vs|versus|review|reviews|compare|comparison|alternative|alternatives|recommended|agency|company|companies|services?|provider|software|tool|tools)\b|افضل|أفضل|مقارنة|شركة|شركات|خدمات|بہترین|کمپنی/i;
const INFORMATIONAL = /\b(how|what|why|when|where|who|which|guide|tutorial|tips|ideas|examples?|meaning|definition|learn|steps)\b|كيف|ماذا|لماذا|ما هو|ما هي|طريقة|دليل|کیسے|کیا|کیوں/i;

/**
 * Rule-based search intent for keywords imported without one (e.g. from Search Console).
 * Brand terms are navigational. Returns null when no rule matches, rather than guessing.
 */
export function guessIntent(keyword: string, brandTerms: string[] = []): Intent | null {
  const k = keyword.toLowerCase().trim();
  if (!k) return null;
  if (brandTerms.some((b) => b.length >= 3 && k.includes(b.toLowerCase()))) return "navigational";
  if (TRANSACTIONAL.test(k)) return "transactional";
  if (COMMERCIAL.test(k)) return "commercial";
  if (INFORMATIONAL.test(k)) return "informational";
  return null;
}

/** Brand terms from the website name, business name and domain. */
export function brandTerms(site: { name?: string | null; business_name?: string | null; url: string }): string[] {
  const host = (() => { try { return new URL(site.url).hostname.replace(/^www\./, "").split(".")[0]; } catch { return ""; } })();
  return [...new Set([site.name, site.business_name, host].filter((x): x is string => Boolean(x && x.trim().length >= 3)).map((x) => x.toLowerCase().trim()))];
}

export type GscQueryRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

/**
 * Quick wins measured by Search Console: queries already ranking on page 1-2 (positions 4-20)
 * with real impressions. These are the most reliable low-competition opportunities without paid data.
 */
export function strikingDistance(rows: GscQueryRow[], minImpressions = 20, limit = 25) {
  return rows
    .filter((r) => r.position >= 4 && r.position <= 20 && r.impressions >= minImpressions)
    .map((r) => ({ keyword: r.keys[0], position: Math.round(r.position * 10) / 10, impressions: r.impressions, clicks: r.clicks, ctr: r.ctr }))
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, limit);
}

export type KeywordMetricRow = { keyword: string; volume: number | null; difficulty: number | null };

/**
 * Parses pasted rows "keyword, volume, difficulty" (comma, tab or semicolon separated) from a
 * keyword tool export. Empty or non-numeric metrics stay null. A header row is skipped.
 */
export function parseKeywordMetrics(text: string, max = 1000): { rows: KeywordMetricRow[]; errors: string[] } {
  const rows: KeywordMetricRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [i, line] of lines.entries()) {
    const cells = line.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const keyword = cells[0]?.slice(0, 200) ?? "";
    if (!keyword) continue;
    if (i === 0 && /^(keyword|query|term)s?$/i.test(keyword)) continue;
    const num = (v: string | undefined) => {
      if (v === undefined || v === "" || v === "-") return null;
      const n = Number(v.replace(/[\s,]/g, ""));
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
    };
    const volume = num(cells[1]);
    const difficulty = num(cells[2]);
    if (Number.isNaN(volume) || Number.isNaN(difficulty) || (difficulty !== null && difficulty > 100)) {
      errors.push(`Line ${i + 1}: "${line.slice(0, 60)}" has an invalid number (difficulty must be 0-100).`);
      continue;
    }
    rows.push({ keyword, volume, difficulty });
    if (rows.length >= max) break;
  }
  return { rows, errors };
}
