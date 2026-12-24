import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { BreadcrumbJsonLd } from "@/components/seo/json-ld";
import { notFound } from "next/navigation";
import { Check, Eye, Target } from "lucide-react";
import { PageHero } from "@/components/sections/page-hero";
import { Cta } from "@/components/sections/cta";
import { Container } from "@/components/ui/container";
import { HeroIllustration } from "@/components/sections/hero-illustration";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale } from "@/lib/i18n/config";
import { getSettings } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";
import { ProcessSteps } from "@/components/sections/process-section";
import { GccGrid } from "@/components/sections/gcc-section";

export async function generateMetadata({ params }: PageProps<"/[locale]/about">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).aboutPage;
  return pageMetadata({ locale, path: "/about", title: t.metaTitle, description: t.description });
}

export default async function AboutPage({ params }: PageProps<"/[locale]/about">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.aboutPage;
  const settings = await getSettings();
  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.about, url: `${siteConfig.url}/${locale}/about` },
        ]}
      />
      <PageHero eyebrow={dict.nav.about} title={t.title} text={t.description} />
      <section className="py-16">
        <Container className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold">{t.storyTitle}</h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-300">{t.story}</p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="glass rounded-3xl p-6">
                <Target className="mb-3 h-7 w-7 text-cyan" />
                <h3 className="font-semibold">{t.missionTitle}</h3>
                <p className="mt-2 text-sm text-slate-400">{t.mission}</p>
              </div>
              <div className="glass rounded-3xl p-6">
                <Eye className="mb-3 h-7 w-7 text-cyan" />
                <h3 className="font-semibold">{t.visionTitle}</h3>
                <p className="mt-2 text-sm text-slate-400">{t.vision}</p>
              </div>
            </div>
          </div>
          <HeroIllustration />
        </Container>
      </section>
      <section className="py-16">
        <Container>
          <h2 className="mb-8 text-center text-3xl font-bold">{t.valuesTitle}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {t.values.map((v) => (
              <div key={v} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <Check className="h-5 w-5 shrink-0 text-cyan" /> <span className="font-medium">{v}</span>
              </div>
            ))}
          </div>
        </Container>
      </section>
      <section className="py-16">
        <Container>
          <h2 className="mb-8 text-center text-3xl font-bold">{dict.sections.whyTitle}</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {dict.why.map((w) => (
              <div key={w.title} className="rounded-3xl border border-white/10 p-6">
                <h3 className="font-semibold">{w.title}</h3>
                <p className="mt-2 text-sm text-slate-400">{w.text}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>
      <section className="py-16">
        <Container>
          <h2 className="mb-8 text-center text-3xl font-bold">{dict.sections.processTitle}</h2>
          <ProcessSteps steps={dict.sections.process} />
        </Container>
      </section>
      <section className="py-16">
        <Container>
          <h2 className="mb-3 text-center text-3xl font-bold">{dict.sections.gccTitle}</h2>
          <p className="mx-auto mb-8 max-w-2xl text-center text-slate-400">{dict.sections.gccText}</p>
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
