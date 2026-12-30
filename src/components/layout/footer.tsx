import Link from "next/link";
import { Mail, MapPin } from "lucide-react";
import { Logo } from "../ui/logo";
import { WhatsAppIcon } from "../ui/whatsapp-icon";
import { Container } from "../ui/container";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Locale } from "@/lib/i18n/config";

type Props = {
  locale: Locale;
  dict: Dictionary;
  services: { slug: string; title: string }[];
  whatsappHref: string;
  whatsappDisplay: string;
  email?: string;
  address?: string;
  logoUrl?: string | null;
  siteName: string;
  socials: Record<string, string | undefined>;
};

export function Footer({ locale, dict, services, whatsappHref, whatsappDisplay, email, address, logoUrl, siteName, socials }: Props) {
  const base = `/${locale}`;
  const company = [
    { href: `${base}/about`, label: dict.nav.about },
    { href: `${base}/ai-agents`, label: dict.nav.aiAgents },
    { href: `${base}/talk`, label: dict.nav.translator },
    { href: `${base}/salons`, label: dict.nav.salons },
    { href: `${base}/industries`, label: dict.nav.industries },
    { href: `${base}/gcc`, label: dict.nav.gcc },
    { href: `${base}/pricing`, label: dict.nav.pricing },
    { href: `${base}/contact`, label: dict.nav.contact },
    { href: `${base}/privacy-policy`, label: dict.footer.privacy },
  ];
  const socialLinks = Object.entries(socials).filter(([, v]) => !!v) as [string, string][];

  return (
    <footer className="relative mt-24 border-t border-white/10 bg-navy-800/40">
      <Container className="grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <Logo logoUrl={logoUrl} name={siteName} />
          <p className="text-sm leading-relaxed text-slate-400">{dict.footer.about}</p>
          <p className="text-xs text-cyan">🇶🇦 🇦🇪 🇸🇦 🇰🇼 🇧🇭 🇴🇲 · {dict.footer.serving}</p>
          {socialLinks.length > 0 && (
            <div className="flex flex-wrap gap-3 text-sm">
              {socialLinks.map(([k, v]) => (
                <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="capitalize text-slate-400 hover:text-cyan">
                  {k}
                </a>
              ))}
            </div>
          )}
        </div>
        <div>
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-white">{dict.footer.services}</h3>
          <ul className="space-y-2.5 text-sm">
            {services.map((s) => (
              <li key={s.slug}>
                <Link href={`${base}/services/${s.slug}`} className="text-slate-400 hover:text-cyan">{s.title}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-white">{dict.footer.company}</h3>
          <ul className="space-y-2.5 text-sm">
            {company.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-slate-400 hover:text-cyan">{l.label}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-white">{dict.footer.contact}</h3>
          <ul className="space-y-3 text-sm">
            <li>
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-slate-400 hover:text-cyan">
                <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                <span dir="ltr">{whatsappDisplay}</span>
              </a>
            </li>
            {email && (
              <li>
                <a href={`mailto:${email}`} className="flex items-center gap-2 text-slate-400 hover:text-cyan">
                  <Mail className="h-4 w-4" /> {email}
                </a>
              </li>
            )}
            {address && (
              <li className="flex items-center gap-2 text-slate-400">
                <MapPin className="h-4 w-4" /> {address}
              </li>
            )}
          </ul>
        </div>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col items-center justify-between gap-2 py-6 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} {siteName}. {dict.footer.rights}</p>
          <Link href={`${base}/privacy-policy`} className="hover:text-cyan">{dict.footer.privacy}</Link>
        </Container>
      </div>
    </footer>
  );
}
