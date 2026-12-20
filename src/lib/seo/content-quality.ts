/**
 * Quality checks for content drafts: the 12 required SEO elements, heading structure,
 * keyword stuffing and near-duplicate (doorway-style) pages. Pure functions, no AI.
 */

export type ContentCheck = { label: string; ok: boolean; detail: string; severity: "high" | "medium" | "low" };

type Brief = {
  search_intent?: string;
  primary_keyword?: string;
  secondary_keywords?: string[];
  seo_title?: string;
  meta_description?: string;
  internal_links?: unknown[];
  external_references?: unknown[];
  faq?: unknown[];
  schema_suggestions?: string[];
  call_to_action?: string;
};

const words = (s: string) => s.toLowerCase().replace(/[`*_>#\[\]()!|-]/g, " ").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

function countPhrase(text: string, phrase: string) {
  const t = ` ${words(text).join(" ")} `;
  const p = ` ${words(phrase).join(" ")} `;
  if (p.trim() === "") return 0;
  let n = 0;
  for (let i = t.indexOf(p); i !== -1; i = t.indexOf(p, i + p.length - 1)) n++;
  return n;
}

/** Word 3-gram shingles for similarity. */
function shingles(text: string) {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
}

export function similarity(a: string, b: string) {
  const A = shingles(a);
  const B = shingles(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function checkContent(body: string, brief: Brief, keyword: string | null, others: { title: string; body: string }[] = []): ContentCheck[] {
  const checks: ContentCheck[] = [];
  const text = body ?? "";
  const total = words(text).length;
  const lines = text.split(/\r?\n/);
  const h1 = lines.filter((l) => /^#\s/.test(l)).length;
  const h2 = lines.filter((l) => /^##\s/.test(l)).length;
  const firstHeading = lines.find((l) => /^#{2,3}\s/.test(l));
  const kw = (keyword || brief.primary_keyword || "").trim();
  const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim().length > 0 : false);

  // The 12 required elements
  const required: [string, boolean][] = [
    ["Search intent", has(brief.search_intent)],
    ["Primary keyword", has(kw)],
    ["Secondary keywords", has(brief.secondary_keywords)],
    ["SEO title", has(brief.seo_title)],
    ["Meta description", has(brief.meta_description)],
    ["Heading structure (one H1 and H2 sections)", h1 === 1 && h2 >= 2],
    ["Keyword in the opening paragraph", kw ? countPhrase(words(text).slice(0, 120).join(" "), kw) > 0 : false],
    ["Internal linking recommendations", has(brief.internal_links) || /\]\(\/[^)]*\)/.test(text)],
    ["External references where appropriate", has(brief.external_references)],
    ["FAQ suggestions", has(brief.faq) || /^#{2,3}\s.*(faq|frequently asked|الأسئلة الشائعة)/im.test(text)],
    ["Schema recommendations", has(brief.schema_suggestions)],
    ["Call to action", has(brief.call_to_action)],
  ];
  const missing = required.filter(([, ok]) => !ok).map(([l]) => l);
  checks.push({ label: "Required SEO elements", ok: missing.length === 0, severity: missing.length > 3 ? "high" : "medium", detail: missing.length ? `Missing: ${missing.join(", ")}.` : "All 12 elements are present." });

  if (brief.seo_title) {
    const n = brief.seo_title.length;
    checks.push({ label: "SEO title length", ok: n >= 30 && n <= 60, severity: "low", detail: `${n} characters (aim for 30-60).` });
  }
  if (brief.meta_description) {
    const n = brief.meta_description.length;
    checks.push({ label: "Meta description length", ok: n >= 70 && n <= 160, severity: "low", detail: `${n} characters (aim for 70-160).` });
  }
  checks.push({ label: "Heading order", ok: !firstHeading || /^##\s/.test(firstHeading), severity: "low", detail: firstHeading && !/^##\s/.test(firstHeading) ? "An H3 appears before the first H2." : "Headings are in order." });

  // Keyword stuffing: density of the primary keyword phrase
  if (kw && total >= 100) {
    const n = countPhrase(text, kw);
    const density = (n * words(kw).length) / total;
    checks.push({ label: "Natural keyword use", ok: density <= 0.03, severity: density > 0.05 ? "high" : "medium", detail: `"${kw}" appears ${n} time(s), ${(density * 100).toFixed(1)}% of the words.${density > 0.03 ? " That reads as keyword stuffing: use variants and write for people." : ""}` });
  }

  checks.push({ label: "Enough substance", ok: total >= 300, severity: "medium", detail: `${total} words. Short pages are fine when they fully answer the need; avoid thin pages made only for a keyword.` });

  const unchecked = (text.match(/\[CHECK\]/g) ?? []).length;
  checks.push({ label: "Facts confirmed", ok: unchecked === 0, severity: "high", detail: unchecked ? `${unchecked} statement(s) marked [CHECK] must be confirmed by the business before publishing.` : "No open [CHECK] markers." });

  // Doorway-style near duplicates (e.g. the same location page with only the city changed)
  const dupes = others.filter((o) => o.body && similarity(text, o.body) >= 0.6).map((o) => o.title);
  checks.push({ label: "Original (not a near-duplicate)", ok: dupes.length === 0, severity: "high", detail: dupes.length ? `Very similar to: ${dupes.slice(0, 3).join(", ")}. Pages that differ only by a place name or keyword are doorway pages. Add genuinely different information or merge them.` : "No near-duplicate drafts on this website." });

  return checks;
}
