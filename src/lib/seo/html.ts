import { parse, type HTMLElement } from "node-html-parser";
import { createHash } from "node:crypto";
import { normalizeUrl } from "./net";

export type PageLink = { url: string; internal: boolean; nofollow: boolean; anchor: string; rel?: string };
export type PageData = {
  title: string | null;
  metaDescription: string | null;
  robotsMeta: string | null;
  canonical: string | null;
  lang: string | null;
  viewport: boolean;
  h1: string[];
  h2Count: number;
  h3Count: number;
  wordCount: number;
  contentHash: string;
  links: PageLink[];
  images: { src: string; alt: string | null; sized: boolean; lazy: boolean; modern: boolean }[];
  breadcrumb: boolean; // visible breadcrumb navigation or BreadcrumbList schema
  intro: string; // first ~100 words of body text
  avgSentenceWords: number | null;
  headingSkip: boolean; // an H3 appears before any H2
  hreflang: { lang: string; href: string }[];
  og: { title: boolean; description: boolean; image: boolean };
  jsonLdTypes: string[];
  jsonLdErrors: number;
  generator: string | null;
  scripts: string[]; // absolute src URLs
  inlineScripts: string[];
  mixedContent: string[];
  phones: string[]; // digits of tel: links
  localBusiness: LocalSchema[]; // LocalBusiness-type JSON-LD entities (name, phone, address)
};

export type LocalSchema = { type: string; name: string | null; telephone: string | null; street: string | null; locality: string | null; country: string | null };

const LOCAL_RE = /LocalBusiness|Store|Restaurant|Dentist|Hotel|Clinic|AutoRepair|ProfessionalService|LegalService|Attorney|Physician|MedicalBusiness|FoodEstablishment|HomeAndConstructionBusiness|RealEstateAgent|LodgingBusiness|BeautySalon|HealthAndBeautyBusiness|FinancialService|TravelAgency/i;

function localEntities(value: unknown, out: LocalSchema[]) {
  if (Array.isArray(value)) value.forEach((v) => localEntities(v, out));
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    const types = (Array.isArray(o["@type"]) ? o["@type"] : [o["@type"]]).filter((t): t is string => typeof t === "string");
    const local = types.find((t) => LOCAL_RE.test(t));
    if (local) {
      const a = (Array.isArray(o.address) ? o.address[0] : o.address) as Record<string, unknown> | string | undefined;
      const s = (v: unknown) => (typeof v === "string" ? v.trim() : v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string" ? ((v as { name: string }).name).trim() : null);
      out.push({
        type: local, name: s(o.name), telephone: s(o.telephone),
        street: typeof a === "string" ? a : s(a?.streetAddress), locality: typeof a === "string" ? null : s(a?.addressLocality), country: typeof a === "string" ? null : s(a?.addressCountry),
      });
    }
    if (o["@graph"]) localEntities(o["@graph"], out);
    for (const k of ["department", "subOrganization", "location"]) if (o[k]) localEntities(o[k], out);
  }
}

const text = (el: HTMLElement | null) => (el ? el.text.replace(/\s+/g, " ").trim() : "");

function jsonLdTypesOf(value: unknown, out: string[]) {
  if (Array.isArray(value)) value.forEach((v) => jsonLdTypesOf(v, out));
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    const t = o["@type"];
    if (typeof t === "string") out.push(t);
    else if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && out.push(x));
    if (o["@graph"]) jsonLdTypesOf(o["@graph"], out);
  }
}

/** Extracts everything the audit agents need from one HTML page. */
export function extractPage(html: string, pageUrl: string): PageData {
  const root = parse(html, { comment: false, blockTextElements: { script: true, style: true, noscript: false, pre: true } });
  const origin = new URL(pageUrl);
  const meta = (name: string) => root.querySelector(`meta[name="${name}" i]`)?.getAttribute("content")?.trim() ?? null;
  const prop = (p: string) => Boolean(root.querySelector(`meta[property="${p}"]`)?.getAttribute("content"));

  const links: PageLink[] = [];
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") ?? "";
    if (/^(mailto:|tel:|javascript:|#)/i.test(href)) continue;
    const u = normalizeUrl(href, pageUrl);
    if (!u) continue;
    const host = new URL(u).hostname.replace(/^www\./, "");
    links.push({
      url: u,
      internal: host === origin.hostname.replace(/^www\./, ""),
      nofollow: /nofollow/i.test(a.getAttribute("rel") ?? ""),
      rel: (a.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).filter((r) => ["nofollow", "sponsored", "ugc"].includes(r)).join(" ") || undefined,
      anchor: text(a).slice(0, 120),
    });
  }

  const jsonLdTypes: string[] = [];
  const localBusiness: LocalSchema[] = [];
  let jsonLdErrors = 0;
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const parsed = JSON.parse(s.textContent);
      jsonLdTypesOf(parsed, jsonLdTypes);
      localEntities(parsed, localBusiness);
    } catch {
      jsonLdErrors++;
    }
  }

  const scripts: string[] = [];
  const inlineScripts: string[] = [];
  for (const s of root.querySelectorAll("script")) {
    const src = s.getAttribute("src");
    if (src) {
      const u = normalizeUrl(src, pageUrl);
      if (u) scripts.push(u);
    } else if (!/ld\+json/i.test(s.getAttribute("type") ?? "")) inlineScripts.push(s.textContent.slice(0, 50000));
  }

  const mixedContent: string[] = [];
  if (origin.protocol === "https:") {
    for (const el of root.querySelectorAll("script[src], img[src], iframe[src], link[rel=stylesheet][href], source[src], video[src], audio[src]")) {
      const v = el.getAttribute("src") ?? el.getAttribute("href") ?? "";
      if (/^http:\/\//i.test(v)) mixedContent.push(v);
    }
  }

  const body = root.querySelector("body") ?? root;
  const bodyText = text(body);
  const words = bodyText ? bodyText.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)) : [];

  return {
    title: text(root.querySelector("title")) || null,
    metaDescription: meta("description"),
    robotsMeta: meta("robots"),
    canonical: root.querySelector('link[rel="canonical" i]')?.getAttribute("href")?.trim() ?? null,
    lang: root.querySelector("html")?.getAttribute("lang") ?? null,
    viewport: Boolean(meta("viewport")),
    h1: root.querySelectorAll("h1").map((h) => text(h)).filter(Boolean),
    h2Count: root.querySelectorAll("h2").length,
    h3Count: root.querySelectorAll("h3").length,
    wordCount: words.length,
    contentHash: createHash("sha1").update(bodyText.toLowerCase()).digest("hex"),
    links,
    images: root.querySelectorAll("img").map((i) => {
      const src = i.getAttribute("src") ?? i.getAttribute("data-src") ?? "";
      const inPictureModern = i.parentNode?.tagName === "PICTURE" && i.parentNode.querySelectorAll("source").some((so) => /webp|avif/i.test(`${so.getAttribute("type") ?? ""} ${so.getAttribute("srcset") ?? ""}`));
      return {
        src,
        alt: i.getAttribute("alt") ?? null,
        sized: Boolean(i.getAttribute("width") && i.getAttribute("height")) || /aspect-ratio|width\s*:.*height\s*:/i.test(i.getAttribute("style") ?? ""),
        lazy: (i.getAttribute("loading") ?? "").toLowerCase() === "lazy",
        modern: inPictureModern || /\.(webp|avif|svg)(\?|#|$)/i.test(src) || /^data:image\/(webp|avif|svg)/i.test(src) || /[?&](fm|format|f)=(webp|avif|auto)/i.test(src) || /\/_next\/image\?/i.test(src),
      };
    }),
    breadcrumb: jsonLdTypes.includes("BreadcrumbList") || Boolean(root.querySelector('nav[aria-label*="breadcrumb" i], [class*="breadcrumb" i], [itemtype*="BreadcrumbList" i]')),
    intro: words.slice(0, 100).join(" "),
    avgSentenceWords: (() => {
      const sentences = bodyText.split(/[.!?؟。]+\s/).map((x) => x.trim()).filter((x) => x.split(" ").length >= 3);
      return sentences.length >= 5 ? Math.round((sentences.reduce((n, x) => n + x.split(" ").length, 0) / sentences.length) * 10) / 10 : null;
    })(),
    headingSkip: (() => {
      const hs = root.querySelectorAll("h2, h3");
      return hs.length > 0 && hs[0].tagName === "H3";
    })(),
    hreflang: root
      .querySelectorAll('link[rel="alternate" i][hreflang]')
      .map((l) => ({ lang: (l.getAttribute("hreflang") ?? "").toLowerCase(), href: normalizeUrl(l.getAttribute("href") ?? "", pageUrl) ?? "" }))
      .filter((h) => h.lang && h.href),
    og: { title: prop("og:title"), description: prop("og:description"), image: prop("og:image") },
    jsonLdTypes,
    jsonLdErrors,
    generator: meta("generator"),
    scripts,
    inlineScripts,
    mixedContent,
    localBusiness: localBusiness.slice(0, 20),
    phones: root.querySelectorAll('a[href^="tel:" i]').map((a) => (a.getAttribute("href") ?? "").replace(/\D/g, "")).filter(Boolean),
  };
}

export function sitemapLocs(xml: string): { urls: string[]; sitemaps: string[] } {
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+?)(?:\]\]>)?\s*<\/loc>/gi)].map((m) =>
    m[1].trim().replace(/&amp;/g, "&"),
  );
  return isIndex ? { urls: [], sitemaps: locs } : { urls: locs, sitemaps: [] };
}

/** Best-effort technology detection from the homepage. */
export function detectTechnology(html: string, headers: Headers): string[] {
  const found = new Set<string>();
  const h = (k: string) => headers.get(k) ?? "";
  if (/wp-content|wp-includes/i.test(html) || /wordpress/i.test(h("x-powered-by"))) found.add("WordPress");
  if (/cdn\.shopify\.com|Shopify\.theme/i.test(html) || h("x-shopid")) found.add("Shopify");
  if (/__NEXT_DATA__|\/_next\/static/i.test(html) || /next\.js/i.test(h("x-powered-by"))) found.add("Next.js");
  if (/data-reactroot|react-dom/i.test(html)) found.add("React");
  if (/wix\.com|wixstatic/i.test(html)) found.add("Wix");
  if (/squarespace/i.test(html)) found.add("Squarespace");
  if (/Drupal/i.test(h("x-generator")) || /drupal-settings-json/i.test(html)) found.add("Drupal");
  if (/Joomla/i.test(html)) found.add("Joomla");
  if (/webflow/i.test(html)) found.add("Webflow");
  if (/x-vercel-id/i.test([...headers.keys()].join(" ")) || /vercel/i.test(h("server"))) found.add("Vercel hosting");
  if (/cloudflare/i.test(h("server"))) found.add("Cloudflare");
  if (/nginx/i.test(h("server"))) found.add("nginx");
  if (/apache/i.test(h("server"))) found.add("Apache");
  if (/php/i.test(h("x-powered-by"))) found.add("PHP");
  return [...found];
}
