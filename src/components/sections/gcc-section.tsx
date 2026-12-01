import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { gccCountries } from "@/lib/data/gcc";
import { pick, type Locale } from "@/lib/i18n/config";

export function GccGrid({ locale, citiesLabel, viewLabel, exclude }: { locale: Locale; citiesLabel: string; viewLabel: string; exclude?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {gccCountries
        .filter((c) => c.slug !== exclude)
        .map((c) => {
          const name = pick(c.name, locale)!;
          return (
            <Link
              key={c.slug}
              href={`/${locale}/gcc/${c.slug}`}
              className="group relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition duration-300 hover:-translate-y-1 hover:border-cyan/40"
            >
              <div className="pointer-events-none absolute -end-8 -top-8 h-28 w-28 rounded-full bg-brand/20 blur-2xl transition group-hover:bg-cyan/20" />
              <div className="flex items-center gap-3">
                <span className="text-3xl" aria-hidden="true">{c.flag}</span>
                <div>
                  <h3 className="text-lg font-semibold text-white">{name}</h3>
                  <p className="text-xs text-slate-500" dir="ltr">{c.dialCode} · {c.currency}</p>
                </div>
              </div>
              <p className="mt-4 flex items-start gap-2 text-sm text-slate-400">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-cyan" />
                <span>
                  <span className="sr-only">{citiesLabel}: </span>
                  {pick(c.cities, locale)!.join(" · ")}
                </span>
              </p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan">
                {viewLabel} {name} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
              </span>
            </Link>
          );
        })}
    </div>
  );
}
