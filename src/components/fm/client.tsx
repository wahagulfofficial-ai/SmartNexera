"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Printer } from "lucide-react";
import { inputClass } from "@/components/admin/ui";
import { getBrowserClient } from "@/lib/supabase/browser";
import type { FmDictionary } from "@/lib/fm/i18n";

type Common = FmDictionary["common"];
const button = "inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60";
const ghost = "inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:border-white/35 hover:text-white disabled:opacity-50";

function errorText(error: string | undefined, c: Common, more: Record<string, string> = {}): string {
  if (error && more[error]) return more[error];
  if (error === "rate_limited") return c.limited;
  if (error === "ai_unavailable") return c.aiUnavailable;
  if (error === "inactive") return c.inactive;
  if (error === "forbidden") return c.forbidden;
  return c.failed;
}

async function send(url: string, init: RequestInit): Promise<Record<string, unknown> & { error?: string }> {
  const res = await fetch(url, { method: "POST", ...init });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  return res.ok ? data : { ...data, error: data.error ?? "error" };
}
const json = (body: unknown): RequestInit => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function Problem({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200" role="alert">{children}</p>;
}
function Working({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-2 text-sm text-slate-300" role="status"><Loader2 className="h-4 w-4 shrink-0 animate-spin" /> {children}</p>;
}

/** Sends the form as JSON, then opens the new record. Used by "Generate report" and "Create checklist". */
export function GenerateForm({ url, open, labels, common, children }: { url: string; open: string; labels: { button: string; working: string }; common: Common; children: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(null);
    try {
      const r = await send(url, json(values));
      if (r.error || typeof r.id !== "string") {
        setError(errorText(r.error, common));
        setBusy(false);
      } else router.push(`${open}/${r.id}${r.written === false ? "?noText=1" : ""}`);
    } catch {
      setError(common.failed);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {children}
      {error && <Problem>{error}</Problem>}
      {busy ? <Working>{labels.working}</Working> : <button type="submit" className={button}>{labels.button}</button>}
    </form>
  );
}

/** One button that starts AI work on the server and reloads the page when it is done. */
export function RunButton({ url, label, common }: { url: string; label: string; common: Common }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    setBusy(true);
    setError(null);
    try {
      const r = await send(url, {});
      if (r.error) setError(errorText(r.error, common));
      else router.refresh();
    } catch {
      setError(common.failed);
    }
    setBusy(false);
  }
  return (
    <div className="space-y-2">
      {busy ? <Working>{common.working}</Working> : <button type="button" onClick={run} className={button}>{label}</button>}
      {error && <Problem>{error}</Problem>}
    </div>
  );
}

export function PrintButton({ label }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className={ghost}><Printer className="h-4 w-4" /> {label}</button>;
}

/** Photos from a phone are large; 2000 px is enough to read text in them. */
async function shrink(file: File, max: number, type: "image/jpeg" | "image/png"): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    if (type === "image/jpeg") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((done) => canvas.toBlob(done, type, 0.88));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const MAX_BYTES = 25 * 1024 * 1024;

export function UploadForm({ labels, common, openAfter = true, children }: { labels: FmDictionary["documents"]; common: Common; openAfter?: boolean; children?: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const { file: picked, ...values } = Object.fromEntries(new FormData(form));
    if (!(picked instanceof File) || !picked.size) return;
    setBusy(true);
    setError(null);
    try {
      let file: Blob = picked;
      let name = picked.name;
      if (picked.type.startsWith("image/") || /\.(heic|heif)$/i.test(name)) {
        const small = await shrink(picked, 2000, "image/jpeg");
        if (!small) return setError(labels.errors.unreadable);
        file = small;
        name = `${name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;
      }
      if (file.size > MAX_BYTES) return setError(labels.errors.too_large);
      const supabase = getBrowserClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setError(common.failed);
      const key = name.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "").slice(-120) || "file";
      const path = `${data.user.id}/uploads/${crypto.randomUUID()}/${key}`;
      const { error: upError } = await supabase.storage.from("assistant-files").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (upError) return setError(common.failed);
      const r = await send("/api/workspace/fm/documents", json({ ...values, path, name }));
      if (r.error || typeof r.id !== "string") return setError(errorText(r.error, common, labels.errors));
      form.reset();
      if (openAfter) router.push(`/app/fm/documents/${r.id}`);
      else router.refresh();
    } catch {
      setError(common.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">{labels.file}</span>
        <input type="file" name="file" required disabled={busy} className="block w-full text-sm text-slate-300 file:me-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-white" />
      </label>
      {children}
      {error && <Problem>{error}</Problem>}
      {busy ? <Working>{labels.uploading}</Working> : <button type="submit" className={button}>{labels.upload}</button>}
    </form>
  );
}

type ImportAnswer = { added: number; updated: number; problems: { row: number; reason: keyof FmDictionary["maintenance"]["reasons"]; value: string }[]; problemCount: number; unmatched: string[] };

/** `labels` holds only text; the few sentences with numbers are built here from the locale. */
export function ImportForm({ labels, errors, common, kinds, t }: {
  labels: { importAs: string; importButton: string; importUnmatched: string; reasons: FmDictionary["maintenance"]["reasons"] };
  errors: Record<string, string>;
  common: Common;
  kinds: { ppm: string; cm: string };
  /** Sentences with {a} and {b} for the numbers. */
  t: { done: string; problems: string; missing: string; row: string };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<ImportAnswer | null>(null);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    setAnswer(null);
    try {
      const r = await send("/api/workspace/fm/import", { body: new FormData(form) });
      if (r.error === "missing_column") setError(t.missing.replace("{a}", String(r.column)));
      else if (r.error) setError(errorText(r.error, common, errors));
      else {
        setAnswer(r as unknown as ImportAnswer);
        form.reset();
        router.refresh();
      }
    } catch {
      setError(common.failed);
    }
    setBusy(false);
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="file" name="file" required accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} className="block w-full text-sm text-slate-300 file:me-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-white" />
      <label className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
        {labels.importAs}
        <select name="kind" defaultValue="" className={`${inputClass} !w-auto`}>
          <option value="">—</option>
          <option value="ppm">{kinds.ppm}</option>
          <option value="cm">{kinds.cm}</option>
        </select>
      </label>
      {error && <Problem>{error}</Problem>}
      {answer && (
        <div className="space-y-2 rounded-lg border border-white/10 bg-white/5 p-3 text-sm" role="status">
          <p className="text-emerald-300">{t.done.replace("{a}", String(answer.added)).replace("{b}", String(answer.updated))}</p>
          {answer.unmatched.length > 0 && <p className="text-amber-200">{labels.importUnmatched} {answer.unmatched.join(", ")}</p>}
          {answer.problemCount > 0 && (
            <div className="text-amber-200">
              <p>{t.problems.replace("{a}", String(answer.problemCount))}</p>
              <ul className="mt-1 max-h-40 list-disc overflow-y-auto ps-5 text-xs">
                {answer.problems.map((p, i) => (
                  <li key={i}>{p.row > 0 && `${t.row.replace("{a}", String(p.row))}: `}{labels.reasons[p.reason]}{p.value && ` (${p.value})`}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {busy ? <Working>{common.working}</Working> : <button type="submit" className={button}>{labels.importButton}</button>}
    </form>
  );
}

/** A logo as a small PNG kept in a hidden field, so it is saved with the rest of the form. */
export function LogoField({ name, label, hint, removeLabel, initial, failed }: { name: string; label: string; hint: string; removeLabel: string; initial: string | null; failed: string }) {
  const [value, setValue] = useState(initial ?? "");
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setError(false);
    for (const size of [480, 320, 200]) {
      const blob = await shrink(file, size, "image/png");
      if (!blob) break;
      const url = await new Promise<string>((done) => {
        const r = new FileReader();
        r.onload = () => done(String(r.result));
        r.readAsDataURL(blob);
      });
      if (url.length <= 400_000) return setValue(url);
    }
    setError(true);
  }
  return (
    <div>
      <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
      <input type="hidden" name={name} value={value} />
      {/* A data URL needs no image optimization. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value && <img src={value} alt={label} className="mb-2 max-h-16 rounded bg-white p-1.5" />}
      <input ref={input} type="file" accept="image/*" aria-label={label} onChange={(e) => void pick(e.target.files?.[0])} className="block w-full text-sm text-slate-300 file:me-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-sm file:text-white" />
      <span className="mt-1 block text-xs text-slate-500">{hint}</span>
      {value && <button type="button" onClick={() => { setValue(""); if (input.current) input.current.value = ""; }} className="mt-1 text-xs text-red-300 hover:underline">{removeLabel}</button>}
      {error && <Problem>{failed}</Problem>}
    </div>
  );
}
