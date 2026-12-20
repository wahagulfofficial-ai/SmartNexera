import type { Metadata } from "next";
import { locales, type Locale } from "./i18n/config";
import { siteConfig } from "./site";

/** Search engines show about 155-160 characters of a description. */
export const DESCRIPTION_MIN = 110;
export const DESCRIPTION_MAX = 160;

const descriptionSuffix: Record<Locale, string> = {
  en: "SmartNexera, based in Qatar, serving the GCC in English and Arabic.",
  ar: "SmartNexera من قطر، نخدم دول الخليج بالعربية والإنجليزية.",
};

/** Pads short descriptions with a brand line and trims long ones at a word. */
export function metaDescription(text: string, locale: Locale): string {
  let d = text.trim().replace(/\s+/g, " ");
  if (d.length < DESCRIPTION_MIN) {
    const withSuffix = `${d.replace(/[.。]?$/, ".")} ${descriptionSuffix[locale]}`;
    if (withSuffix.length <= DESCRIPTION_MAX) d = withSuffix;
  }
  if (d.length > DESCRIPTION_MAX) {
    const cut = d.slice(0, DESCRIPTION_MAX - 1);
    d = `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 100)).replace(/[,،;:\s]+$/, "")}…`;
  }
  return d;
}

export function ogImageUrl(locale: Locale, title?: string): string {
  const q = title && locale === "en" ? `?title=${encodeURIComponent(title)}` : "";
  return `${siteConfig.url}/${locale}/og${q}`;
}

export function pageMetadata({
  locale,
  path,
  title,
  description,
  absoluteTitle = false,
}: {
  locale: Locale;
  /** Path after the locale, e.g. "/pricing" or "" for home */
  path: string;
  title: string;
  description: string;
  absoluteTitle?: boolean;
}): Metadata {
  const url = `${siteConfig.url}/${locale}${path}`;
  const languages = Object.fromEntries(locales.map((l) => [l, `${siteConfig.url}/${l}${path}`]));
  const desc = metaDescription(description, locale);
  const image = {
    url: ogImageUrl(locale, path ? title : undefined),
    width: 1200,
    height: 630,
    alt: title.includes(siteConfig.name) ? title : `${siteConfig.name}: ${title}`,
  };
  return {
    title: absoluteTitle ? { absolute: title, template: `%s | ${siteConfig.name}` } : title,
    description: desc,
    alternates: { canonical: url, languages: { ...languages, "x-default": `${siteConfig.url}/en${path}` } },
    openGraph: {
      type: "website",
      siteName: siteConfig.name,
      title,
      description: desc,
      url,
      locale: locale === "ar" ? "ar_QA" : "en_US",
      alternateLocale: locale === "ar" ? ["en_US"] : ["ar_QA"],
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description: desc, images: [image] },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  };
}
