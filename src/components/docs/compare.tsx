"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { inputClass } from "@/components/admin/ui";
import { errorText, getDmDictionary } from "@/lib/docmaster/i18n";
import type { Comparison } from "@/lib/docmaster/types";
import { call, type ApiError } from "./api";
import { Changes } from "./changes";

export function ComparePicker({ locale, options, a: a0, b: b0, disabled }: { locale: string; options: { value: string; label: string }[]; a: string; b: string; disabled: boolean }) {
  const t = getDmDictionary(locale);
  const [a, setA] = useState(a0);
  const [b, setB] = useState(b0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Comparison | null>(null);
  const part = (v: string) => ({ id: v.split(":")[0], version: Number(v.split(":")[1]) });
  return (
    <>
      <form
        className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setResult(null);
          try {
            setResult(await call<Comparison>("", { action: "compare", a: part(a), b: part(b) }));
          } catch (err) {
            setError(errorText(t, err as ApiError));
          }
          setBusy(false);
        }}
      >
        {([[t.compare.first, a, setA], [t.compare.second, b, setB]] as const).map(([label, v, set], i) => (
          <label key={i} className="block min-w-0 text-sm"><span className="mb-1 block text-slate-300">{label}</span>
            <select required value={v} onChange={(e) => { set(e.target.value); setResult(null); }} className={inputClass}><option value="">{t.compare.choose}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          </label>
        ))}
        <button type="submit" disabled={busy || disabled || !a || !b || a === b} className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{t.compare.go}</button>
      </form>
      <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>
      {result && <div className="mt-6">{result.same ? <p className="text-sm">{t.compare.same}</p> : <Changes c={result} t={t} />}</div>}
    </>
  );
}
