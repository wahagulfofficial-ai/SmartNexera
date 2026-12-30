import Link from "next/link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { BreadcrumbJsonLd } from "@/components/seo/json-ld";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/sections/page-hero";
import { Cta } from "@/components/sections/cta";
import { Container } from "@/components/ui/container";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale } from "@/lib/i18n/config";
import { getSettings } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";
import { getIcon } from "@/lib/icons";

export async function generateMetadata({ params }: PageProps<"/[locale]/industries">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).industriesPage;
  return pageMetadata({ locale, path: "/industries", title: t.metaTitle, description: t.description });
}

export default async function IndustriesPage({ params }: PageProps<"/[locale]/industries">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const settings = await getSettings();
  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.industries, url: `${siteConfig.url}/${locale}/industries` },
        ]}
      />
      <PageHero eyebrow={dict.sections.industriesEyebrow} title={dict.industriesPage.title} text={dict.industriesPage.description} />
      <section className="py-16">
        <Container className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {dict.industries.map((ind) => {
            const Icon = getIcon(ind.icon);
            return (
              <div key={ind.key} id={ind.key} className="scroll-mt-28 flex flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition hover:border-cyan/40">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand/50 to-cyan/40">
                  <Icon className="h-6 w-6" />
                </span>
                <h2 className="text-lg font-semibold">{ind.title}</h2>
                <p className="mt-2 flex-1 text-sm text-slate-400">{ind.text}</p>
                {ind.key === "beauty" && (
                  <Link href={`/${locale}/salons`} className="mt-5 text-sm font-semibold text-cyan hover:underline">{dict.nav.salons}</Link>
                )}
                <a
                  href={whatsappLink(settings.whatsappNumber, "custom", locale, ind.title)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#25D366] hover:underline"
                >
                  <WhatsAppIcon className="h-4 w-4" /> {dict.sections.inquire}
                </a>
              </div>
            );
          })}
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
