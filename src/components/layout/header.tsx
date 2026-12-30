"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Languages, Menu, X } from "lucide-react";
import { Logo } from "../ui/logo";
import { buttonClass } from "../ui/button";
import { WhatsAppIcon } from "../ui/whatsapp-icon";
import { allLocales, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

type Props = {
  locale: Locale;
  nav: Dictionary["nav"];
  services: { slug: string; title: string }[];
  whatsappHref: string;
  logoUrl?: string | null;
  siteName: string;
};

export function Header({ locale, nav, services, whatsappHref, logoUrl, siteName }: Props) {
  const pathname = usePathname() || `/${locale}`;
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  const base = `/${locale}`;
  const links = [
    { href: base, label: nav.home },
    { href: `${base}/ai-assistant`, label: nav.assistant },
    { href: `${base}/talk`, label: nav.translator },
    { href: `${base}/about`, label: nav.about },
    { href: `${base}/ai-agents`, label: nav.aiAgents },
    { href: `${base}/industries`, label: nav.industries },
    { href: `${base}/gcc`, label: nav.gcc },
    { href: `${base}/pricing`, label: nav.pricing },
    { href: `${base}/contact`, label: nav.contact },
  ];
  const isActive = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));
  const switchTo = (l: Locale) => pathname.replace(/^\/[a-z]{2}(?=\/|$)/, `/${l}`);
  const otherLocales = locales.filter((l) => l !== locale);

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-300 ${
        scrolled ? "border-b border-white/10 bg-navy/85 backdrop-blur-xl" : "bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-20 lg:px-8">
        <Link href={base} aria-label={siteName} onClick={() => setOpen(false)}>
          <Logo logoUrl={logoUrl} name={siteName} />
        </Link>

        <nav className="hidden items-center xl:flex" aria-label="Main">
          <Link href={base} className={navLink(isActive(base))}>
            {nav.home}
          </Link>
          <div className="group relative">
            <Link href={`${base}/services`} className={`${navLink(pathname.startsWith(`${base}/services`))} inline-flex items-center gap-1`}>
              {nav.services}
              <ChevronDown className="h-4 w-4 transition group-hover:rotate-180" />
            </Link>
            <div className="invisible absolute start-0 top-full w-72 pt-3 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              <div className="rounded-2xl border border-white/10 bg-navy-800/95 p-2 shadow-2xl backdrop-blur-xl">
                {services.map((s) => (
                  <Link
                    key={s.slug}
                    href={`${base}/services/${s.slug}`}
                    className="block rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white"
                  >
                    {s.title}
                  </Link>
                ))}
                <Link href={`${base}/salons`} className="block rounded-xl px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
                  {nav.salons}
                </Link>
                <Link href={`${base}/services`} className="mt-1 block rounded-xl px-3 py-2 text-sm font-semibold text-cyan hover:bg-white/5">
                  {nav.allServices}
                </Link>
              </div>
            </div>
          </div>
          {links.slice(1).map((l) => (
            <Link key={l.href} href={l.href} className={navLink(isActive(l.href))}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {otherLocales.map((l) => (
            <Link
              key={l}
              href={switchTo(l)}
              hrefLang={l}
              onClick={() => (document.cookie = `NEXT_LOCALE=${l};path=/;max-age=31536000`)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white"
              aria-label={`${nav.language}: ${allLocales[l].nativeLabel}`}
            >
              <Languages className="h-4 w-4" />
              <span>{allLocales[l].nativeLabel}</span>
            </Link>
          ))}
          <Link href={`${base}/sign-in`} className="hidden whitespace-nowrap rounded-lg px-2.5 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white md:inline-flex">
            {nav.signIn}
          </Link>
          <span className="hidden whitespace-nowrap sm:block">
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={buttonClass("primary")}>
              <WhatsAppIcon className="h-4 w-4" />
              {nav.getStarted}
            </a>
          </span>
          <button
            type="button"
            className="rounded-lg p-2 text-white hover:bg-white/10 xl:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? nav.close : nav.menu}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-16 z-40 lg:top-20 overflow-y-auto bg-navy px-4 pb-10 pt-4 xl:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className={`rounded-xl px-4 py-3 text-base ${isActive(l.href) ? "bg-white/10 text-white" : "text-slate-300"}`}>
                {l.label}
              </Link>
            ))}
            <p className="mt-4 px-4 text-xs font-semibold uppercase tracking-wider text-slate-500">{nav.services}</p>
            {services.map((s) => (
              <Link key={s.slug} href={`${base}/services/${s.slug}`} onClick={() => setOpen(false)} className="rounded-xl px-4 py-2.5 text-sm text-slate-300">
                {s.title}
              </Link>
            ))}
            <Link href={`${base}/salons`} onClick={() => setOpen(false)} className="rounded-xl px-4 py-2.5 text-sm text-slate-300">
              {nav.salons}
            </Link>
            <Link href={`${base}/sign-in`} onClick={() => setOpen(false)} className="mt-4 rounded-xl px-4 py-3 text-base text-slate-300">
              {nav.signIn}
            </Link>
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={`${buttonClass("whatsapp", "lg")} mt-6`}>
              <WhatsAppIcon />
              {nav.getStarted}
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}

function navLink(active: boolean) {
  return `whitespace-nowrap rounded-lg px-2 py-2 text-[13px] font-medium 2xl:px-3 2xl:text-sm transition ${active ? "text-white" : "text-slate-300 hover:text-white"}`;
}
