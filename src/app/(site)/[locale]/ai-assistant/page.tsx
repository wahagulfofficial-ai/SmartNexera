import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Briefcase, Calculator, CheckCircle2, ClipboardList, HardHat, Headphones, LayoutDashboard, Lock, ShoppingCart, UserCog, Users, Wrench,
  Building, Cable, Cog, Cpu, Droplets, Fan, Gauge,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PageHero } from "@/components/sections/page-hero";
import { Container } from "@/components/ui/container";
import { buttonClass } from "@/components/ui/button";
import { BreadcrumbJsonLd, JsonLd } from "@/components/seo/json-ld";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { FM_ROLE_KEYS, GENERAL_ROLE_KEYS, ROLE_PACKS, INDUSTRIES, INDUSTRY_LABELS } from "@/lib/workspace/role-packs";
import { DEPARTMENTS, DEPARTMENT_PACKS, type Department } from "@/lib/fm/departments";
import { getPublicPlan } from "@/lib/workspace/plan";
import { formatMoney } from "@/lib/workspace/billing";

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/ai-assistant">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getWorkspaceDictionary(locale).product;
  return pageMetadata({ locale, path: "/ai-assistant", title: t.metaTitle, description: t.metaDescription });
}

const ROLE_ICONS: Record<Exclude<(typeof GENERAL_ROLE_KEYS)[number], "other">, LucideIcon> = {
  ceo: Briefcase,
  general_manager: LayoutDashboard,
  department_manager: Users,
  project_manager: ClipboardList,
  supervisor: HardHat,
  engineer: HardHat,
  technician: Wrench,
  hr_admin: UserCog,
  procurement: ShoppingCart,
  finance: Calculator,
  sales_service: Headphones,
};
const DEPARTMENT_ICONS: Record<Department, LucideIcon> = {
  electrical: Cable, mechanical: Cog, hvac: Fan, bms: Cpu, instrumentation: Gauge, plumbing: Droplets, civil: Building,
};

export default async function AiAssistantPage({ params }: PageProps<"/[locale]/ai-assistant">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getWorkspaceDictionary(locale).product;
  const plan = await getPublicPlan();
  const base = `/${locale}`;
  const price = plan.priceCents == null ? null : formatMoney(plan.priceCents, plan.currency, locale);
  const unit =
    locale === "ar"
      ? `${plan.billingUnit === "per_active_user" ? "لكل مستخدم نشط" : "لكل شركة"} / ${plan.billingInterval === "month" ? "شهرياً" : "سنوياً"}`
      : `${plan.billingUnit === "per_active_user" ? "per active user" : "per company"} / ${plan.billingInterval}`;

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: t.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "SmartNexera AI Personal Assistant",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: `${siteConfig.url}${base}/ai-assistant`,
    ...(plan.priceCents != null
      ? { offers: { "@type": "Offer", price: (plan.priceCents / 100).toFixed(2), priceCurrency: plan.currency } }
      : {}),
  };

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: getDictionary(locale).nav.home, url: `${siteConfig.url}/${locale}` },
          { name: getDictionary(locale).nav.assistant, url: `${siteConfig.url}/${locale}/ai-assistant` },
        ]}
      />
      <JsonLd data={faqJsonLd} />
      <JsonLd data={productJsonLd} />
      <PageHero eyebrow={t.eyebrow} title={t.title} text={t.subtitle}>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href={`${base}/sign-up`} className={buttonClass("primary", "lg")}>{t.startTrial}</Link>
          <Link href={`${base}/sign-in`} className={buttonClass("secondary", "lg")}>{t.signIn}</Link>
          <a href="#pricing" className={buttonClass("ghost", "lg")}>{t.viewPricing}</a>
          <Link href={`${base}/contact`} className={buttonClass("ghost", "lg")}>{t.bookDemo}</Link>
        </div>
        <p className="mt-4 text-sm text-slate-400">{t.noCard}</p>
      </PageHero>

      <section className="py-16 sm:py-20">
        <Container>
          <h2 className="text-center text-3xl font-bold">{t.rolesTitle}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-slate-400">{t.rolesSubtitle}</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {GENERAL_ROLE_KEYS.filter((k) => k !== "other").map((k) => {
              const Icon = ROLE_ICONS[k];
              const pack = ROLE_PACKS[k];
              return (
                <div key={k} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                  <div className="mb-3 flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/20 text-cyan"><Icon className="h-5 w-5" /></span>
                    <h3 className="font-semibold">{pack.label[locale] ?? pack.label.en}</h3>
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-300">
                    {(pack.starters[locale] ?? pack.starters.en).map((s) => (
                      <li key={s} className="flex gap-2"><span className="text-cyan">“</span>{s}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <p className="mt-8 text-center text-sm text-slate-400">
            {INDUSTRIES.filter((i) => i !== "other" && i !== "salon").map((i) => INDUSTRY_LABELS[i][locale] ?? INDUSTRY_LABELS[i].en).join(" · ")}
          </p>
        </Container>
      </section>

      <section id="facility" className="scroll-mt-24 border-t border-white/5 py-16 sm:py-20">
        <Container>
          <h2 className="text-center text-3xl font-bold">{t.fmTitle}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-slate-400">{t.fmSubtitle}</p>
          <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {DEPARTMENTS.map((d) => {
              const Icon = DEPARTMENT_ICONS[d];
              const pack = DEPARTMENT_PACKS[d];
              return (
                <li key={d} className="flex gap-3 border-t border-white/10 pt-4">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-cyan" />
                  <div>
                    <h3 className="font-semibold">{pack.label[locale] ?? pack.label.en}</h3>
                    <p className="mt-1 text-sm text-slate-300">{pack.summary[locale] ?? pack.summary.en}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mx-auto mt-10 max-w-4xl text-center text-sm text-slate-300">
            <strong className="text-white">{t.fmRolesTitle}:</strong> {FM_ROLE_KEYS.map((k) => ROLE_PACKS[k].label[locale] ?? ROLE_PACKS[k].label.en).join(" · ")}
          </p>
          <p className="mx-auto mt-3 max-w-3xl text-center text-sm text-slate-400">{t.fmAdvisory}</p>
        </Container>
      </section>

      <section className="border-y border-white/5 bg-white/[0.02] py-16 sm:py-20">
        <Container>
          <h2 className="text-center text-3xl font-bold">{t.featuresTitle}</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {t.features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-white/10 bg-navy/60 p-5">
                <h3 className="mb-2 flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-cyan" /> {f.title}</h3>
                <p className="text-sm text-slate-300">{f.body}</p>
              </div>
            ))}
          </div>
          <p className="mx-auto mt-8 max-w-3xl text-center text-sm text-slate-400"><strong className="text-slate-200">{t.comingTitle}:</strong> {t.coming}</p>
        </Container>
      </section>

      <section id="pricing" className="scroll-mt-24 py-16 sm:py-20">
        <Container>
          <h2 className="text-center text-3xl font-bold">{t.pricingTitle}</h2>
          <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-cyan/30 bg-gradient-to-b from-brand/15 to-transparent p-8">
            <p className="text-cyan">{t.pricingTrial}</p>
            {price ? (
              <p className="mt-3">
                <span className="text-5xl font-extrabold">{price}</span>
                <span className="ms-2 text-slate-300">{unit}</span>
              </p>
            ) : (
              <p className="mt-3 text-3xl font-bold">{t.pricingContact}</p>
            )}
            {price && <p className="mt-1 text-sm text-slate-400">{t.pricingAfter}</p>}
            <ul className="mt-6 space-y-2 text-sm">
              {t.pricingIncludes.map((i) => <li key={i} className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-cyan" /> {i}</li>)}
            </ul>
            <Link href={`${base}/sign-up`} className={`${buttonClass("primary", "lg")} mt-8 w-full`}>{t.startTrial}</Link>
            <p className="mt-4 text-xs text-slate-400">{t.pricingSeatNote}</p>
            {plan.taxNote && <p className="mt-2 text-xs text-slate-400">{locale === "en" ? plan.taxNote : null}</p>}
            <p className="mt-2 text-xs text-slate-400">{t.pricingNoAuto}</p>
          </div>
        </Container>
      </section>

      <section className="border-t border-white/5 bg-white/[0.02] py-16 sm:py-20">
        <Container className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="mb-6 flex items-center gap-2 text-2xl font-bold"><Lock className="h-5 w-5 text-cyan" /> {t.safetyTitle}</h2>
            <ul className="space-y-3 text-slate-300">
              {t.safety.map((s) => <li key={s} className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-cyan" /> {s}</li>)}
            </ul>
          </div>
          <div>
            <h2 className="mb-6 text-2xl font-bold">{t.faqTitle}</h2>
            <div className="space-y-3">
              {t.faq.map((f) => (
                <details key={f.q} className="rounded-xl border border-white/10 bg-navy/60 p-4">
                  <summary className="cursor-pointer font-medium">{f.q}</summary>
                  <p className="mt-2 text-sm text-slate-300">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </Container>
      </section>

      <section className="py-16 text-center">
        <Container>
          <Link href={`${base}/sign-up`} className={buttonClass("primary", "lg")}>{t.startTrial}</Link>
          <p className="mt-3 text-sm text-slate-400">{t.noCard}</p>
        </Container>
      </section>
    </>
  );
}
