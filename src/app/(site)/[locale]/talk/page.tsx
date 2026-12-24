import type { Metadata } from "next";
import { Noto_Nastaliq_Urdu } from "next/font/google";
import { notFound } from "next/navigation";
import { Talk } from "@/components/translator/talk";
import { getTalkStrings } from "@/components/translator/strings";
import { Container } from "@/components/ui/container";
import { getSettings } from "@/lib/content";
import { isLocale } from "@/lib/i18n/config";
import { pageMetadata } from "@/lib/seo";
import { providerMode } from "@/lib/translator/server/providers";
import { enabledLanguages } from "@/lib/translator/server/registry";

const urdu = Noto_Nastaliq_Urdu({ subsets: ["arabic"], variable: "--font-urdu", display: "swap", preload: false });

export async function generateMetadata({ params }: PageProps<"/[locale]/talk">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getTalkStrings(locale);
  return pageMetadata({ locale, path: "/talk", title: t.metaTitle, description: t.metaDescription });
}

export default async function TalkPage({ params }: PageProps<"/[locale]/talk">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getTalkStrings(locale);
  const { whatsappNumber } = await getSettings();
  const mode = providerMode();
  return (
    <Container className={`${urdu.variable} pt-3 sm:pt-6`}>
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t.title}</h1>
          <p className="mt-1 text-slate-300">{t.subtitle}</p>
        </div>
        <Talk
          locale={locale}
          mode={mode === "demo" || mode === "free" ? mode : "live"}
          languages={enabledLanguages().map(({ code, tried }) => ({ code, tried }))}
          feedbackNumber={whatsappNumber}
        />
      </div>
    </Container>
  );
}
