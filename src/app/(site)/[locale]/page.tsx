import Link from "next/link";
import { ArrowRight, Check, HeartHandshake, Languages, Mic, Rocket, ShieldCheck, Star, Target, Zap } from "lucide-react";
import { notFound } from "next/navigation";
import { Hero } from "@/components/sections/hero";
import { ServiceCard } from "@/components/sections/service-card";
import { AgentCard } from "@/components/sections/agent-card";
import { PricingCards } from "@/components/sections/pricing-cards";
import { Faq } from "@/components/sections/faq";
import { Cta } from "@/components/sections/cta";
import { LeadForm } from "@/components/forms/lead-form";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { ButtonLink } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, pick } from "@/lib/i18n/config";
import { getAgents, getPricing, getServices, getSettings, getTestimonials } from "@/lib/content";
import { whatsappLink } from "@/lib/whatsapp";
import { getIcon } from "@/lib/icons";
import { GccGrid } from "@/components/sections/gcc-section";
import { ProcessSteps } from "@/components/sections/process-section";
import { IntegrationsStrip } from "@/components/sections/integrations-strip";
import { UseCases } from "@/components/sections/use-cases";

const whyIcons = [Target, Languages, ShieldCheck, Zap, HeartHandshake, Rocket];

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const [settings, services, agents, pricing, testimonials] = await Promise.all([
    getSettings(),
    getServices(),
    getAgents(),
    getPricing(),
    getTestimonials(),
  ]);
  const wa = settings.whatsappNumber;
  const s = dict.sections;
  const serviceOptions = services.map((sv) => ({ slug: sv.slug, title: pick(sv.content, locale)!.title }));

  return (
    <>
      <Hero
        locale={locale}
        t={dict.hero}
        title={pick(settings.heroTitle, locale) || dict.hero.title}
        description={pick(settings.heroDescription, locale) || dict.hero.description}
        whatsappHref={whatsappLink(wa, "general", locale)}
      />

      {/* Services */}
      <section id="services" className="py-20">
        <Container>
          <SectionHeading eyebrow={s.servicesEyebrow} title={s.servicesTitle} text={s.servicesText} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {services.map((sv) => {
              const c = pick(sv.content, locale)!;
              return <ServiceCard key={sv.slug} href={`/${locale}/services/${sv.slug}`} icon={sv.icon} title={c.title} text={c.short} cta={s.learnMore} />;
            })}
          </div>
        </Container>
      </section>

      {/* Voice translator */}
      <section className="py-10">
        <Container>
          <div className="glass flex flex-col items-start gap-6 rounded-3xl p-6 sm:flex-row sm:items-center sm:p-8">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand/40 to-cyan/30">
              <Mic className="h-7 w-7 text-cyan" />
            </span>
            <div className="flex-1">
              <h2 className="text-2xl font-bold">{s.translatorTitle}</h2>
              <p className="mt-2 text-slate-300">{s.translatorText}</p>
            </div>
            <ButtonLink href={`/${locale}/talk`} size="lg">
              {s.translatorButton} <ArrowRight className="h-5 w-5 rtl:-scale-x-100" />
            </ButtonLink>
          </div>
        </Container>
      </section>

      {/* AI Digital Employees */}
      <section className="py-20">
        <Container className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading align="start" eyebrow={s.employeesEyebrow} title={s.employeesTitle} text={s.employeesText} />
            <ul className="-mt-4 space-y-3">
              {s.employeesPoints.map((p) => (
                <li key={p} className="flex items-start gap-3 text-slate-300">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan/15">
                    <Check className="h-4 w-4 text-cyan" />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href={`/${locale}/services/ai-digital-employees`}>
                {s.learnMore} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
              </ButtonLink>
              <ButtonLink href={whatsappLink(wa, "digital-employee", locale)} variant="whatsapp">
                <WhatsAppIcon className="h-4 w-4" /> {dict.hero.whatsapp}
              </ButtonLink>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {agents.slice(0, 4).map((a) => {
              const Icon = getIcon(a.icon);
              const c = pick(a.content, locale)!;
              return (
                <div key={a.slug} className="glass rounded-3xl p-5 transition hover:border-cyan/40">
                  <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand/40 to-cyan/30">
                    <Icon className="h-5 w-5 text-cyan" />
                  </span>
                  <p className="font-semibold">{c.name}</p>
                  <p className="mt-1 text-xs text-slate-400">{c.features[0]}</p>
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> 24/7
                  </p>
                </div>
              );
            })}
          </div>
        </Container>
      </section>

      {/* AI Agents */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.agentsEyebrow} title={s.agentsTitle} text={s.agentsText} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {agents.slice(0, 8).map((a) => {
              const c = pick(a.content, locale)!;
              return (
                <AgentCard
                  key={a.slug}
                  name={c.name}
                  description={c.description}
                  features={c.features}
                  icon={a.icon}
                  imageUrl={a.imageUrl}
                  inquireHref={whatsappLink(wa, "agent", locale, c.name)}
                  inquireLabel={s.inquire}
                />
              );
            })}
          </div>
          <div className="mt-10 text-center">
            <ButtonLink href={`/${locale}/ai-agents`} variant="secondary" size="lg">
              {s.viewAllAgents} <ArrowRight className="h-5 w-5 rtl:-scale-x-100" />
            </ButtonLink>
          </div>
        </Container>
      </section>

      {/* Use cases */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.useCasesEyebrow} title={s.useCasesTitle} />
          <UseCases items={s.useCases} note={s.useCasesNote} />
        </Container>
      </section>

      {/* Industries */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.industriesEyebrow} title={s.industriesTitle} text={s.industriesText} />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {dict.industries.slice(0, 8).map((ind) => {
              const Icon = getIcon(ind.icon);
              return (
                <Link key={ind.key} href={`/${locale}/industries#${ind.key}`} className="glass group rounded-2xl p-5 transition hover:border-cyan/40">
                  <Icon className="mb-3 h-7 w-7 text-cyan" />
                  <p className="font-semibold">{ind.title}</p>
                  <p className="mt-1 hidden text-sm text-slate-400 sm:block">{ind.text}</p>
                </Link>
              );
            })}
          </div>
        </Container>
      </section>

      {/* GCC coverage */}
      <section id="gcc" className="py-20">
        <Container>
          <SectionHeading eyebrow={s.gccEyebrow} title={s.gccTitle} text={s.gccText} />
          <GccGrid locale={locale} citiesLabel={s.gccCities} viewLabel={s.gccView} />
        </Container>
      </section>

      {/* Why SmartNexera */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.whyEyebrow} title={s.whyTitle} />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {dict.why.map((w, i) => {
              const Icon = whyIcons[i % whyIcons.length];
              return (
                <div key={w.title} className="rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-transparent p-6">
                  <Icon className="mb-4 h-8 w-8 text-cyan" />
                  <h3 className="text-lg font-semibold">{w.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{w.text}</p>
                </div>
              );
            })}
          </div>
        </Container>
      </section>

      {/* Process */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.processEyebrow} title={s.processTitle} />
          <ProcessSteps steps={s.process} />
        </Container>
      </section>

      {/* Integrations */}
      <section className="py-16">
        <Container>
          <SectionHeading eyebrow={s.integrationsEyebrow} title={s.integrationsTitle} text={s.integrationsText} />
          <IntegrationsStrip />
        </Container>
      </section>

      {/* Pricing */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.pricingEyebrow} title={s.pricingTitle} text={s.pricingText} />
          <PricingCards plans={pricing} locale={locale} t={dict.pricingPage} whatsappNumber={wa} />
        </Container>
      </section>

      {/* Testimonials: only genuine, published reviews from the database */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.testimonialsEyebrow} title={s.testimonialsTitle} />
          {testimonials.length === 0 ? (
            <p className="mx-auto max-w-xl rounded-2xl border border-dashed border-white/15 p-8 text-center text-slate-400">{s.testimonialsEmpty}</p>
          ) : (
            <div className="grid gap-5 md:grid-cols-3">
              {testimonials.map((tm) => (
                <figure key={tm.id} className="glass rounded-3xl p-6">
                  {tm.rating && (
                    <div className="mb-3 flex gap-0.5" aria-label={`${tm.rating}/5`}>
                      {Array.from({ length: tm.rating }).map((_, i) => (
                        <Star key={i} className="h-4 w-4 fill-cyan text-cyan" />
                      ))}
                    </div>
                  )}
                  <blockquote className="text-slate-200">“{pick(tm.content, locale)}”</blockquote>
                  <figcaption className="mt-4 text-sm">
                    <span className="font-semibold text-white">{tm.authorName}</span>
                    {(tm.authorRole || tm.company) && <span className="text-slate-400"> · {[tm.authorRole, tm.company].filter(Boolean).join(", ")}</span>}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </Container>
      </section>

      {/* FAQ */}
      <section className="py-20">
        <Container>
          <SectionHeading eyebrow={s.faqEyebrow} title={s.faqTitle} />
          <Faq items={dict.faq} />
        </Container>
      </section>

      <Cta
        title={s.ctaTitle}
        text={s.ctaText}
        button={s.ctaButton}
        href={`/${locale}/contact`}
        whatsappHref={whatsappLink(wa, "general", locale)}
        whatsappLabel={dict.hero.whatsapp}
      />

      <section id="contact" className="pb-10">
        <Container className="max-w-4xl">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-10">
            <h2 className="mb-6 text-2xl font-bold">{dict.contactPage.formTitle}</h2>
            <LeadForm
              locale={locale}
              whatsappNumber={settings.whatsappNumber}
              t={dict.form}
              privacyHref={`/${locale}/privacy-policy`}
              industries={dict.industries}
              services={serviceOptions}
              source="homepage_form"
            />
          </div>
        </Container>
      </section>
    </>
  );
}
