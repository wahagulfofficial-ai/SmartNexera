"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { pick, type Locale } from "@/lib/i18n/config";
import { gccCountries } from "@/lib/data/gcc";

type Props = {
  locale: Locale;
  t: Dictionary["form"];
  privacyHref: string;
  industries: { key: string; title: string }[];
  services: { slug: string; title: string }[];
  defaultService?: string;
  defaultCountry?: string;
  source?: string;
  /** Used to offer a prefilled WhatsApp message if sending fails */
  whatsappNumber?: string;
};

type Errors = Partial<Record<"name" | "whatsapp" | "email", string>>;

export function LeadForm({ locale, t, privacyHref, industries, services, defaultService, defaultCountry, source = "website_form", whatsappNumber }: Props) {
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error" | "rate">("idle");
  const [errors, setErrors] = useState<Errors>({});
  const startedAt = useRef<number>(0);
  const [fallbackHref, setFallbackHref] = useState<string | null>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const get = (k: string) => String(fd.get(k) ?? "").trim();

    const next: Errors = {};
    if (get("name").length < 2) next.name = t.required;
    const wa = get("whatsapp");
    const email = get("email");
    if (wa && !/^\+?[0-9\s\-()]{7,24}$/.test(wa)) next.whatsapp = t.invalidPhone;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = t.invalidEmail;
    if (!wa && !email) next.whatsapp = t.required;
    setErrors(next);
    if (Object.keys(next).length) return;

    const params = new URLSearchParams(window.location.search);
    if (whatsappNumber) {
      const summary = [get("name"), get("businessName"), get("service"), get("message")].filter(Boolean).join(" | ");
      setFallbackHref(`https://wa.me/${whatsappNumber.replace(/\D/g, "").replace(/^00/, "")}?text=${encodeURIComponent(summary.slice(0, 1500))}`);
    }
    setStatus("sending");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: get("name"),
          businessName: get("businessName"),
          whatsapp: wa,
          email,
          industry: get("industry"),
          country: get("country"),
          service: get("service"),
          message: get("message"),
          website: get("website"),
          startedAt: startedAt.current,
          locale,
          source,
          pageUrl: window.location.pathname,
          referrer: document.referrer || undefined,
          utmSource: params.get("utm_source") || undefined,
          utmMedium: params.get("utm_medium") || undefined,
          utmCampaign: params.get("utm_campaign") || undefined,
        }),
      });
      if (res.status === 429) return setStatus("rate");
      if (!res.ok) throw new Error(String(res.status));
      setStatus("success");
      form.reset();
    } catch {
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <div className="flex flex-col items-center gap-4 rounded-3xl border border-emerald-400/30 bg-emerald-400/10 p-10 text-center" role="status">
        <CheckCircle2 className="h-12 w-12 text-emerald-400" />
        <p className="text-lg text-white">{t.success}</p>
      </div>
    );
  }

  const field = "w-full rounded-xl border border-white/10 bg-navy px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none";

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {/* Honeypot: hidden from people, bots tend to fill it */}
      <div className="absolute -start-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <Field label={t.name} error={errors.name} required>
        <input name="name" autoComplete="name" maxLength={120} className={field} aria-invalid={!!errors.name} />
      </Field>
      <Field label={t.businessName}>
        <input name="businessName" autoComplete="organization" maxLength={160} className={field} />
      </Field>
      <Field label={t.whatsapp} error={errors.whatsapp}>
        <input name="whatsapp" type="tel" dir="ltr" autoComplete="tel" placeholder={`${gccCountries.find((c) => c.slug === defaultCountry)?.dialCode ?? "+974"} ...`} maxLength={32} className={field} aria-invalid={!!errors.whatsapp} />
      </Field>
      <Field label={t.email} error={errors.email}>
        <input name="email" type="email" dir="ltr" autoComplete="email" maxLength={200} className={field} aria-invalid={!!errors.email} />
      </Field>
      <Field label={t.industry}>
        <select name="industry" className={field} defaultValue="">
          <option value="">{t.selectIndustry}</option>
          {industries.map((i) => (
            <option key={i.key} value={i.title}>{i.title}</option>
          ))}
          <option value={t.other}>{t.other}</option>
        </select>
      </Field>
      <Field label={t.country}>
        <select name="country" className={field} defaultValue={defaultCountry ? pick(gccCountries.find((c) => c.slug === defaultCountry)?.name, "en") ?? "" : ""}>
          <option value="">{t.selectCountry}</option>
          {gccCountries.map((c) => (
            <option key={c.slug} value={c.name.en}>{c.flag} {pick(c.name, locale)}</option>
          ))}
          <option value="Other">{t.other}</option>
        </select>
      </Field>
      <div className="sm:col-span-2">
      <Field label={t.service}>
        <select name="service" className={field} defaultValue={defaultService ?? ""}>
          <option value="">{t.selectService}</option>
          {services.map((s) => (
            <option key={s.slug} value={s.slug}>{s.title}</option>
          ))}
          <option value="custom-ai-solution">{t.other}</option>
        </select>
      </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label={t.message}>
          <textarea name="message" rows={4} maxLength={4000} className={field} />
        </Field>
      </div>

      <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          <a href={privacyHref} className="underline hover:text-cyan">{t.consent}</a>
        </p>
        <button
          type="submit"
          disabled={status === "sending"}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand to-cyan px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-brand/30 transition hover:brightness-110 disabled:opacity-60"
        >
          {status === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}
          {status === "sending" ? t.sending : t.submit}
        </button>
      </div>
      {(status === "error" || status === "rate") && (
        <p className="text-sm text-red-400 sm:col-span-2" role="alert">
          {status === "rate" ? t.rateLimited : t.error}
          {status === "error" && fallbackHref && (
            <a href={fallbackHref} target="_blank" rel="noopener noreferrer" className="ms-2 font-semibold text-[#25D366] underline">
              WhatsApp
            </a>
          )}
        </p>
      )}
    </form>
  );
}

function Field({ label, error, required, children }: { label: string; error?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-300">
        {label}
        {required && <span className="text-cyan"> *</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-400">{error}</span>}
    </label>
  );
}
