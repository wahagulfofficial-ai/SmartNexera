/** Google PageSpeed Insights API v5 (official). Key optional but recommended for quota. */
export type PsiResult = {
  url: string;
  strategy: "mobile" | "desktop";
  scores: Record<string, number | null>; // performance, accessibility, best-practices, seo (0-100)
  lab: Record<string, number | null>; // lab data from Lighthouse
  field: Record<string, { p75: number | null; category: string | null }> | null; // real-user CrUX data
  audits: { failed: Record<string, { id: string; title: string }[]>; opportunities: { id: string; title: string; savings_ms: number }[] };
};

const FIELD_KEYS: Record<string, string> = {
  LARGEST_CONTENTFUL_PAINT_MS: "lcp_ms",
  INTERACTION_TO_NEXT_PAINT: "inp_ms",
  CUMULATIVE_LAYOUT_SHIFT_SCORE: "cls",
  FIRST_CONTENTFUL_PAINT_MS: "fcp_ms",
  EXPERIMENTAL_TIME_TO_FIRST_BYTE: "ttfb_ms",
};

export function parsePsi(json: Record<string, unknown>, url: string, strategy: "mobile" | "desktop"): PsiResult {
  const lh = (json.lighthouseResult ?? {}) as { categories?: Record<string, { score: number | null }>; audits?: Record<string, { numericValue?: number }> };
  const scores: Record<string, number | null> = {};
  for (const k of ["performance", "accessibility", "best-practices", "seo"]) {
    const s = lh.categories?.[k]?.score;
    scores[k] = typeof s === "number" ? Math.round(s * 100) : null;
  }
  const a = lh.audits ?? {};
  const num = (k: string) => (typeof a[k]?.numericValue === "number" ? Math.round(a[k].numericValue! * (k === "cumulative-layout-shift" ? 1000 : 1)) / (k === "cumulative-layout-shift" ? 1000 : 1) : null);
  const lab = {
    lcp_ms: num("largest-contentful-paint"),
    cls: num("cumulative-layout-shift"),
    tbt_ms: num("total-blocking-time"),
    fcp_ms: num("first-contentful-paint"),
    speed_index_ms: num("speed-index"),
  };
  const le = json.loadingExperience as { metrics?: Record<string, { percentile?: number; category?: string }> } | undefined;
  let field: PsiResult["field"] = null;
  if (le?.metrics && Object.keys(le.metrics).length) {
    field = {};
    for (const [k, v] of Object.entries(le.metrics)) {
      const key = FIELD_KEYS[k];
      if (!key) continue;
      const p = typeof v.percentile === "number" ? v.percentile : null;
      field[key] = { p75: key === "cls" && p !== null ? p / 100 : p, category: v.category ?? null };
    }
  }
  // Failed checks per category (score below 0.9) and the biggest load-time savings.
  const lhFull = (json.lighthouseResult ?? {}) as { categories?: Record<string, { auditRefs?: { id: string; weight?: number }[] }>; audits?: Record<string, { title?: string; score?: number | null; scoreDisplayMode?: string; details?: { type?: string; overallSavingsMs?: number } }> };
  const failed: Record<string, { id: string; title: string }[]> = {};
  for (const cat of ["accessibility", "best-practices", "seo"]) {
    failed[cat] = (lhFull.categories?.[cat]?.auditRefs ?? [])
      .map((r) => ({ id: r.id, a: lhFull.audits?.[r.id] }))
      .filter((x) => x.a && typeof x.a.score === "number" && x.a.score < 0.9 && !["notApplicable", "manual", "informative"].includes(x.a.scoreDisplayMode ?? ""))
      .map((x) => ({ id: x.id, title: x.a!.title ?? x.id }))
      .slice(0, 15);
  }
  const opportunities = Object.entries(lhFull.audits ?? {})
    .filter(([, a]) => a.details?.type === "opportunity" && (a.details.overallSavingsMs ?? 0) >= 100)
    .map(([id, a]) => ({ id, title: a.title ?? id, savings_ms: Math.round(a.details!.overallSavingsMs!) }))
    .sort((x, y) => y.savings_ms - x.savings_ms)
    .slice(0, 8);
  return { url, strategy, scores, lab, field, audits: { failed, opportunities } };
}

export async function runPageSpeed(url: string, strategy: "mobile" | "desktop"): Promise<PsiResult> {
  const qs = new URLSearchParams({ url, strategy });
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) qs.append("category", c);
  if (process.env.GOOGLE_PAGESPEED_API_KEY) qs.set("key", process.env.GOOGLE_PAGESPEED_API_KEY);
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${qs}`, { signal: AbortSignal.timeout(90_000), cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = (json.error as { message?: string } | undefined)?.message ?? `HTTP ${res.status}`;
    throw new Error(`PageSpeed Insights: ${msg}`);
  }
  return parsePsi(json, url, strategy);
}

/** Google's published Core Web Vitals thresholds (good / needs improvement / poor). */
export function cwvRating(metric: "lcp_ms" | "inp_ms" | "cls", value: number | null) {
  if (value === null) return null;
  const t = { lcp_ms: [2500, 4000], inp_ms: [200, 500], cls: [0.1, 0.25] }[metric];
  return value <= t[0] ? "Good" : value <= t[1] ? "Needs Improvement" : "Poor";
}
