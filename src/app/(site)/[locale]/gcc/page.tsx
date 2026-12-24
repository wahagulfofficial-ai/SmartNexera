import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/sections/page-hero";
import { GccGrid } from "@/components/sections/gcc-section";
import { Cta } from "@/components/sections/cta";
import { Container } from "@/components/ui/container";
import { BreadcrumbJsonLd, JsonLd } from "@/components/seo/json-ld";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale } from "@/lib/i18n/config";
import { getSettings } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { gccCountries } from "@/lib/data/gcc";

export async function generateMetadata({ params }: PageProps<"/[locale]/gcc">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).gccPage;
  return pageMetadata({ locale, path: "/gcc", title: t.title, description: t.description });
}

export default async function GccPage({ params }: PageProps<"/[locale]/gcc">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const settings = await getSettings();
  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.gcc, url: `${siteConfig.url}/${locale}/gcc` },
        ]}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ProfessionalService",
          name: settings.siteName,
          url: `${siteConfig.url}/${locale}/gcc`,
          areaServed: gccCountries.map((c) => ({ "@type": "Country", name: c.name.en })),
        }}
      />
      <PageHero eyebrow={dict.sections.gccEyebrow} title={dict.gccPage.title} text={dict.sections.gccText} />
      <section className="py-16">
        <Container>
          <GccGrid locale={locale} citiesLabel={dict.sections.gccCities} viewLabel={dict.sections.gccView} />
        </Container>
      </section>
      <Cta
        title={dict.sections.ctaTitle}
        text={dict.sections.ctaText}
        button={dict.sections.ctaButton}
        href={`/${locale}/contact`}
        whatsappHref={whatsappLink(settings.whatsappNumber, "general", locale)}
        whatsappLabel={dict.hero.whatsapp}
      />
    </>
  );
}
