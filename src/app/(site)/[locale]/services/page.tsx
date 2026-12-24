import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { BreadcrumbJsonLd } from "@/components/seo/json-ld";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/sections/page-hero";
import { ServiceCard } from "@/components/sections/service-card";
import { Cta } from "@/components/sections/cta";
import { Container } from "@/components/ui/container";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, pick } from "@/lib/i18n/config";
import { getServices, getSettings } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/services">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).servicesPage;
  return pageMetadata({ locale, path: "/services", title: t.metaTitle, description: t.description });
}

export default async function ServicesPage({ params }: PageProps<"/[locale]/services">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const [services, settings] = await Promise.all([getServices(), getSettings()]);
  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.services, url: `${siteConfig.url}/${locale}/services` },
        ]}
      />
      <PageHero eyebrow={dict.nav.services} title={dict.servicesPage.title} text={dict.servicesPage.description} />
      <section className="py-16">
        <Container>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((s) => {
              const c = pick(s.content, locale)!;
              return <ServiceCard key={s.slug} href={`/${locale}/services/${s.slug}`} icon={s.icon} title={c.title} text={c.short} cta={dict.sections.learnMore} />;
            })}
          </div>
        </Container>
      </section>
      <Cta
        title={dict.sections.ctaTitle}
        text={dict.sections.ctaText}
        button={dict.sections.ctaButton}
        href={`/${locale}/contact`}
        whatsappHref={whatsappLink(settings.whatsappNumber, "custom", locale)}
        whatsappLabel={dict.hero.whatsapp}
      />
    </>
  );
}
