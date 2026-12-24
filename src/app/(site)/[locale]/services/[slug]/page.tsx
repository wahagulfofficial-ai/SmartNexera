import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Sparkles } from "lucide-react";
import { PageHero } from "@/components/sections/page-hero";
import { ServiceCard } from "@/components/sections/service-card";
import { LeadForm } from "@/components/forms/lead-form";
import { Container } from "@/components/ui/container";
import { ButtonLink } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { BreadcrumbJsonLd, JsonLd } from "@/components/seo/json-ld";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, locales, pick } from "@/lib/i18n/config";
import { getService, getServices, getSettings } from "@/lib/content";
import { serviceSlugs } from "@/lib/data/services";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";
import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { organizationId, siteConfig } from "@/lib/site";
import { gccCountries } from "@/lib/data/gcc";
import { serviceFaqs } from "@/lib/data/service-faqs";
import { Faq } from "@/components/sections/faq";

export const dynamicParams = true;

export async function generateStaticParams() {
  const services = await getServices();
  const slugs = Array.from(new Set([...serviceSlugs, ...services.map((s) => s.slug)]));
  return locales.flatMap((locale) => slugs.map((slug) => ({ locale, slug })));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/services/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const service = await getService(slug);
  if (!service) return {};
  const c = pick(service.content, locale)!;
  const suffix = getDictionary(locale).servicesPage.serviceTitleSuffix;
  // Adds the location keywords people search with, unless the name already has them.
  const title = /qatar|gcc|قطر|الخليج/i.test(c.title) ? c.title : `${c.title} ${suffix}`;
  return pageMetadata({ locale, path: `/services/${slug}`, title, description: c.short });
}

export default async function ServicePage({ params }: PageProps<"/[locale]/services/[slug]">) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const [service, services, settings] = await Promise.all([getService(slug), getServices(), getSettings()]);
  if (!service) notFound();
  const dict = getDictionary(locale);
  const t = dict.servicesPage;
  const c = pick(service.content, locale)!;
  const wa = whatsappLink(settings.whatsappNumber, service.whatsappTopic, locale);
  const faqs = pick(serviceFaqs[slug], locale) ?? [];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: c.title,
          serviceType: c.title,
          description: c.description,
          inLanguage: locale,
          provider: { "@type": "Organization", "@id": organizationId, name: settings.siteName, url: siteConfig.url },
          areaServed: gccCountries.map((c) => ({ "@type": "Country", name: c.name.en })),
          url: `${siteConfig.url}/${locale}/services/${slug}`,
        }}
      />
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.services, url: `${siteConfig.url}/${locale}/services` },
          { name: c.title, url: `${siteConfig.url}/${locale}/services/${slug}` },
        ]}
      />
      <PageHero eyebrow={dict.nav.services} title={c.title} text={c.short}>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="#inquiry" size="lg">{t.requestQuote}</ButtonLink>
          <ButtonLink href={wa} variant="whatsapp" size="lg">
            <WhatsAppIcon /> {dict.hero.whatsapp}
          </ButtonLink>
        </div>
      </PageHero>

      <section className="py-16">
        <Container className="grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="mb-8 flex items-center gap-4">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-cyan">
                <DynamicIcon name={service.icon} className="h-7 w-7" />
              </span>
              <p className="text-lg leading-relaxed text-slate-300">{c.description}</p>
            </div>
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold">
                  <Sparkles className="h-5 w-5 text-cyan" /> {t.benefits}
                </h2>
                <ul className="space-y-3">
                  {c.benefits.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-slate-300">
                      <Check className="mt-0.5 h-5 w-5 shrink-0 text-cyan" /> {b}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold">
                  <DynamicIcon name={service.icon} className="h-5 w-5 text-cyan" /> {t.features}
                </h2>
                <ul className="space-y-3">
                  {c.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-slate-300">
                      <Check className="mt-0.5 h-5 w-5 shrink-0 text-cyan" /> {f}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <aside className="h-fit rounded-3xl border border-cyan/20 bg-gradient-to-b from-brand/20 to-transparent p-6 lg:sticky lg:top-28">
            <h2 className="text-xl font-semibold">{t.ctaTitle}</h2>
            <p className="mt-2 text-sm text-slate-300">{t.ctaText}</p>
            <div className="mt-6 flex flex-col gap-3">
              <ButtonLink href="#inquiry">{t.requestQuote}</ButtonLink>
              <ButtonLink href={wa} variant="whatsapp">
                <WhatsAppIcon className="h-4 w-4" /> {dict.hero.whatsapp}
              </ButtonLink>
              <Link href={`/${locale}/pricing`} className="text-center text-sm text-cyan hover:underline">{dict.nav.pricing}</Link>
            </div>
          </aside>
        </Container>
      </section>

      {faqs.length > 0 && (
        <section className="py-10">
          <Container>
            <h2 className="mb-8 text-center text-2xl font-bold">{dict.sections.faqTitle}</h2>
            <Faq items={faqs} />
          </Container>
        </section>
      )}

      <section id="inquiry" className="scroll-mt-24 py-10">
        <Container className="max-w-4xl">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-10">
            <h2 className="mb-6 text-2xl font-bold">{t.requestQuote}</h2>
            <LeadForm
              locale={locale}
              whatsappNumber={settings.whatsappNumber}
              t={dict.form}
              privacyHref={`/${locale}/privacy-policy`}
              industries={dict.industries}
              services={services.map((s) => ({ slug: s.slug, title: pick(s.content, locale)!.title }))}
              defaultService={service.slug}
              source={`service_page:${service.slug}`}
            />
          </div>
        </Container>
      </section>

      <section className="py-16">
        <Container>
          <h2 className="mb-8 text-2xl font-bold">{t.otherServices}</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {services
              .filter((s) => s.slug !== service.slug)
              .slice(0, 4)
              .map((s) => {
                const sc = pick(s.content, locale)!;
                return <ServiceCard key={s.slug} href={`/${locale}/services/${s.slug}`} icon={s.icon} title={sc.title} text={sc.short} cta={dict.sections.learnMore} />;
              })}
          </div>
        </Container>
      </section>
    </>
  );
}
