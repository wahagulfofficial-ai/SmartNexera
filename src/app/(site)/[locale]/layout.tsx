import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Inter, Noto_Kufi_Arabic } from "next/font/google";
import "../../globals.css";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { WhatsAppFloat } from "@/components/layout/whatsapp-float";
import { ChatWidget } from "@/components/chat/chat-widget";
import { JsonLd } from "@/components/seo/json-ld";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { getDir, isLocale, locales, pick } from "@/lib/i18n/config";
import { getServices, getSettings } from "@/lib/content";
import { formatWhatsAppDisplay, whatsappLink } from "@/lib/whatsapp";
import { siteConfig } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";
import { gccCountries } from "@/lib/data/gcc";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const arabic = Noto_Kufi_Arabic({ subsets: ["arabic"], variable: "--font-noto-arabic", display: "swap" });

export const dynamicParams = false;
export const revalidate = 300;

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  themeColor: siteConfig.colors.navy,
  width: "device-width",
  initialScale: 1,
};

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  return {
    metadataBase: new URL(siteConfig.url),
    applicationName: siteConfig.name,
    ...pageMetadata({ locale, path: "", title: dict.meta.title, description: dict.meta.description, absoluteTitle: true }),
  };
}

export default async function SiteLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const [settings, services] = await Promise.all([getSettings(), getServices()]);
  const whatsappHref = whatsappLink(settings.whatsappNumber, "general", locale);
  const serviceLinks = services.map((s) => ({ slug: s.slug, title: pick(s.content, locale)!.title }));

  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: settings.siteName,
    url: siteConfig.url,
    logo: settings.logoUrl || `${siteConfig.url}/icon.svg`,
    slogan: siteConfig.tagline,
    address: { "@type": "PostalAddress", addressLocality: "Doha", addressCountry: "QA" },
    areaServed: gccCountries.map((c) => ({ "@type": "Country", name: c.name.en })),
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: `+${settings.whatsappNumber}`,
        contactType: "customer service",
        availableLanguage: ["English", "Arabic"],
        areaServed: gccCountries.map((c) => c.code),
      },
    ],
    ...(settings.contactEmail ? { email: settings.contactEmail } : {}),
  };

  return (
    <html lang={locale} dir={getDir(locale)} className={`${inter.variable} ${arabic.variable}`}>
      <body className="min-h-screen font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-navy">
          Skip to content
        </a>
        <JsonLd data={orgJsonLd} />
        <Header
          locale={locale}
          nav={dict.nav}
          services={serviceLinks}
          whatsappHref={whatsappHref}
          logoUrl={settings.logoUrl}
          siteName={settings.siteName}
        />
        <main id="main">{children}</main>
        <Footer
          locale={locale}
          dict={dict}
          services={serviceLinks}
          whatsappHref={whatsappHref}
          whatsappDisplay={formatWhatsAppDisplay(settings.whatsappNumber)}
          email={settings.contactEmail}
          address={pick(settings.address, locale)}
          logoUrl={settings.logoUrl}
          siteName={settings.siteName}
          socials={settings.socials}
        />
        <WhatsAppFloat href={whatsappHref} label={dict.hero.whatsapp} />
        <ChatWidget locale={locale} t={dict.chat} whatsappHref={whatsappHref} />
      </body>
    </html>
  );
}
