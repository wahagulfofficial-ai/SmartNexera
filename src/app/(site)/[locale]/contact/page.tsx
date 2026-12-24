import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { BreadcrumbJsonLd } from "@/components/seo/json-ld";
import { notFound } from "next/navigation";
import { Mail, MapPin } from "lucide-react";
import { PageHero } from "@/components/sections/page-hero";
import { LeadForm } from "@/components/forms/lead-form";
import { Container } from "@/components/ui/container";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, pick } from "@/lib/i18n/config";
import { getServices, getSettings } from "@/lib/content";
import { formatWhatsAppDisplay, whatsappLink, type WhatsAppTopic } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/contact">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).contactPage;
  return pageMetadata({ locale, path: "/contact", title: t.metaTitle, description: t.description });
}

const quickTopics: { topic: WhatsAppTopic; en: string; ar: string }[] = [
  { topic: "general", en: "General inquiry", ar: "استفسار عام" },
  { topic: "website", en: "Website development", ar: "تطوير موقع" },
  { topic: "chatbot", en: "AI chatbot", ar: "روبوت محادثة" },
  { topic: "digital-employee", en: "AI digital employee", ar: "موظف رقمي" },
  { topic: "restaurant", en: "Restaurant agent", ar: "وكيل المطاعم" },
  { topic: "custom", en: "Custom AI solution", ar: "حل ذكاء اصطناعي مخصص" },
];

export default async function ContactPage({ params }: PageProps<"/[locale]/contact">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.contactPage;
  const [settings, services] = await Promise.all([getSettings(), getServices()]);
  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: dict.nav.home, url: `${siteConfig.url}/${locale}` },
          { name: dict.nav.contact, url: `${siteConfig.url}/${locale}/contact` },
        ]}
      />
      <PageHero eyebrow={dict.nav.contact} title={t.title} text={t.description} />
      <section className="py-16">
        <Container className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-4">
            <a
              href={whatsappLink(settings.whatsappNumber, "general", locale)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start gap-4 rounded-3xl border border-[#25D366]/30 bg-[#25D366]/10 p-6 transition hover:bg-[#25D366]/15"
            >
              <WhatsAppIcon className="h-8 w-8 shrink-0 text-[#25D366]" />
              <div>
                <p className="font-semibold">{t.whatsappTitle}</p>
                <p className="text-sm text-slate-400">{t.whatsappText}</p>
                <p className="mt-1 font-medium text-white" dir="ltr">{formatWhatsAppDisplay(settings.whatsappNumber)}</p>
              </div>
            </a>
            <div className="flex flex-wrap gap-2">
              {quickTopics.map((q) => (
                <a
                  key={q.topic}
                  href={whatsappLink(settings.whatsappNumber, q.topic, locale)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:border-[#25D366]/50 hover:text-[#25D366]"
                >
                  {q[locale]}
                </a>
              ))}
            </div>
            {settings.contactEmail && (
              <a href={`mailto:${settings.contactEmail}`} className="flex items-start gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                <Mail className="h-7 w-7 shrink-0 text-cyan" />
                <div>
                  <p className="font-semibold">{t.emailTitle}</p>
                  <p className="text-sm text-slate-400">{settings.contactEmail}</p>
                </div>
              </a>
            )}
            <div className="flex items-start gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <MapPin className="h-7 w-7 shrink-0 text-cyan" />
              <div>
                <p className="font-semibold">{t.officeTitle}</p>
                <p className="text-sm text-slate-300">{pick(settings.address, locale)}</p>
                <p className="mt-1 text-sm text-slate-400">{t.officeText}</p>
              </div>
            </div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8 lg:col-span-2">
            <h2 className="mb-6 text-2xl font-bold">{t.formTitle}</h2>
            <LeadForm
              locale={locale}
              whatsappNumber={settings.whatsappNumber}
              t={dict.form}
              privacyHref={`/${locale}/privacy-policy`}
              industries={dict.industries}
              services={services.map((s) => ({ slug: s.slug, title: pick(s.content, locale)!.title }))}
              source="contact_page"
            />
          </div>
        </Container>
      </section>
    </>
  );
}
