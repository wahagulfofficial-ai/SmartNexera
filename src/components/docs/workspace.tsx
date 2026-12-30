"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, Check, CircleCheck, Download, FileStack, LoaderCircle, MoreHorizontal, Redo2, SendHorizontal, Sparkles, Star, Undo2, X,
} from "lucide-react";
import { exportsFor, sizeLabel } from "@/lib/docmaster/formats";
import { errorText, getDmDictionary, type DmDictionary } from "@/lib/docmaster/i18n";
import type { DocState, Message, Quality, Step } from "@/lib/docmaster/types";
import { call, type ApiError } from "./api";
import { Changes } from "./changes";
import { dates } from "./ui";
import { Viewer } from "./viewer";

type Tab = "details" | "document" | "chat";
type Other = { id: string; title: string; ext: string };

const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:border-white/35 hover:text-white disabled:opacity-40";
const main = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50";

/** The address answers with a download, so the page stays where it is. */
function getFile(id: string, version: number, as: string) {
  const a = document.createElement("a");
  a.href = `/api/workspace/docs/${id}/file?v=${version}&as=${as}`;
  a.click();
}

export function DocWorkspace({ initial, others, locale, timeZone, ask, withIds }: { initial: DocState; others: Other[]; locale: string; timeZone: string; ask?: string; withIds: string[] }) {
  const t = getDmDictionary(locale);
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [look, setLook] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>(initial.current ? "document" : "chat");
  const [text, setText] = useState(ask ?? "");
  const [using, setUsing] = useState<string[]>(withIds);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wanted = useRef<{ as: string; version: number } | null>(null);
  const base = `/${s.id}`;
  const version = look ?? s.current;

  const load = useCallback(async (v?: number | null) => {
    const r = await fetch(`/api/workspace/docs/${initial.id}${v ? `?v=${v}` : ""}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return null;
    const d = (await r.json()) as DocState;
    setS(d);
    return d;
  }, [initial.id]);

  /** Hands over the file someone asked for once it is ready, or says why it isn't. */
  const settle = useCallback((d: DocState | null | undefined) => {
    const w = wanted.current;
    if (!w || !d || d.job) return;
    wanted.current = null;
    setWaiting(null);
    if (d.view?.exports.includes(w.as)) getFile(d.id, w.version, w.as);
    else setNote({ bad: true, text: errorText(t, { error: d.lastError?.code, message: d.lastError?.message }) });
  }, [t]);

  // While something is running, ask how it is going. Slower the longer it takes.
  const jobId = s.job?.id;
  useEffect(() => {
    if (!jobId) return;
    let timer: ReturnType<typeof setTimeout>;
    let n = 0;
    const before = s.current;
    const tick = async () => {
      const d = await load(look);
      if (d && !d.job) {
        settle(d);
        // Show the new version as soon as it is there.
        if (d.current !== before) { setLook(null); setTab("document"); if (look) void load(); }
        return;
      }
      timer = setTimeout(tick, Math.min(1500 + n++ * 250, 5000));
    };
    timer = setTimeout(tick, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const act = useCallback(async <T,>(body: object, after?: (r: T) => void) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await call<T>(base, body);
      after?.(r);
      return true;
    } catch (e) {
      wanted.current = null;
      setWaiting(null);
      setNote({ bad: true, text: errorText(t, e as ApiError) });
      return false;
    } finally {
      setBusy(false);
      settle(await load(look));
    }
  }, [base, load, look, settle, t]);

  async function download(as: string) {
    const own = s.versions.find((v) => v.number === version)?.ext;
    if (as === own || s.view?.exports.includes(as)) { getFile(s.id, version, as); return; }
    // A download in another format is made first, then fetched.
    wanted.current = { as, version };
    setWaiting(as);
    await act({ action: "export", version, format: as });
  }
  const show = (n: number) => { setLook(n === s.current ? null : n); void load(n); setTab("document"); };
  async function send(value = text) {
    const q = value.trim();
    if (!q || busy || s.job) return;
    if (await act({ action: "chat", text: q, version: s.current ? version : null, with: using })) { setText(""); setTab("chat"); }
  }

  const locked = busy || Boolean(s.job) || !s.canWrite;
  const now = s.versions.find((v) => v.number === s.current);
  const redo = s.versions.filter((v) => v.basedOn === s.current).sort((a, b) => b.number - a.number)[0];
  const failedOpen = !s.current && !s.job && s.lastError && s.origin === "uploaded";

  return (
    <div className="-mx-4 -mb-4 flex flex-col first:-mt-4 sm:-mx-8 sm:-mb-8 sm:first:-mt-8 lg:h-[calc(100vh-6.25rem)] lg:first:h-screen">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-navy-800/60 px-3 py-2">
        <Link href="/app/docs/all" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={t.doc.back} title={t.doc.back}><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /></Link>
        <h1 dir="auto" className="min-w-0 flex-1 basis-40 truncate text-sm font-semibold sm:text-base">{s.title}<span className="ms-2 rounded bg-white/10 px-1.5 py-0.5 text-xs font-normal uppercase text-slate-300">{s.current ? s.ext : t.list.draft}</span></h1>
        <button type="button" className={btn} disabled={locked || !now?.basedOn} onClick={() => act({ action: "goto", version: now!.basedOn }, () => setLook(null))} aria-label={t.doc.undo} title={t.doc.undo}><Undo2 className="h-4 w-4 rtl:-scale-x-100" /></button>
        <button type="button" className={btn} disabled={locked || !redo} onClick={() => act({ action: "goto", version: redo!.number }, () => setLook(null))} aria-label={t.doc.redo} title={t.doc.redo}><Redo2 className="h-4 w-4 rtl:-scale-x-100" /></button>
        <button type="button" className={btn} onClick={() => act({ action: "favourite", on: !s.favourite })} aria-pressed={s.favourite} aria-label={s.favourite ? t.doc.unfavourite : t.doc.favourite} title={s.favourite ? t.doc.unfavourite : t.doc.favourite}><Star className={`h-4 w-4 ${s.favourite ? "fill-amber-300 text-amber-300" : ""}`} /></button>
        <More s={s} t={t} locked={locked} act={act} version={version} saved={() => setNote({ bad: false, text: t.doc.saved })} router={router} />
        {s.current > 0 && (
          <Menu label={<><Download className="h-4 w-4" /> {waiting ? t.doc.preparing : t.doc.download}</>} className={main} disabled={Boolean(waiting)}>
            {[s.versions.find((v) => v.number === version)?.ext ?? s.ext, ...(s.canWrite ? exportsFor(s.versions.find((v) => v.number === version)?.ext ?? s.ext) : [])].map((x) => (
              <MenuItem key={x} onClick={() => void download(x)}>{t.doc.as(x)}</MenuItem>
            ))}
          </Menu>
        )}
      </header>

      <div role="tablist" className="grid grid-cols-3 border-b border-white/10 text-sm lg:hidden">
        {(["details", "document", "chat"] as const).map((x) => (
          <button key={x} role="tab" aria-selected={tab === x} type="button" onClick={(e) => { setTab(x); e.currentTarget.parentElement?.parentElement?.scrollIntoView({ block: "start" }); }} className={`py-2.5 ${tab === x ? "border-b-2 border-cyan font-semibold text-white" : "text-slate-400"}`}>{x === "details" ? t.doc.files : x === "document" ? t.doc.document : t.doc.chat}</button>
        ))}
      </div>

      {note && (
        <p role={note.bad ? "alert" : "status"} className={`flex items-start justify-between gap-3 px-4 py-2 text-sm ${note.bad ? "bg-red-500/15 text-red-200" : "bg-emerald-500/15 text-emerald-200"}`}>
          {note.text}<button type="button" onClick={() => setNote(null)} aria-label="×"><X className="h-4 w-4" /></button>
        </p>
      )}
      {look && look !== s.current && (
        <p className="flex flex-wrap items-center gap-3 bg-cyan/10 px-4 py-2 text-sm text-cyan">
          <span className="min-w-0 flex-1 basis-52">{t.doc.viewing(look)}</span>
          <button type="button" disabled={locked} className="font-semibold underline underline-offset-4 disabled:opacity-50" onClick={() => act({ action: "goto", version: look }, () => setLook(null))}>{t.doc.use}</button>
          <button type="button" className="underline underline-offset-4" onClick={() => show(s.current)}>{t.doc.latest}</button>
        </p>
      )}

      <div className="min-h-0 flex-1 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)_22rem] xl:grid-cols-[18rem_minmax(0,1fr)_25rem]">
        <aside className={`min-h-0 space-y-6 overflow-y-auto border-white/10 p-4 lg:block lg:border-e ${tab === "details" ? "" : "hidden"}`}>
          <Details s={s} t={t} when={dates(locale, timeZone)} version={version} show={show} />
        </aside>

        <section className={`min-h-0 lg:block ${tab === "document" ? "" : "hidden"} h-[calc(100dvh-10.5rem)] lg:h-auto`} aria-label={t.doc.document}>
          {s.current > 0 && s.view ? (
            s.ext === "zip" || s.versions.find((v) => v.number === version)?.ext === "zip"
              ? <Centre>{t.doc.noPreview}</Centre>
              : <Viewer key={s.id} src={`/api/workspace/docs/${s.id}/file?preview=1&v=${s.view.number}`} t={t} />
          ) : failedOpen ? (
            <Centre>
              <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-amber-300" />
              <span className="mb-1 block font-semibold text-white">{t.doc.failedTitle}</span>
              <span className="mb-4 block">{errorText(t, { error: s.lastError!.code, message: s.lastError!.message })}</span>
              <Link href="/app/docs#upload" className={main}>{t.doc.retry}</Link>
            </Centre>
          ) : s.job ? <Centre><LoaderCircle className="mx-auto mb-3 h-8 w-8 animate-spin text-cyan" />{s.job.kind === "analyze" ? t.chat.analyze : s.job.kind === "plan" ? t.chat.thinking : t.chat.execute}</Centre>
            : <Centre><Sparkles className="mx-auto mb-3 h-8 w-8 text-cyan" />{t.doc.blank}</Centre>}
        </section>

        <aside className={`min-h-0 flex-col border-white/10 lg:flex lg:border-s ${tab === "chat" ? "flex" : "hidden"} h-[calc(100dvh-10.5rem)] lg:h-auto`} aria-label={t.doc.chat}>
          <Chat s={s} t={t} text={text} setText={setText} send={send} locked={locked} act={act} show={show} others={others} using={using} setUsing={setUsing} disabled={Boolean(failedOpen)} open={tab === "chat"} />
        </aside>
      </div>
    </div>
  );
}

const Centre = ({ children }: { children: React.ReactNode }) => <div className="flex h-full min-h-60 items-center justify-center p-6 text-center text-sm text-slate-400"><div className="max-w-sm">{children}</div></div>;

/* ----------------------------------- Menus ----------------------------------- */

function Menu({ label, children, className = btn, disabled, title }: { label: React.ReactNode; children: React.ReactNode; className?: string; disabled?: boolean; title?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!(e instanceof KeyboardEvent) ? !ref.current?.contains(e.target as Node) : e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" className={className} disabled={disabled} aria-expanded={open} aria-haspopup="menu" aria-label={title} title={title} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div role="menu" onClick={() => setOpen(false)} className="absolute end-0 top-full z-30 mt-1 max-h-80 min-w-52 overflow-auto rounded-xl border border-white/15 bg-navy-800 p-1 shadow-xl shadow-black/50">{children}</div>}
    </div>
  );
}
const MenuItem = ({ children, onClick, bad }: { children: React.ReactNode; onClick: () => void; bad?: boolean }) => (
  <button type="button" role="menuitem" onClick={onClick} className={`block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-white/10 ${bad ? "text-red-300" : "text-slate-200"}`}>{children}</button>
);

type Act = <T>(body: object, after?: (r: T) => void) => Promise<boolean>;

function More({ s, t, locked, act, version, saved, router }: { s: DocState; t: DmDictionary; locked: boolean; act: Act; version: number; saved: () => void; router: ReturnType<typeof useRouter> }) {
  const [form, setForm] = useState<"rename" | "template" | "trash" | null>(null);
  const [name, setName] = useState(s.title);
  return (
    <>
      <Menu title={t.doc.more} label={<MoreHorizontal className="h-4 w-4" />}>
        {!locked && <MenuItem onClick={() => { setName(s.title); setForm("rename"); }}>{t.doc.rename}</MenuItem>}
        {!locked && s.mine && <MenuItem onClick={() => void act({ action: "share", team: s.visibility === "private" })}>{s.visibility === "private" ? t.doc.share : t.doc.unshare}</MenuItem>}
        {!locked && s.current > 0 && <MenuItem onClick={() => void act<{ id: string }>({ action: "duplicate", version }, (r) => router.push(`/app/docs/${r.id}`))}>{t.doc.copy}</MenuItem>}
        {!locked && s.current > 0 && s.ext !== "zip" && <MenuItem onClick={() => { setName(s.title.slice(0, 120)); setForm("template"); }}>{t.doc.saveTemplate}</MenuItem>}
        {version > 1 && <Link role="menuitem" href={`/app/docs/compare?a=${s.id}:${s.versions.find((v) => v.number === version)?.basedOn ?? version - 1}&b=${s.id}:${version}`} className="block rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10">{t.doc.compareWith}</Link>}
        {s.mine && <MenuItem bad onClick={() => setForm("trash")}>{t.doc.trash}</MenuItem>}
      </Menu>
      {form && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={form === "rename" ? t.doc.rename : form === "template" ? t.doc.saveTemplate : t.doc.trash} onKeyDown={(e) => e.key === "Escape" && setForm(null)}>
          <form
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-navy-800 p-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = form === "trash" ? await act({ action: "trash" }, () => router.push("/app/docs/all")) : form === "rename" ? await act({ action: "rename", title: name }) : await act({ action: "template", version, name });
              setForm(null);
              if (ok && form === "template") saved();
            }}
          >
            <p className="mb-3 font-semibold">{form === "rename" ? t.doc.rename : form === "template" ? t.doc.templateName : t.doc.trashAsk}</p>
            {form !== "trash" && <input autoFocus dir="auto" required maxLength={form === "rename" ? 160 : 120} value={name} onChange={(e) => setName(e.target.value)} aria-label={t.doc.templateName} className="mb-4 w-full rounded-lg border border-white/10 bg-navy px-3 py-2 text-sm" />}
            <div className="flex justify-end gap-2">
              <button type="button" className={btn} onClick={() => setForm(null)}><X className="h-4 w-4" aria-label="×" /></button>
              <button type="submit" autoFocus={form === "trash"} className={form === "trash" ? `${btn} !border-red-500/50 text-red-300` : main}>{form === "trash" ? t.doc.trash : <Check className="h-4 w-4" aria-label="OK" />}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- Details ---------------------------------- */

const Head = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{children}</h2>;

function Details({ s, t, when, version, show }: { s: DocState; t: DmDictionary; when: Intl.DateTimeFormat; version: number; show: (n: number) => void }) {
  const v = s.view;
  const warnings = [...new Set([...(v?.warnings ?? []), ...(v?.problems ?? [])])];
  return (
    <>
      {v && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
          {([[t.doc.type, t.types[v.type] ?? v.type], [t.doc.language, t.languages[v.language] ?? "-"], [t.doc.words, v.words.toLocaleString("en-US")], [t.doc.pages, v.pages ?? null]] as const).filter(([, x]) => x !== null).map(([k, x]) => <div key={k} className="contents"><dt className="text-slate-400">{k}</dt><dd>{x}</dd></div>)}
        </dl>
      )}
      {warnings.length > 0 && !v?.quality && (
        <div>
          <Head>{t.doc.warnings}</Head>
          <ul className="space-y-2">{warnings.map((w, i) => <li key={i} dir="auto" className="flex gap-2 text-sm text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{w}</li>)}</ul>
        </div>
      )}
      {v?.scan && v.scan.uncertain.length > 0 && (
        <div>
          <Head>{t.quality.ocr(v.scan.confidence)}</Head>
          <ul className="flex flex-wrap gap-1.5">{v.scan.uncertain.map((u, i) => <li key={i} title={`${u.confidence}% · ${t.doc.page} ${u.page}`} className="rounded border border-amber-500/40 px-1.5 py-0.5 text-xs text-amber-200">{u.text} <span className="text-slate-400">{Math.round(u.confidence)}%</span></li>)}</ul>
        </div>
      )}
      {v?.quality && <Report q={v.quality} t={t} />}
      <div>
        <Head>{t.doc.versions}</Head>
        <ol className="space-y-1">
          {s.versions.map((x) => (
            <li key={x.number}>
              <button type="button" onClick={() => show(x.number)} aria-current={x.number === version ? "true" : undefined} className={`w-full rounded-lg border px-3 py-2 text-start text-sm ${x.number === version ? "border-cyan/50 bg-cyan/10" : "border-white/10 hover:border-white/30"}`}>
                <span className="flex items-center justify-between gap-2 font-medium">{t.doc.version(x.number)}<span className="text-xs font-normal text-slate-400">{x.number === s.current ? `${t.doc.current} · ` : ""}<span className="uppercase">{x.ext}</span></span></span>
                <span dir="auto" className="mt-0.5 line-clamp-2 block text-xs text-slate-300">{x.number === 1 && x.summary === "Original" ? t.doc.original : x.summary}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{when.format(new Date(x.createdAt))} · {sizeLabel(x.size)}{x.by ? ` · ${x.by}` : ""}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {v && v.files.length > 0 && <div><Head>{t.doc.archive}</Head><ul className="space-y-1 text-sm">{v.files.map((f) => <li key={f.id} dir="auto" className="break-words">{f.name}</li>)}</ul></div>}
      {v && v.sections.length > 0 && <div><Head>{t.doc.sections}</Head><ul className="space-y-1 text-sm text-slate-300">{v.sections.map((x) => <li key={x.id} dir="auto" className="truncate" style={{ paddingInlineStart: `${(x.level - 1) * 12}px` }}>{x.text}</li>)}</ul></div>}
    </>
  );
}

function Report({ q, t }: { q: Quality; t: DmDictionary }) {
  return (
    <div>
      <Head>{t.doc.check}</Head>
      <p className={`mb-2 flex items-center gap-2 text-sm font-medium ${q.result === "good" ? "text-emerald-300" : "text-amber-200"}`}>{q.result === "good" ? <CircleCheck className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}{q.result === "good" ? t.quality.good : t.quality.check}</p>
      <ul className="space-y-1.5">
        {q.checks.map((c, i) => <li key={i} dir="auto" className={`flex gap-2 text-sm ${c.result === "ok" ? "text-slate-300" : "text-amber-200"}`}>{c.result === "ok" ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}<span className="min-w-0 break-words">{c.detail}</span></li>)}
      </ul>
      {q.calculations.map((c, i) => (
        <details key={i} className="mt-3 rounded-lg border border-white/10 px-3 py-2 text-sm">
          <summary className="cursor-pointer">{t.quality.calculation}</summary>
          <dl className="mt-2 grid grid-cols-2 gap-1">{Object.entries(c).filter(([k]) => t.calc[k]).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-400">{t.calc[k]}</dt><dd className="break-words text-end tabular-nums">{Array.isArray(v) ? v.join(" + ") : v}</dd></div>)}</dl>
        </details>
      ))}
      {q.changes && !q.changes.same && <details className="mt-3 rounded-lg border border-white/10 px-3 py-2 text-sm"><summary className="cursor-pointer">{t.quality.changes}</summary><div className="mt-2"><Changes c={q.changes} t={t} /></div></details>}
    </div>
  );
}

/* ------------------------------------ Chat ------------------------------------ */

function suggestions(s: DocState, t: DmDictionary): string[] {
  const x = t.suggest;
  if (!s.current) return [x.invoice, x.report, x.contract];
  const lang = s.view?.language === "ar" ? x.en : x.ar;
  if (["xlsx", "xls", "csv", "ods"].includes(s.ext)) return [x.sums, x.dupes, x.chart, x.summary];
  if (s.ext === "pdf") return [x.word, x.tables, x.summary];
  if (["png", "jpg", "jpeg", "webp", "tiff", "tif"].includes(s.ext)) return [x.word, x.summary];
  if (s.ext === "zip") return [x.summary, x.tables];
  if (["pptx", "ppt", "odp"].includes(s.ext)) return [x.fix, lang, x.pdf];
  return [["invoice", "quotation", "boq", "purchase_order"].includes(s.view?.type ?? "") ? x.sums : x.pro, x.fix, lang, x.logo, x.pdf];
}

function Chat({ s, t, text, setText, send, locked, act, show, others, using, setUsing, disabled, open }: {
  /** On phones the chat is a tab, and starts at the newest message when it opens. */
  open: boolean;
  s: DocState; t: DmDictionary; text: string; setText: (v: string) => void; send: (v?: string) => Promise<void>; locked: boolean; act: Act; show: (n: number) => void; others: Other[]; using: string[]; setUsing: (v: string[]) => void; disabled: boolean;
}) {
  const end = useRef<HTMLDivElement>(null);
  const count = s.messages.length;
  useEffect(() => { const box = end.current?.parentElement; box?.scrollTo({ top: box.scrollHeight }); }, [count, s.job?.id, open]);
  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {count === 0 && <p className="text-sm text-slate-400">{t.chat.empty}</p>}
        {s.messages.map((m) => <Bubble key={m.id} m={m} t={t} locked={locked} act={act} show={show} />)}
        {s.job && <p className="flex items-center gap-2 text-sm text-cyan"><LoaderCircle className="h-4 w-4 animate-spin" />{s.job.kind === "analyze" ? t.chat.analyze : s.job.kind === "plan" ? t.chat.thinking : t.chat.execute}…</p>}
        <div ref={end} />
      </div>
      <div className="border-t border-white/10 p-3">
        {!s.job && !text && s.canWrite && !disabled && (
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1" aria-label={t.chat.suggestions}>
            {suggestions(s, t).map((x) => <button key={x} type="button" onClick={() => setText(x)} className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan/50 hover:text-cyan">{x}</button>)}
          </div>
        )}
        <details className="mb-2 text-sm" open={using.length > 0}>
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-slate-400 hover:text-white"><FileStack className="h-3.5 w-3.5" />{t.chat.with}{using.length > 0 && ` (${using.length})`}</summary>
          {others.length === 0 ? <p className="mt-2 text-xs text-slate-500">{t.chat.withNone}</p> : (
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
              {others.map((o) => <li key={o.id}><label className="flex items-center gap-2"><input type="checkbox" checked={using.includes(o.id)} disabled={!using.includes(o.id) && using.length >= 9} onChange={(e) => setUsing(e.target.checked ? [...using, o.id] : using.filter((x) => x !== o.id))} /><span dir="auto" className="min-w-0 truncate">{o.title}</span><span className="text-xs uppercase text-slate-500">{o.ext}</span></label></li>)}
            </ul>
          )}
        </details>
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2">
          <textarea dir="auto" rows={3} maxLength={8000} value={text} disabled={disabled || !s.canWrite} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} placeholder={t.chat.placeholder} aria-label={t.chat.placeholder} className="min-h-0 flex-1 resize-none rounded-xl border border-white/15 bg-navy px-3 py-2 text-sm placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none disabled:opacity-50" />
          <button type="submit" disabled={locked || disabled || !text.trim()} className={`${main} h-11 w-11 !px-0`} aria-label={t.chat.send} title={t.chat.send}><SendHorizontal className="h-4 w-4 rtl:-scale-x-100" /></button>
        </form>
        {s.view?.type === "contract" && <p className="mt-2 text-xs text-slate-500">{t.chat.legal}</p>}
      </div>
    </>
  );
}

/** Message text with links to documents this site made. Everything else is plain text. */
function Words({ text }: { text: string }) {
  return <>{text.split(/(\[[^\]\n]{1,200}\]\(\/app\/docs\/[0-9a-f-]{36}\))/).map((part, i) => {
    const m = /^\[(.+)\]\((\/app\/docs\/[0-9a-f-]{36})\)$/.exec(part);
    return m ? <Link key={i} href={m[2]} className="font-semibold text-cyan underline underline-offset-4">{m[1]}</Link> : part;
  })}</>;
}

function Bubble({ m, t, locked, act, show }: { m: Message; t: DmDictionary; locked: boolean; act: Act; show: (n: number) => void }) {
  const [checked, setChecked] = useState(false);
  const figures = [...new Set(m.plan?.steps.flatMap((x) => x.new_figures ?? []) ?? [])];
  const open = m.planStatus === "proposed" || m.planStatus === "failed";
  const mine = m.role === "user";
  return (
    <div className={mine ? "ms-8 rounded-2xl rounded-ee-sm bg-brand/25 px-3.5 py-2.5 text-sm" : "me-2 rounded-2xl rounded-es-sm border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm"}>
      <p dir="auto" className="whitespace-pre-wrap break-words"><Words text={m.content} /></p>
      {m.version && <button type="button" onClick={() => show(m.version!)} className="mt-2 text-xs font-semibold text-cyan underline underline-offset-4">{t.doc.version(m.version)}</button>}
      {m.plan && (
        <div className={`mt-3 rounded-xl border p-3 ${open ? "border-cyan/40" : "border-white/10"}`}>
          <p className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">{t.chat.planTitle}{m.planStatus !== "proposed" && <span className="normal-case tracking-normal">{t.chat[m.planStatus as "running" | "done" | "failed" | "rejected" | "replaced"]}</span>}</p>
          <ol className="space-y-2">{m.plan.steps.map((x, i) => <StepRow key={i} step={x} n={i + 1} t={t} />)}</ol>
          {open && figures.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-amber-200">
              <p>{t.chat.figures} <strong dir="ltr">{figures.join(", ")}</strong></p>
              <label className="mt-2 flex items-start gap-2"><input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} />{t.chat.confirm}</label>
            </div>
          )}
          {open && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={main} disabled={locked || (figures.length > 0 && !checked)} onClick={() => act({ action: "approve", messageId: m.id, figuresChecked: checked })}>{m.planStatus === "failed" ? t.chat.again : t.chat.approve}</button>
              {m.planStatus === "proposed" && <button type="button" className={btn} disabled={locked} onClick={() => act({ action: "reject", messageId: m.id })}>{t.chat.reject}</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** What a step will really do: its reason in words, and its exact content on request. */
function StepRow({ step, n, t }: { step: Step; n: number; t: DmDictionary }) {
  const a = step.args;
  const swap = step.op === "replace_text";
  const rest = Object.entries(a).filter(([k, v]) => v !== null && v !== "" && k !== "new_file" && !(swap && ["find", "new"].includes(k)));
  return (
    <li className="flex gap-2">
      <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs">{n}</span>
      <div className="min-w-0 flex-1">
        <p dir="auto" className="break-words">{step.why || step.op.replaceAll("_", " ")}</p>
        {swap && <p dir="auto" className="mt-1 break-words text-xs text-slate-300"><del>{String(a.find)}</del> → <strong>{String(a.new)}</strong></p>}
        {rest.length > 0 && !swap && <details className="mt-1 text-xs text-slate-400"><summary className="cursor-pointer">{t.chat.details}</summary><pre dir="ltr" className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-black/30 p-2 font-mono">{rest.map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v, null, 1)}`).join("\n")}</pre></details>}
      </div>
    </li>
  );
}
