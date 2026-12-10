import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, MapPin, Phone } from "lucide-react";
import { PageHero } from "@/components/sections/page-hero";
import { GccGrid } from "@/components/sections/gcc-section";
import { ServiceCard } from "@/components/sections/service-card";
import { LeadForm } from "@/components/forms/lead-form";
import { Container } from "@/components/ui/container";
import { ButtonLink } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { BreadcrumbJsonLd, JsonLd } from "@/components/seo/json-ld";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, locales, pick } from "@/lib/i18n/config";
import { getServices, getSettings } from "@/lib/content";
import { formatWhatsAppDisplay, whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { gccCountries } from "@/lib/data/gcc";

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.flatMap((locale) => gccCountries.map((c) => ({ locale, country: c.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/gcc/[country]">): Promise<Metadata> {
  const { locale, country } = await params;
  const c = gccCountries.find((x) => x.slug === country);
  if (!isLocale(locale) || !c) return {};
  const t = getDictionary(locale).gccPage;
  const name = pick(c.name, locale)!;
  return pageMetadata({
    locale,
    path: `/gcc/${c.slug}`,
    title: `${t.countryTitle} ${name}`,
    description: `${t.countryDescription} ${name}: ${pick(c.cities, locale)!.join(", ")}.`,
  });
}

export default async function CountryPage({ params }: PageProps<"/[locale]/gcc/[country]">) {
  const { locale, country } = await params;
  const c = gccCountries.find((x) => x.slug === country);
  if (!isLocale(locale) || !c) notFound();
  const dict = getDictionary(locale);
  const t = dict.gccPage;
  const [settings, services] = await Promise.all([getSettings(), getServices()]);
  const name = pick(c.name, locale)!;
  const wa = whatsappLink(settings.whatsappNumber, "general", locale, name);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ProfessionalService",
          name: `${settings.siteName} – ${c.name.en}`,
          url: `${siteConfig.url}/${locale}/gcc/${c.slug}`,
          areaServed: { "@type": "Country", name: c.name.en },
          availableLanguage: ["English", "Arabic"],
          address: { "@type": "PostalAddress", addressLocality: "Doha", addressCountry: "QA" },
          telephone: `+${settings.whatsappNumber}`,
        }}
      />
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.gcc, url: `${siteConfig.url}/${locale}/gcc` },
          { name, url: `${siteConfig.url}/${locale}/gcc/${c.slug}` },
        ]}
      />
      <PageHero eyebrow={`${c.flag} ${name}`} title={`${t.countryTitle} ${name}`} text={pick(c.intro, locale)}>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="#inquiry" size="lg">{dict.servicesPage.requestQuote}</ButtonLink>
          <ButtonLink href={wa} variant="whatsapp" size="lg">
            <WhatsAppIcon /> {dict.hero.whatsapp}
          </ButtonLink>
        </div>
      </PageHero>

      <section className="py-16">
        <Container className="grid gap-6 md:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
            <h2 className="mb-4 text-xl font-semibold">{t.focusTitle}</h2>
            <ul className="space-y-3">
              {pick(c.focus, locale)!.map((f) => (
                <li key={f} className="flex items-start gap-2 text-slate-300">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-cyan" /> {f}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
            <h2 className="mb-4 text-xl font-semibold">{dict.sections.gccCities}</h2>
            <ul className="flex flex-wrap gap-2">
              {pick(c.cities, locale)!.map((city) => (
                <li key={city} className="rounded-full border border-cyan/30 bg-cyan/5 px-3 py-1.5 text-sm text-cyan">{city}</li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <section className="py-6">
        <Container>
          <div className="flex flex-col gap-5 rounded-3xl border border-cyan/30 bg-cyan/5 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <MapPin className="mt-1 h-6 w-6 shrink-0 text-cyan" />
              <div>
                <h2 className="text-lg font-semibold">{t.officeTitle}: {pick(settings.address, locale)}</h2>
                <p className="mt-1 text-sm text-slate-300">{c.slug === "qatar" ? t.officeHome : t.officeRemote}</p>
              </div>
            </div>
            <a href={wa} className="flex shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-navy/60 px-4 py-3 transition hover:border-cyan/40">
              <Phone className="h-5 w-5 text-cyan" />
              <span>
                <span className="block text-xs text-slate-400">{t.contactNumber}</span>
                <span className="block font-semibold text-white" dir="ltr">{formatWhatsAppDisplay(settings.whatsappNumber)}</span>
              </span>
            </a>
          </div>
        </Container>
      </section>

      <section className="py-10">
        <Container>
          <h2 className="mb-8 text-2xl font-bold">{t.servicesTitle}</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((s) => {
              const sc = pick(s.content, locale)!;
              return <ServiceCard key={s.slug} href={`/${locale}/services/${s.slug}`} icon={s.icon} title={sc.title} text={sc.short} cta={dict.sections.learnMore} />;
            })}
          </div>
        </Container>
      </section>

      <section id="inquiry" className="scroll-mt-24 py-10">
        <Container className="max-w-4xl">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-10">
            <h2 className="mb-6 text-2xl font-bold">{t.contactCta} {name}</h2>
            <LeadForm
              locale={locale}
              whatsappNumber={settings.whatsappNumber}
              t={dict.form}
              privacyHref={`/${locale}/privacy-policy`}
              industries={dict.industries}
              services={services.map((s) => ({ slug: s.slug, title: pick(s.content, locale)!.title }))}
              defaultCountry={c.slug}
              source={`gcc_page:${c.slug}`}
            />
          </div>
        </Container>
      </section>

      <section className="py-16">
        <Container>
          <h2 className="mb-8 text-2xl font-bold">{t.otherCountries}</h2>
          <GccGrid locale={locale} citiesLabel={dict.sections.gccCities} viewLabel={dict.sections.gccView} exclude={c.slug} />
        </Container>
      </section>
    </>
  );
}
