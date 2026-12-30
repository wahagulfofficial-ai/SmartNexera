"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Sparkles } from "lucide-react";
import { errorText, getDmDictionary } from "@/lib/docmaster/i18n";
import { call, type ApiError } from "./api";

/** "What do you need?": starts a new document with the assistant. */
export function AskBox({ locale, disabled }: { locale: string; disabled?: boolean }) {
  const t = getDmDictionary(locale);
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const { id } = await call<{ id: string }>("", { action: "new", prompt: text });
          router.push(`/app/docs/${id}`);
        } catch (err) {
          setError(errorText(t, err as ApiError));
          setBusy(false);
        }
      }}
      className="rounded-2xl border border-cyan/25 bg-gradient-to-br from-brand/20 to-cyan/5 p-5"
    >
      <label className="mb-2 flex items-center gap-2 font-semibold" htmlFor="dm-ask"><Sparkles className="h-4 w-4 text-cyan" />{t.home.ask}</label>
      <textarea id="dm-ask" dir="auto" rows={3} required maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t.home.askPlaceholder} className="w-full resize-none rounded-xl border border-white/15 bg-navy/80 px-3 py-2 text-sm placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none" />
      <div className="mt-3 flex items-center justify-between gap-3">
        <p role="alert" className="text-sm text-red-300">{error}</p>
        <button type="submit" disabled={busy || disabled || !text.trim()} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{t.home.start}</button>
      </div>
    </form>
  );
}

/** A button that calls a document action and refreshes the page. */
export function ActionButton({ path, body, label, ask, bad, locale, open }: { path: string; body: object; label: string; ask?: string; bad?: boolean; locale: string; open?: boolean }) {
  const t = getDmDictionary(locale);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    if (ask && !sure) { setSure(true); return; }
    setBusy(true);
    try {
      const r = await call<{ id?: string }>(path, body);
      if (open && r.id) { router.push(`/app/docs/${r.id}`); return; }
      router.refresh();
    } catch (e) {
      setError(errorText(t, e as ApiError));
    }
    setBusy(false);
    setSure(false);
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {sure && ask && <span className="text-xs text-amber-200">{ask}</span>}
      {error && <span role="alert" className="text-xs text-red-300">{error}</span>}
      <button type="button" onClick={run} onBlur={() => setSure(false)} disabled={busy} className={`rounded-lg border px-3 py-1.5 text-xs disabled:opacity-50 ${bad ? "border-red-500/40 text-red-300 hover:bg-red-500/10" : "border-white/15 text-slate-200 hover:border-white/35"}`}>{label}</button>
    </span>
  );
}
