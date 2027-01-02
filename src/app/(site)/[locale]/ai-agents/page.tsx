import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/sections/page-hero";
import { AgentCatalogue } from "@/components/sections/agent-catalogue";
import { Cta } from "@/components/sections/cta";
import { Container } from "@/components/ui/container";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, pick } from "@/lib/i18n/config";
import { getAgents, getSettings } from "@/lib/content";
import { liveDemos } from "@/lib/data/live-demos";
import { whatsappLink } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";
import { BreadcrumbJsonLd, JsonLd } from "@/components/seo/json-ld";

export async function generateMetadata({ params }: PageProps<"/[locale]/ai-agents">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).agentsPage;
  return pageMetadata({ locale, path: "/ai-agents", title: t.metaTitle, description: t.description });
}

export default async function AiAgentsPage({ params }: PageProps<"/[locale]/ai-agents">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const [agents, settings] = await Promise.all([getAgents(), getSettings()]);
  const demos = liveDemos.map((d) => ({
    slug: d.slug,
    ...d.content[locale],
    icon: d.icon,
    demoHref: d.url,
    inquireHref: whatsappLink(settings.whatsappNumber, "agent", locale, d.content[locale].name),
  }));
  const catalogue = agents.map((a) => {
    const c = pick(a.content, locale)!;
    return {
      slug: a.slug,
      name: c.name,
      description: c.description,
      features: c.features,
      icon: a.icon,
      imageUrl: a.imageUrl,
      inquireHref: whatsappLink(settings.whatsappNumber, "agent", locale, c.name),
    };
  });
  const items = [...demos, ...catalogue];

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.aiAgents, url: `${siteConfig.url}/${locale}/ai-agents` },
        ]}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: dict.agentsPage.title,
          itemListElement: items.map((a, i) => ({ "@type": "ListItem", position: i + 1, name: a.name, description: a.description })),
        }}
      />
      <PageHero eyebrow={dict.sections.agentsEyebrow} title={dict.agentsPage.title} text={dict.agentsPage.description} />
      <section className="py-16">
        <Container>
          <AgentCatalogue agents={items} placeholder={dict.agentsPage.searchPlaceholder} noResults={dict.agentsPage.noResults} inquireLabel={dict.agentsPage.inquire} demoLabel={dict.agentsPage.tryLive} />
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
