import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { BreadcrumbJsonLd } from "@/components/seo/json-ld";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/sections/page-hero";
import { PricingCards } from "@/components/sections/pricing-cards";
import { Faq } from "@/components/sections/faq";
import { Cta } from "@/components/sections/cta";
import { Container } from "@/components/ui/container";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale } from "@/lib/i18n/config";
import { getPricing, getSettings } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/pricing">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).pricingPage;
  return pageMetadata({ locale, path: "/pricing", title: t.metaTitle, description: t.description });
}

export default async function PricingPage({ params }: PageProps<"/[locale]/pricing">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const [plans, settings] = await Promise.all([getPricing(), getSettings()]);
  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.pricing, url: `${siteConfig.url}/${locale}/pricing` },
        ]}
      />
      <PageHero eyebrow={dict.sections.pricingEyebrow} title={dict.pricingPage.title} text={dict.pricingPage.description} />
      <section className="py-16">
        <Container>
          <PricingCards plans={plans} locale={locale} t={dict.pricingPage} whatsappNumber={settings.whatsappNumber} />
          <p className="mt-8 text-center text-sm text-slate-500">{dict.pricingPage.note}</p>
        </Container>
      </section>
      <section className="py-16">
        <Container>
          <Faq items={dict.faq.slice(2, 5)} />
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
