import { ArrowRight, Check, Sparkles } from "lucide-react";
import { ButtonLink } from "../ui/button";
import { Container } from "../ui/container";
import { WhatsAppIcon } from "../ui/whatsapp-icon";
import { HeroIllustration } from "./hero-illustration";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Locale } from "@/lib/i18n/config";

export function Hero({ locale, t, title, description, whatsappHref }: { locale: Locale; t: Dictionary["hero"]; title: string; description: string; whatsappHref: string }) {
  return (
    <section className="relative overflow-hidden">
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <div className="pointer-events-none absolute -top-40 start-1/2 h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-brand/20 blur-[120px] rtl:translate-x-1/2" />
      <Container className="relative grid items-center gap-12 pb-20 pt-12 lg:grid-cols-2 lg:pb-28 lg:pt-20">
        <div className="animate-fade-up">
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan/30 bg-cyan/10 px-4 py-1.5 text-sm text-cyan">
            <Sparkles className="h-4 w-4" /> {t.badge}
          </p>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            <span className="uppercase">{title.split(".")[0]}.</span>{" "}
            <span className="text-gradient uppercase">{title.split(".").slice(1).join(".").trim()}</span>
            {" "}
            <span className="mt-4 block text-lg font-semibold normal-case tracking-normal text-slate-200 sm:text-xl">{t.keywords}</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">{description}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href={`/${locale}/ai-agents`} size="lg">
              {t.exploreAi} <ArrowRight className="h-5 w-5 rtl:-scale-x-100" />
            </ButtonLink>
            <ButtonLink href={`/${locale}/services/website-development`} variant="secondary" size="lg">
              {t.buildWebsite}
            </ButtonLink>
            <ButtonLink href={whatsappHref} variant="whatsapp" size="lg">
              <WhatsAppIcon /> {t.whatsapp}
            </ButtonLink>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
            {t.points.map((p) => (
              <li key={p} className="flex items-center gap-2">
                <Check className="h-4 w-4 text-cyan" /> {p}
              </li>
            ))}
          </ul>
        </div>
        <HeroIllustration />
      </Container>
    </section>
  );
}
