"use client";

import { useRef, useState, useTransition } from "react";
import { detectSite } from "@/app/seo/actions";
import { TECHNOLOGIES } from "./website-fields";
import { ONBOARDING_LABELS } from "@/lib/seo/onboarding";

const input = "w-full rounded-lg border border-white/10 bg-navy px-3 py-2 text-sm focus:border-cyan/50 focus:outline-none";
const INDUSTRIES = ["Construction", "Engineering", "Real estate", "Legal services", "Healthcare", "Dental", "Education", "Restaurants and food", "Hospitality and travel", "Retail and e-commerce", "Automotive", "Finance and insurance", "IT and software", "Marketing and media", "Manufacturing", "Logistics", "Home services", "Beauty and wellness", "Non-profit", "Other"];
const COUNTRIES = ["Qatar", "United Arab Emirates", "Saudi Arabia", "Kuwait", "Bahrain", "Oman", "Pakistan", "India", "Bangladesh", "Egypt", "Jordan", "United Kingdom", "United States", "Canada", "Australia", "Germany", "France", "Turkey", "Malaysia", "Singapore"];
const LANGUAGES: [string, string][] = [["en", "English"], ["ar", "Arabic"], ["ur", "Urdu"], ["hi", "Hindi"], ["fr", "French"], ["es", "Spanish"], ["de", "German"], ["tr", "Turkish"], ["fa", "Persian"], ["bn", "Bengali"], ["ml", "Malayalam"], ["ta", "Tamil"], ["zh", "Chinese"], ["ru", "Russian"], ["pt", "Portuguese"]];

function F({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block text-sm"><span className="mb-1 block font-medium">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}</label>;
}

/** Steps 1-4 of "Add website" in one form; steps 5-11 continue on the website's Overview. */
export function WebsiteWizard({ orgId, action }: { orgId: string; action: (fd: FormData) => Promise<void> }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [detect, setDetect] = useState<Awaited<ReturnType<typeof detectSite>> | null>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const val = (n: string) => (form.current?.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "";
  const set = (n: string, v: string) => { const el = form.current?.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null; if (el && !el.value) el.value = v; };

  function runDetect() {
    setError(null);
    start(async () => {
      const r = await detectSite(val("url"));
      setDetect(r);
      if (!r.ok) return;
      if (r.title) set("name", r.title.split(/[|–—-]/)[0].trim().slice(0, 120));
      const tech = TECHNOLOGIES.find((t) => r.technology.includes(t));
      if (tech) set("technology", tech);
      if (r.language) {
        const el = form.current?.elements.namedItem("primary_language") as HTMLSelectElement | null;
        if (el && LANGUAGES.some(([c]) => c === r.language)) el.value = r.language;
      }
    });
  }

  function next() {
    if (step === 0 && !/^\s*(https?:\/\/)?[^\s/.]+\.[^\s]{2,}/i.test(val("url"))) return setError("Enter the website address, for example https://www.example.com");
    setError(null);
    setStep((s) => Math.min(3, s + 1));
  }

  const panel = (i: number) => (step === i ? "space-y-4" : "hidden");
  return (
    <div>
      <ol className="mb-6 grid gap-2 text-xs sm:grid-cols-2 xl:grid-cols-4">
        {ONBOARDING_LABELS.map((l, i) => (
          <li key={l} className={`rounded-lg border px-3 py-2 ${i === step ? "border-cyan/50 text-cyan" : i < step ? "border-emerald-500/30 text-emerald-300" : "border-white/10 text-slate-500"}`}>
            {i < step ? "✓" : `${i + 1}.`} {l}{i >= 4 ? <span className="text-slate-600"> · after saving</span> : null}
          </li>
        ))}
      </ol>
      <form ref={form} action={action} className="max-w-3xl space-y-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
        <input type="hidden" name="org" value={orgId} />

        <section className={panel(0)}>
          <h2 className="text-lg font-semibold">Step 1: Website URL</h2>
          <F label="Website URL"><div className="flex gap-2"><input name="url" required className={input} placeholder="https://www.example.com" /><button type="button" onClick={runDetect} disabled={pending} className="shrink-0 rounded-lg border border-white/15 px-3 text-sm hover:border-cyan/50">{pending ? "Checking…" : "Detect"}</button></div></F>
          {detect && (detect.ok
            ? <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-200">Detected: {detect.technology.join(", ") || "no known platform"}{detect.language ? ` · page language "${detect.language}"` : ""}{detect.title ? ` · "${detect.title}"` : ""}. Fields below were pre-filled; change anything that is wrong.</p>
            : <p className="text-xs text-amber-200">{detect.error} You can continue and fill in the details yourself.</p>)}
          <F label="Website name"><input name="name" maxLength={120} className={input} /></F>
          <div className="grid gap-4 sm:grid-cols-3">
            <F label="Technology"><select name="technology" defaultValue="" className={input}><option value="">Detect automatically</option>{TECHNOLOGIES.map((t) => <option key={t}>{t}</option>)}</select></F>
            <F label="CMS (if different)"><input name="cms" className={input} /></F>
            <F label="Hosting provider"><input name="hosting_provider" className={input} placeholder="Vercel, Hostinger…" /></F>
          </div>
          <p className="text-xs text-slate-500">The technology is detected from the public homepage now and again at verification and every audit.</p>
        </section>

        <section className={panel(1)}>
          <h2 className="text-lg font-semibold">Step 2: Business information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="Company / business name"><input name="business_name" className={input} /></F>
            <F label="Business category"><input name="category" className={input} placeholder="Restaurant, law firm…" /></F>
          </div>
          <F label="Main products and services"><textarea name="products_services" rows={3} className={input} /></F>
          <F label="Target customer profile"><textarea name="target_customer" rows={2} className={input} /></F>
          <F label="Target keywords" hint="Comma separated or one per line. Saved to the keyword list as high priority."><textarea name="target_keywords" rows={2} className={input} /></F>
          <F label="Main competitors" hint="One website per line or comma separated."><textarea name="competitors" rows={2} className={input} /></F>
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="Business email"><input name="contact_email" type="email" className={input} /></F>
            <F label="Business phone"><input name="contact_phone" className={input} /></F>
          </div>
          <F label="Business address"><input name="address" className={input} /></F>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_local_business" /> Serves customers at a physical location or service area (enables Local SEO)</label>
          <F label="Google Business Profile link (optional)"><input name="gbp_profile_url" type="url" className={input} placeholder="https://maps.app.goo.gl/…" /></F>
        </section>

        <section className={panel(2)}>
          <h2 className="text-lg font-semibold">Step 3: Industry and target country</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <F label="Industry"><input name="industry" list="seo-industries" className={input} /></F>
            <F label="Target country"><input name="country" list="seo-countries" className={input} /></F>
          </div>
          <datalist id="seo-industries">{INDUSTRIES.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="seo-countries">{COUNTRIES.map((x) => <option key={x} value={x} />)}</datalist>
          <F label="Target locations" hint="Cities, regions or other countries, comma separated"><input name="target_locations" className={input} /></F>
        </section>

        <section className={panel(3)}>
          <h2 className="text-lg font-semibold">Step 4: Website language</h2>
          <F label="Primary language"><select name="primary_language" defaultValue="en" className={input}>{LANGUAGES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</select></F>
          <fieldset className="text-sm"><legend className="mb-2 font-medium">Other languages on the website</legend>
            <div className="flex flex-wrap gap-3">{LANGUAGES.map(([c, n]) => <label key={c} className="flex items-center gap-1.5"><input type="checkbox" name="secondary_languages" value={c} /> {n}</label>)}</div>
          </fieldset>
          <p className="text-xs text-slate-500">After saving: connect Search Console, Analytics and (where supported) your CMS or repository, verify ownership, run the first audits, generate the 90-day strategy and approve monitoring. The Overview tab guides each step.</p>
        </section>

        {error && <p className="text-sm text-red-300">{error}</p>}
        <div className="flex gap-3">
          {step > 0 && <button type="button" onClick={() => setStep((s) => s - 1)} className="rounded-lg border border-white/15 px-4 py-2 text-sm">Back</button>}
          {step < 3 ? <button type="button" onClick={next} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">Next</button>
            : <button type="submit" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">Save website and continue</button>}
        </div>
      </form>
    </div>
  );
}
