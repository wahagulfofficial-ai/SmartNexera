import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { pageMetadata } from "@/lib/seo";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { AuthPage } from "@/components/workspace/auth-page";

export async function generateMetadata({ params }: PageProps<"/[locale]/forgot-password">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getWorkspaceDictionary(locale).auth;
  return { ...pageMetadata({ locale, path: "/forgot-password", title: t.forgotTitle, description: getWorkspaceDictionary(locale).product.metaDescription }), robots: { index: false, follow: true } };
}

export default async function Page({ params }: PageProps<"/[locale]/forgot-password">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getWorkspaceDictionary(locale).auth;
  return <AuthPage mode="forgot" locale={locale} t={t} title={t.forgotTitle} subtitle={t.forgotSubtitle} />;
}
