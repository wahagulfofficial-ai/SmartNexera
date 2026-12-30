import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Cta } from "@/components/sections/cta";
import { Faq } from "@/components/sections/faq";
import { BreadcrumbJsonLd } from "@/components/seo/json-ld";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { getSettings } from "@/lib/content";
import { getDeskDictionary } from "@/lib/desk/i18n";
import { SALON_SIGN_UP, getSalonPageCopy, type SalonPageCopy } from "@/lib/desk/salon-page";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { formatMoney } from "@/lib/workspace/billing";
import { getPublicPlan } from "@/lib/workspace/plan";

export const revalidate = 300;

export async function generateMetadata({ params }: PageProps<"/[locale]/salons">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getSalonPageCopy(locale);
  return pageMetadata({ locale, path: "/salons", title: t.metaTitle, description: t.metaDescription });
}

export default async function SalonsPage({ params }: PageProps<"/[locale]/salons">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getSalonPageCopy(locale);
  const [settings, plan] = await Promise.all([getSettings(), getPublicPlan()]);
  const signUp = `/${locale}/${SALON_SIGN_UP}`;
  // The posts ask salons to send this word, so replies from the page look the same.
  const whatsapp = `https://wa.me/${settings.whatsappNumber.replace(/\D/g, "")}?text=SALON`;
  const amount = (plan.priceCents ?? 0) / 100;
  const price = plan.priceCents == null ? null
    : locale === "ar" && plan.currency === "USD" ? `${amount} ${amount >= 3 && amount <= 10 ? "دولارات أمريكية" : "دولار أمريكي"}`
    : formatMoney(plan.priceCents, plan.currency, locale);
  const perUser = plan.billingUnit === "per_active_user";
  const monthly = plan.billingInterval === "month";
  const unit = locale === "ar"
    ? `${perUser ? "لكل مستخدم نشط" : "لكل صالون"} ${monthly ? "شهرياً" : "سنوياً"}`
    : `per ${perUser ? "active user" : "salon"}, per ${monthly ? "month" : "year"}`;

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: getDictionary(locale).nav.home, url: `${siteConfig.url}/${locale}` },
          { name: getDictionary(locale).nav.salons, url: `${siteConfig.url}/${locale}/salons` },
        ]}
      />
      <section className="relative overflow-hidden border-b border-white/5">
        <div className="pointer-events-none absolute -top-32 end-0 h-96 w-[600px] rounded-full bg-brand/20 blur-[110px]" />
        <Container className="relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <p className="mb-3 text-sm font-semibold text-cyan">{t.eyebrow}</p>
            <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl">{t.title}</h1>
            <p className="mt-5 max-w-xl text-lg text-slate-300">{t.text}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href={signUp} size="lg">{t.start}</ButtonLink>
              <ButtonLink href={whatsapp} variant="whatsapp" size="lg"><WhatsAppIcon /> {t.whatsapp}</ButtonLink>
            </div>
            <p className="mt-4 text-sm text-slate-400">{t.noCard}</p>
            <Link href={`/${locale}/sign-in`} className="mt-1 inline-block py-2 text-sm text-cyan hover:underline">{t.signIn}</Link>
          </div>
          <DashboardExample t={t} locale={locale} />
        </Container>
      </section>

      <section className="py-16 sm:py-20">
        <Container>
          <h2 className="max-w-2xl text-3xl font-bold">{t.featuresTitle}</h2>
          <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {t.features.map((f) => (
              <li key={f.title} className="border-t border-white/15 pt-4">
                <h3 className="text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-slate-300">{f.body}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section className="border-y border-white/5 bg-white/[0.02] py-16 sm:py-20">
        <Container className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <h2 className="text-3xl font-bold">{t.stepsTitle}</h2>
            <ol className="mt-8 space-y-6">
              {t.steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan/40 font-semibold text-cyan">{i + 1}</span>
                  <div><h3 className="text-lg font-semibold">{s.title}</h3><p className="mt-1 text-slate-300">{s.body}</p></div>
                </li>
              ))}
            </ol>
          </div>
          <div className="self-start rounded-3xl border border-cyan/30 bg-navy/60 p-7">
            <h2 className="text-lg font-semibold">{t.priceTitle}</h2>
            <p className="mt-3 text-3xl font-extrabold">{t.priceTrial}</p>
            {price && <p className="mt-2 text-lg text-slate-200">{t.priceAfter(price, unit)}</p>}
            <p className="mt-4 text-sm text-slate-300">{t.priceNote}</p>
            <ButtonLink href={signUp} size="lg" className="mt-6 w-full">{t.start}</ButtonLink>
          </div>
        </Container>
      </section>

      <section className="py-16 sm:py-20">
        <Container>
          <h2 className="text-3xl font-bold">{t.moreTitle}</h2>
          <p className="mt-3 max-w-2xl text-slate-300">{t.moreText}</p>
          <dl className="mt-8 grid gap-x-12 gap-y-6 md:grid-cols-2">
            {t.more.map((m) => (
              <div key={m.title}><dt className="text-lg font-semibold">{m.title}</dt><dd className="mt-1 text-slate-300">{m.body}</dd></div>
            ))}
          </dl>
          <ButtonLink href={`/${locale}/contact`} variant="secondary" size="lg" className="mt-9">{t.moreButton}</ButtonLink>
        </Container>
      </section>

      <section className="border-t border-white/5 py-16 sm:py-20">
        <Container>
          <h2 className="mb-8 text-center text-3xl font-bold">{t.faqTitle}</h2>
          <Faq items={t.faq} />
        </Container>
      </section>

      <Cta title={t.endTitle} text={t.endText} button={t.start} href={signUp} whatsappHref={whatsapp} whatsappLabel={t.whatsapp} />
    </>
  );
}

/** A drawing of the Requests screen with made-up customers, using the dashboard's own words. */
function DashboardExample({ t, locale }: { t: SalonPageCopy; locale: Locale }) {
  const d = getDeskDictionary(locale);
  const badge = "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium";
  return (
    <figure className="mx-auto w-full max-w-md rounded-3xl border border-white/15 bg-navy-800 p-5 shadow-2xl">
      <figcaption className="mb-4 flex items-center justify-between gap-3">
        <span className="text-lg font-bold">{d.requests.title}</span>
        <span className="rounded-md bg-white/10 px-2 py-1 text-xs text-slate-300">{t.example}</span>
      </figcaption>
      <div className="space-y-3">
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4">
          <div className="flex items-start justify-between gap-3"><p className="font-semibold">{t.sample.name}</p><span className={`${badge} bg-emerald-500/20 text-emerald-300`}>{d.requests.status.confirmed}</span></div>
          <p className="text-sm text-slate-300">{t.sample.service}</p>
          <p className="mt-2 text-sm">{t.sample.when}</p>
          <p className="mt-3 inline-block rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold">{d.requests.whatsapp}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-start justify-between gap-3"><p className="font-semibold">{t.sample.second}</p><span className={`${badge} bg-cyan/20 text-cyan`}>{d.requests.status.new}</span></div>
          <p className="text-sm text-slate-300">{t.sample.secondService}</p>
          <p className="mt-2 text-sm">{t.sample.secondWhen}</p>
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            <span className="rounded-lg bg-brand px-3 py-2 font-semibold">{d.requests.confirm}</span>
            <span className="rounded-lg border border-white/15 px-3 py-2">{d.requests.suggest}</span>
            <span className="rounded-lg border border-white/15 px-3 py-2">{d.requests.decline}</span>
          </p>
        </div>
      </div>
    </figure>
  );
}
