"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { inputClass } from "@/components/admin/ui";
import { errorText, getDmDictionary } from "@/lib/docmaster/i18n";
import { missingFields, plainNumber, templateByKey, type Field } from "@/lib/docmaster/templates";
import { call, type ApiError } from "./api";

type Row = Record<string, string>;
const bad = "!border-red-400/70";

/** The form of one template. Nothing is filled in for the person except today's date and their saved currency and VAT rate. */
export function TemplateForm({ templateKey, locale, disabled, today, currency, vatRate }: { templateKey: string; locale: "en" | "ar"; disabled: boolean; today: string; currency: string; vatRate: string }) {
  const t = getDmDictionary(locale);
  const x = templateByKey(templateKey)!;
  const router = useRouter();
  const has = (n: string) => x.fields.some((f) => f.name === n);
  const [values, setValues] = useState<Record<string, string | Row[]>>(() => ({
    ...Object.fromEntries(x.fields.filter((f) => f.type === "rows").map((f) => [f.name, [{}]])),
    ...(has("date") ? { date: today } : {}), ...(has("currency") ? { currency } : {}), ...(has("vat_rate") ? { vat_rate: vatRate } : {}),
  }));
  const [language, setLanguage] = useState<"en" | "ar">(x.finance ? locale : "en");
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (n: string, v: string | Row[]) => { setValues((o) => ({ ...o, [n]: v })); setMissing((m) => m.filter((k) => k !== n && !k.startsWith(`${n}.`))); };

  /** Missing answers, and rows with text where a number belongs. */
  function problems() {
    const out = missingFields(x, values);
    for (const f of x.fields) {
      if (f.type === "number" && values[f.name] && !/^\d/.test(plainNumber(values[f.name] as string))) out.push(f.name);
      if (f.type !== "rows") continue;
      (values[f.name] as Row[]).forEach((r, i) => {
        if (!Object.values(r).some((v) => v?.trim())) return;
        for (const c of f.columns!) {
          const v = r[c.key]?.trim() ?? "";
          if ((c.numeric && v && !/^-?\d+(\.\d+)?$/.test(plainNumber(v))) || (x.finance && f.name === "items" && c.key !== "unit" && !v)) out.push(`${f.name}.${i}.${c.key}`);
        }
      });
    }
    return out;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = problems();
    setMissing(p);
    if (p.length) { setError(t.templates.required); return; }
    setBusy(true);
    setError("");
    try {
      const { id } = await call<{ id: string }>("", { action: "template", key: x.key, language, values });
      router.push(`/app/docs/${id}`);
    } catch (err) {
      setError(errorText(t, err as ApiError));
      setBusy(false);
    }
  }

  const label = (f: Field) => <>{f.label[locale]}{f.required && <span className="text-cyan"> *</span>}</>;
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {x.finance ? (
        <fieldset className="flex flex-wrap items-center gap-4 text-sm"><legend className="sr-only">{t.templates.language}</legend><span className="text-slate-400">{t.templates.language}</span>
          {(["en", "ar"] as const).map((l) => <label key={l} className="flex items-center gap-2"><input type="radio" name="lang" checked={language === l} onChange={() => setLanguage(l)} />{l === "en" ? t.templates.english : t.templates.arabic}</label>)}
        </fieldset>
      ) : locale === "ar" && <p className="text-sm text-slate-400">{t.templates.translateNote}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {x.fields.map((f) => f.type === "rows" ? (
          <Rows key={f.name} f={f} label={label(f)} locale={locale} rows={values[f.name] as Row[]} missing={missing} onChange={(r) => set(f.name, r)} add={t.templates.addRow} remove={t.templates.removeRow} />
        ) : (
          <label key={f.name} className={`block text-sm ${f.type === "long" ? "sm:col-span-2" : ""}`}>
            <span className="mb-1 block text-slate-300">{label(f)}</span>
            {f.type === "long"
              ? <textarea dir="auto" rows={4} maxLength={6000} value={(values[f.name] as string) ?? ""} onChange={(e) => set(f.name, e.target.value)} aria-invalid={missing.includes(f.name)} className={`${inputClass} ${missing.includes(f.name) ? bad : ""}`} />
              : <input dir={f.type === "text" ? "auto" : "ltr"} type={f.type === "date" ? "date" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} maxLength={400} value={(values[f.name] as string) ?? ""} onChange={(e) => set(f.name, e.target.value)} aria-invalid={missing.includes(f.name)} className={`${inputClass} ${missing.includes(f.name) ? bad : ""}`} />}
            {f.hint && <span className="mt-1 block text-xs text-slate-500">{f.hint[locale]}</span>}
          </label>
        ))}
      </div>
      {x.finance && x.finance !== "delivery_note" && <p className="text-sm text-slate-400">{t.templates.total}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy || disabled} className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{t.templates.make}</button>
        <p role="alert" className="text-sm text-red-300">{error}</p>
      </div>
    </form>
  );
}

function Rows({ f, label, locale, rows, missing, onChange, add, remove }: { f: Field; label: React.ReactNode; locale: "en" | "ar"; rows: Row[]; missing: string[]; onChange: (r: Row[]) => void; add: string; remove: string }) {
  const edit = (i: number, k: string, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  // Rows copied from Excel can be pasted straight in.
  function paste(e: React.ClipboardEvent, i: number, at: number) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.trim().includes("\n")) return;
    e.preventDefault();
    const next = rows.map((r) => ({ ...r }));
    text.replace(/\r/g, "").replace(/\n$/, "").split("\n").slice(0, 500).forEach((line, n) => {
      next[i + n] ??= {};
      line.split("\t").forEach((v, k) => { const c = f.columns![at + k]; if (c) next[i + n][c.key] = v.trim(); });
    });
    onChange(next.slice(0, 500));
  }
  return (
    <fieldset className="min-w-0 sm:col-span-2">
      <legend className="mb-1 text-sm text-slate-300">{label}</legend>
      <div className={`relative overflow-x-auto rounded-xl border ${missing.includes(f.name) ? "border-red-400/70" : "border-white/10"}`}>
        <table className="w-full min-w-[34rem] text-sm">
          <thead><tr className="bg-white/5 text-start text-xs text-slate-400">{f.columns!.map((c) => <th key={c.key} scope="col" className="px-2 py-2 text-start font-medium">{c.label[locale]}</th>)}<th className="w-10"><span className="sr-only">{remove}</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-white/5">
                {f.columns!.map((c, k) => (
                  <td key={c.key} className={`p-1 ${c.numeric ? "w-28" : ""}`}><input dir={c.numeric ? "ltr" : "auto"} inputMode={c.numeric ? "decimal" : undefined} aria-label={`${c.label[locale]} ${i + 1}`} aria-invalid={missing.includes(`${f.name}.${i}.${c.key}`)} maxLength={1000} value={r[c.key] ?? ""} onPaste={(e) => paste(e, i, k)} onChange={(e) => edit(i, c.key, e.target.value)} className={`${inputClass} ${missing.includes(`${f.name}.${i}.${c.key}`) ? bad : ""}`} /></td>
                ))}
                <td className="p-1 text-center"><button type="button" onClick={() => onChange(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{}])} aria-label={`${remove} ${i + 1}`} className="rounded p-2 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => onChange([...rows, {}])} className="mt-2 inline-flex items-center gap-1.5 text-sm text-cyan hover:underline"><Plus className="h-4 w-4" />{add}</button>
    </fieldset>
  );
}
