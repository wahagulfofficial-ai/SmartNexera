"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle } from "lucide-react";
import { SUPPORTED } from "@/lib/docmaster/formats";
import { errorText, getDmDictionary } from "@/lib/docmaster/i18n";
import { supported, uploadFile, type ApiError } from "./api";

type Row = { name: string; share: number; error?: string; id?: string };

/** One or many files. `ask` is put in the assistant's box once the first file is open. */
export function Upload({ locale, maxMb, ask, disabled }: { locale: string; maxMb: number; ask?: string; disabled?: boolean }) {
  const t = getDmDictionary(locale);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [over, setOver] = useState(false);
  const busy = rows.some((r) => !r.error && !r.id);

  async function take(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, 10);
    if (!files.length || busy || disabled) return;
    const next: Row[] = files.map((f) => ({ name: f.name, share: 0, error: !supported(f.name) ? t.upload.unsupported : f.size > maxMb * 1048576 ? t.errors.limit_file_size : undefined }));
    setRows([...next]);
    const set = (i: number, patch: Partial<Row>) => {
      next[i] = { ...next[i], ...patch };
      setRows([...next]);
    };
    // One after the other: a phone's connection is shared by all of them anyway.
    for (const [i, f] of files.entries()) {
      if (next[i].error) continue;
      try {
        set(i, { id: await uploadFile(f, (share) => set(i, { share })) });
      } catch (e) {
        set(i, { error: errorText(t, e as ApiError) });
      }
    }
    const ids = next.map((r) => r.id).filter(Boolean) as string[];
    if (ids.length && (ids.length === files.length || ids.length > 1)) {
      const q = new URLSearchParams();
      if (ask) q.set("ask", ask);
      if (ids.length > 1) q.set("with", ids.slice(1).join(","));
      router.push(`/app/docs/${ids[0]}${q.size ? `?${q}` : ""}`);
    }
  }

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}
        className={`rounded-2xl border border-dashed p-6 text-center transition ${over ? "border-cyan bg-cyan/5" : "border-white/20 bg-white/[0.03]"}`}
      >
        <FileUp className="mx-auto mb-3 h-8 w-8 text-cyan" aria-hidden />
        <p className="mb-3 text-sm text-slate-300">{t.upload.drop}</p>
        <button type="button" disabled={busy || disabled} onClick={() => input.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
          {busy && <LoaderCircle className="h-4 w-4 animate-spin" />} {t.upload.choose}
        </button>
        <input ref={input} type="file" multiple hidden accept={SUPPORTED.map((x) => `.${x}`).join(",")} onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
        <p className="mt-3 text-xs text-slate-400">{t.upload.limit(maxMb)}</p>
        <p className="mt-1 text-xs text-slate-500">{t.upload.scan}</p>
      </div>
      {rows.length > 0 && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {rows.map((r, i) => (
            <li key={i} className="rounded-xl border border-white/10 px-3 py-2 text-sm">
              <span className="flex items-center justify-between gap-3">
                <span dir="auto" className="min-w-0 truncate">{r.name}</span>
                <span className={`shrink-0 text-xs ${r.error ? "text-red-300" : "text-slate-400"}`}>{r.error ?? (r.id ? t.upload.reading : `${t.upload.uploading} ${Math.round(r.share * 100)}%`)}</span>
              </span>
              {!r.error && <span className="mt-1.5 block h-1 overflow-hidden rounded bg-brand/25"><span className="block h-full rounded bg-brand transition-all" style={{ width: `${r.share * 100}%` }} /></span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
