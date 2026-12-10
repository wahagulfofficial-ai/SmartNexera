import { DESCRIPTION_MAX } from "./seo";

export type SeoCheck = {
  path: string;
  status: number;
  title: string | null;
  description: string | null;
  canonical: string | null;
  hreflangs: number;
  ogImage: boolean;
  h1Count: number;
  jsonLd: number;
  noindex: boolean;
  imagesWithoutAlt: number;
  issues: string[];
  warnings: string[];
};

const TITLE_MAX = 70; // Google shows roughly 60-70 characters
const TITLE_MIN = 20;
const DESC_MIN = 70;

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function attr(html: string, re: RegExp) {
  const m = html.match(re);
  return m ? decode(m[1]) : null;
}

/** Checks one rendered page for the on-page SEO basics. Pure function. */
export function analyzeHtml(path: string, status: number, html: string, expectedCanonical: string): SeoCheck {
  const title = attr(html, /<title>([^<]*)<\/title>/);
  const description = attr(html, /<meta name="description" content="([^"]*)"/);
  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  const hreflangs = (html.match(/<link rel="alternate" hrefLang="/gi) ?? []).length;
  const ogImage = /<meta property="og:image" content="/.test(html);
  const h1Count = (html.match(/<h1[\s>]/g) ?? []).length;
  const jsonLd = (html.match(/type="application\/ld\+json"/g) ?? []).length;
  const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
  const imagesWithoutAlt = [...html.matchAll(/<img\s[^>]*>/g)].filter((m) => !/\salt="/.test(m[0])).length;

  const issues: string[] = [];
  const warnings: string[] = [];
  if (status !== 200) issues.push(`Returns HTTP ${status}`);
  if (!title) issues.push("Missing title");
  else if (title.length > TITLE_MAX) warnings.push(`Title is ${title.length} characters (aim for ${TITLE_MAX} or fewer)`);
  else if (title.length < TITLE_MIN) warnings.push(`Title is only ${title.length} characters`);
  if (!description) issues.push("Missing meta description");
  else if (description.length > DESCRIPTION_MAX) warnings.push(`Description is ${description.length} characters (aim for ${DESCRIPTION_MAX} or fewer)`);
  else if (description.length < DESC_MIN) warnings.push(`Description is only ${description.length} characters`);
  if (!canonical) issues.push("Missing canonical link");
  else if (canonical !== expectedCanonical) issues.push(`Canonical points to ${canonical}`);
  if (hreflangs < 2) issues.push("Missing English/Arabic hreflang links");
  if (!ogImage) warnings.push("No social share image");
  if (h1Count === 0) issues.push("No H1 heading");
  if (h1Count > 1) warnings.push(`${h1Count} H1 headings (use one)`);
  if (noindex) issues.push("Page is set to noindex");
  if (imagesWithoutAlt) warnings.push(`${imagesWithoutAlt} image(s) without alt text`);

  return { path, status, title, description, canonical, hreflangs, ogImage, h1Count, jsonLd, noindex, imagesWithoutAlt, issues, warnings };
}

export function sitemapUrls(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1].trim()));
}
