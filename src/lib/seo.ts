import type { Metadata } from "next";
import { locales, type Locale } from "./i18n/config";
import { siteConfig } from "./site";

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
  return {
    title: absoluteTitle ? { absolute: title, template: `%s | ${siteConfig.name}` } : title,
    description,
    alternates: { canonical: url, languages: { ...languages, "x-default": `${siteConfig.url}/en${path}` } },
    openGraph: {
      type: "website",
      siteName: siteConfig.name,
      title,
      description,
      url,
      locale: locale === "ar" ? "ar_QA" : "en_US",
    },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: true, follow: true },
  };
}
