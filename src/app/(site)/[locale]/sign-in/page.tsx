import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { pageMetadata } from "@/lib/seo";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { AuthPage } from "@/components/workspace/auth-page";

export async function generateMetadata({ params }: PageProps<"/[locale]/sign-in">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getWorkspaceDictionary(locale).auth;
  return { ...pageMetadata({ locale, path: "/sign-in", title: t.signInTitle, description: getWorkspaceDictionary(locale).product.metaDescription }), robots: { index: false, follow: true } };
}

export default async function Page({ params }: PageProps<"/[locale]/sign-in">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getWorkspaceDictionary(locale).auth;
  return <AuthPage mode="sign-in" locale={locale} t={t} title={t.signInTitle} />;
}
