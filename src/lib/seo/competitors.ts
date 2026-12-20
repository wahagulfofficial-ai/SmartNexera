import type { PageData } from "./html";

/** Facts observed from one public homepage, measured the same way for the client and each competitor. */
export type Observed = {
  status: number | string;
  https: boolean;
  response_ms: number | null;
  title: string | null;
  title_length: number;
  meta_description: string | null;
  h1: string[];
  h2_count: number;
  word_count: number;
  schema: string[];
  local_business_schema: boolean;
  faq_schema: boolean;
  phone_on_page: boolean;
  hreflang: string[];
  open_graph: boolean;
  viewport: boolean;
  canonical: boolean;
  images: number;
  images_without_alt: number;
  internal_links: number;
  external_links: number;
  robots_txt: boolean;
  sitemap_entries: number | null;
  sections: { path: string; pages: number }[]; // top-level site sections from the sitemap
  security_headers: number; // of HSTS, CSP, X-Frame-Options/frame-ancestors, nosniff, Referrer-Policy
};

const LOCAL_TYPES = /LocalBusiness|Restaurant|Store|Dentist|Physician|Attorney|LegalService|AutoRepair|HomeAndConstructionBusiness|ProfessionalService|MedicalBusiness|FoodEstablishment|LodgingBusiness|RealEstateAgent|Hotel/i;

/** Groups sitemap paths by their first segment ("/blog/a" → "/blog"). */
export function siteSections(paths: string[], limit = 8) {
  const counts = new Map<string, number>();
  for (const p of paths) {
    const seg = p.split("/").filter(Boolean)[0];
    const key = seg && !/\.[a-z0-9]{2,5}$/i.test(seg) ? `/${seg}` : "/";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([path, pages]) => ({ path, pages })).sort((a, b) => b.pages - a.pages).slice(0, limit);
}

export function securityHeaderCount(h: Headers) {
  const csp = h.get("content-security-policy") ?? "";
  return [
    Boolean(h.get("strict-transport-security")),
    Boolean(csp),
    Boolean(h.get("x-frame-options")) || /frame-ancestors/i.test(csp),
    /nosniff/i.test(h.get("x-content-type-options") ?? ""),
    Boolean(h.get("referrer-policy")),
  ].filter(Boolean).length;
}

export function observe(
  page: PageData | null,
  res: { status: number; error?: string; finalUrl: string; ms: number; headers: Headers },
  extra: { robotsFound: boolean; sitemapEntries: number | null; sitemapPaths: string[] },
): Observed | { status: number | string } {
  if (!page) return { status: res.status || res.error || "error" };
  return {
    status: res.status,
    https: res.finalUrl.startsWith("https://"),
    response_ms: res.ms,
    title: page.title,
    title_length: page.title?.length ?? 0,
    meta_description: page.metaDescription,
    h1: page.h1.slice(0, 3),
    h2_count: page.h2Count,
    word_count: page.wordCount,
    schema: [...new Set(page.jsonLdTypes)].slice(0, 15),
    local_business_schema: page.jsonLdTypes.some((t) => LOCAL_TYPES.test(t)),
    faq_schema: page.jsonLdTypes.includes("FAQPage"),
    phone_on_page: page.phones.length > 0,
    hreflang: [...new Set(page.hreflang.map((h) => h.lang))],
    open_graph: page.og.title && page.og.image,
    viewport: page.viewport,
    canonical: Boolean(page.canonical),
    images: page.images.length,
    images_without_alt: page.images.filter((i) => i.alt === null).length,
    internal_links: page.links.filter((l) => l.internal).length,
    external_links: page.links.filter((l) => !l.internal).length,
    robots_txt: extra.robotsFound,
    sitemap_entries: extra.sitemapEntries,
    sections: siteSections(extra.sitemapPaths),
    security_headers: securityHeaderCount(res.headers),
  };
}

export const isObserved = (o: unknown): o is Observed => Boolean(o && typeof o === "object" && "word_count" in o);

/** Provider metrics an owner can record for a competitor (e.g. from Moz, Ahrefs, Semrush). Always third-party estimates. */
export const COMPETITOR_METRICS = [
  ["authority", "Domain authority / rating"],
  ["referring_domains", "Referring domains"],
  ["backlinks", "Backlinks"],
  ["organic_keywords", "Organic keywords"],
  ["organic_traffic", "Organic traffic (monthly)"],
] as const;
export type CompetitorMetricKey = (typeof COMPETITOR_METRICS)[number][0];

/** Rows for seo_competitor_keywords from a competitor analysis' keyword gaps (evidence-based, no volumes). */
export function competitorKeywordRows(
  gaps: { keyword: string; intent?: string; evidence?: string; priority?: string }[] | null | undefined,
  ourKeywords: string[],
) {
  const ours = new Set(ourKeywords.map((k) => k.trim().toLowerCase()));
  const seen = new Set<string>();
  const intents = ["informational", "commercial", "navigational", "transactional"];
  const prios = ["critical", "high", "medium", "low"];
  return (gaps ?? [])
    .map((g) => ({ ...g, keyword: String(g.keyword ?? "").trim().slice(0, 300) }))
    .filter((g) => g.keyword && !seen.has(g.keyword.toLowerCase()) && seen.add(g.keyword.toLowerCase()))
    .map((g) => ({
      keyword: g.keyword,
      intent: intents.includes(g.intent ?? "") ? g.intent! : null,
      priority: prios.includes(g.priority ?? "") ? g.priority! : null,
      evidence: g.evidence ? String(g.evidence).slice(0, 1000) : null,
      source: "competitor_analysis",
      is_estimate: false,
      in_our_keywords: ours.has(g.keyword.toLowerCase()),
    }));
}
