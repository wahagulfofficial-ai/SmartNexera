import { ArrowRight } from "lucide-react";
import { ButtonLink } from "../ui/button";
import { Container } from "../ui/container";
import { WhatsAppIcon } from "../ui/whatsapp-icon";

export function Cta({ title, text, button, href, whatsappHref, whatsappLabel }: { title: string; text: string; button: string; href: string; whatsappHref: string; whatsappLabel: string }) {
  return (
    <section className="py-20">
      <Container>
        <div className="relative overflow-hidden rounded-[2rem] border border-cyan/20 bg-gradient-to-br from-brand/30 via-navy-800 to-cyan/10 px-6 py-14 text-center sm:px-12">
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-50" />
          <div className="relative">
            <h2 className="text-3xl font-bold sm:text-4xl">{title}</h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-300">{text}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href={href} size="lg">
                {button} <ArrowRight className="h-5 w-5 rtl:-scale-x-100" />
              </ButtonLink>
              <ButtonLink href={whatsappHref} variant="whatsapp" size="lg">
                <WhatsAppIcon /> {whatsappLabel}
              </ButtonLink>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
