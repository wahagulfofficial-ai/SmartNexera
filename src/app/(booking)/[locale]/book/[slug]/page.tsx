import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDeskDictionary } from "@/lib/desk/i18n";
import { waUrl } from "@/lib/desk/messages";
import { getPublicPage } from "@/lib/desk/public";
import { bookingDays } from "@/lib/desk/time";
import { isLocale } from "@/lib/i18n/config";
import { BookingForm } from "@/components/desk/booking-form";
import { submitRequest } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[locale]/book/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const page = await getPublicPage(slug);
  const t = getDeskDictionary(locale).book;
  return { title: page ? t.title(page.name) : t.closed };
}

export default async function BookPage({ params }: PageProps<"/[locale]/book/[slug]">) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const d = getDeskDictionary(locale);
  const t = d.book;
  const page = await getPublicPage(slug);
  const other = locale === "ar" ? "en" : "ar";
  if (!page) return <main className="mx-auto max-w-lg px-4 py-16"><h1 className="text-xl font-semibold">{t.closed}</h1></main>;

  const label = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const clock = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "UTC" });
  const days = bookingDays(page.hours, page.timeZone).map((x) => ({
    value: x.value,
    label: label.format(new Date(`${x.value}T00:00:00Z`)),
    times: x.times.map((v) => ({ value: v, label: clock.format(new Date(`2026-01-01T${v}:00Z`)) })),
  }));
  const services = page.services.map((s) => ({ id: s.id, label: (locale === "ar" && s.ar) || s.en }));
  const intro = (locale === "ar" ? page.introAr : page.introEn) || t.intro;

  return (
    <main className="mx-auto max-w-lg px-4 pb-12 pt-6">
      <div className="mb-8 flex items-center justify-between gap-3">
        <p className="min-w-0 break-words text-lg font-bold">{page.name}</p>
        <Link href={`/${other}/book/${slug}`} lang={other} className="shrink-0 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">{d.otherLanguage}</Link>
      </div>
      <h1 className="mb-2 break-words text-2xl font-bold">{t.title(page.name)}</h1>
      <p className="mb-6 whitespace-pre-line text-slate-300">{intro}</p>
      {days.length === 0 || services.length === 0 ? <p className="text-amber-200">{t.noTimes}</p> : (
        <BookingForm
          action={submitRequest.bind(null, slug, locale)}
          services={services}
          days={days}
          labels={{
            service: t.service, choose: t.choose, day: t.day, time: t.time, name: t.name, phone: t.phone, note: t.note, send: t.send, sending: t.sending,
            privacy: t.privacy(page.name), doneTitle: t.doneTitle, done: t.done(page.name), reference: t.reference, another: t.another, whatsapp: t.whatsapp, errors: t.errors,
          }}
          whatsapp={page.whatsapp ? waUrl(page.whatsapp) : null}
        />
      )}
      <p className="mt-10 text-xs text-slate-400">{t.powered}</p>
    </main>
  );
}
