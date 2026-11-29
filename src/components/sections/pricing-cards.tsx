import { Check } from "lucide-react";
import { pick, type Locale } from "@/lib/i18n/config";
import type { PricingPlan } from "@/lib/data/pricing";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { whatsappLink } from "@/lib/whatsapp";
import { buttonClass } from "../ui/button";

export function formatPrice(price: number, currency: string, locale: Locale) {
  try {
    return new Intl.NumberFormat(locale === "ar" ? "ar-QA" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(price);
  } catch {
    return `${currency} ${price}`;
  }
}

export function PricingCards({ plans, locale, t, whatsappNumber }: { plans: PricingPlan[]; locale: Locale; t: Dictionary["pricingPage"]; whatsappNumber: string }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {plans.map((p, i) => {
        const c = pick(p.content, locale)!;
        return (
          <div
            key={p.id ?? `${p.serviceKey}-${i}`}
            className={`relative flex flex-col rounded-3xl border p-7 ${
              p.isFeatured ? "border-cyan/50 bg-gradient-to-b from-brand/15 to-transparent shadow-xl shadow-brand/20" : "border-white/10 bg-white/[0.03]"
            }`}
          >
            {p.isFeatured && (
              <span className="absolute -top-3 start-7 rounded-full bg-gradient-to-r from-brand to-cyan px-3 py-1 text-xs font-semibold">{t.popular}</span>
            )}
            <h3 className="text-lg font-semibold">{c.name}</h3>
            {c.description && <p className="mt-2 text-sm text-slate-400">{c.description}</p>}
            <div className="mt-6">
              {p.price === null ? (
                <p className="text-2xl font-bold text-gradient">{t.contactForPricing}</p>
              ) : (
                <>
                  <p className="text-xs uppercase tracking-wider text-slate-500">{t.from}</p>
                  <p className="text-3xl font-bold">
                    {formatPrice(p.price, p.currency, locale)}
                    {c.period && <span className="text-sm font-normal text-slate-400"> / {c.period}</span>}
                  </p>
                </>
              )}
            </div>
            <ul className="mt-6 flex-1 space-y-2.5">
              {c.features.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-300">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-cyan" /> {f}
                </li>
              ))}
            </ul>
            <a
              href={whatsappLink(whatsappNumber, "general", locale, c.name)}
              target="_blank"
              rel="noopener noreferrer"
              className={`${buttonClass(p.isFeatured ? "primary" : "secondary")} mt-7 w-full`}
            >
              {t.getQuote}
            </a>
          </div>
        );
      })}
    </div>
  );
}
