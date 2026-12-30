"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, Maximize, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DmDictionary } from "@/lib/docmaster/i18n";

const ICON = "inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40";

/** Shows the page view the engine made from the finished file itself, page by page, with zoom. */
export function Viewer({ src, t, onPages }: { src: string; t: DmDictionary; onPages?: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<{ doc: PDFDocumentProxy; ratios: number[]; src: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(1);
  const report = useRef(onPages);
  useEffect(() => { report.current = onPages; });

  useEffect(() => {
    let gone = false;
    let port: Worker | null = null;
    let task: { destroy: () => Promise<void> } | null = null;
    (async () => {
      try {
        const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const r = await fetch(src);
        if (!r.ok) throw new Error(String(r.status));
        if (gone) return;
        port = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url), { type: "module" });
        const loading = lib.getDocument({ worker: lib.PDFWorker.create({ port }), data: new Uint8Array(await r.arrayBuffer()), wasmUrl: "/pdfjs/wasm/", standardFontDataUrl: "/pdfjs/standard_fonts/" });
        task = loading;
        const doc = await loading.promise;
        const ratios: number[] = [];
        // Page sizes are needed for the scroll height. Very long files use the first pages' size for the rest.
        for (let i = 1; i <= doc.numPages; i++) {
          if (i > 40) { ratios.push(ratios[39]); continue; }
          const v = (await doc.getPage(i)).getViewport({ scale: 1 });
          ratios.push(v.height / v.width);
        }
        if (gone) return;
        setPdf({ doc, ratios, src });
        setPage(1);
        report.current?.(doc.numPages);
      } catch (e) {
        if (!gone) { console.error("[docs] preview", e); setFailed(src); }
      }
    })();
    return () => { gone = true; void (task?.destroy() ?? Promise.resolve()).finally(() => port?.terminate()); };
  }, [src]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const ready = pdf?.src === src ? pdf : null;
  const pages = ready?.doc.numPages ?? 0;
  const w = Math.max(120, Math.min(width - 24, 1000)) * zoom;
  const go = useCallback((n: number) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-page="${n}"]`);
    if (el && box.current) box.current.scrollTo({ top: el.offsetTop - 12, behavior: "smooth" });
  }, []);

  function scrolled() {
    const el = box.current;
    if (!el) return;
    const mid = el.scrollTop + el.clientHeight / 3;
    let at = 1;
    el.querySelectorAll<HTMLElement>("[data-page]").forEach((x) => { if (x.offsetTop <= mid) at = Number(x.dataset.page); });
    setPage(at);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-center gap-1 border-b border-white/10 px-2 py-1 text-sm text-slate-300">
        <label className="flex items-center gap-1.5">
          <span className="sr-only sm:not-sr-only">{t.doc.page}</span>
          <input type="number" min={1} max={pages || 1} value={page} onChange={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= pages) { setPage(n); go(n); } }} className="w-16 rounded-md border border-white/10 bg-navy px-2 py-1 text-center" aria-label={t.doc.page} />
          <span>{t.doc.pageOf(pages)}</span>
        </label>
        <span className="mx-1 h-5 w-px bg-white/10" />
        <button type="button" className={ICON} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} disabled={zoom <= 0.5} aria-label={t.doc.zoomOut} title={t.doc.zoomOut}><ZoomOut className="h-4 w-4" /></button>
        <span className="w-12 text-center text-xs">{Math.round(zoom * 100)}%</span>
        <button type="button" className={ICON} onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} disabled={zoom >= 3} aria-label={t.doc.zoomIn} title={t.doc.zoomIn}><ZoomIn className="h-4 w-4" /></button>
        <button type="button" className={ICON} onClick={() => setZoom(1)} aria-label={t.doc.fit} title={t.doc.fit}><Maximize className="h-4 w-4" /></button>
      </div>
      <div ref={box} onScroll={scrolled} dir="ltr" className="relative min-h-0 flex-1 overflow-auto bg-navy-700/40 p-3">
        {!ready && <div className="flex h-full min-h-40 items-center justify-center text-sm text-slate-400">{failed === src ? t.doc.previewFailed : <LoaderCircle className="h-6 w-6 animate-spin" aria-label={t.doc.preparing} />}</div>}
        {ready && width > 0 && ready.ratios.map((r, i) => <Page key={i} doc={ready.doc} n={i + 1} width={w} height={w * r} root={box} label={`${t.doc.page} ${i + 1}`} />)}
      </div>
    </div>
  );
}

/** Draws a page only while it is near the screen, so long documents stay light on a phone. */
function Page({ doc, n, width, height, root, label }: { doc: PDFDocumentProxy; n: number; width: number; height: number; root: React.RefObject<HTMLDivElement | null>; label: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "800px 0px" });
    o.observe(el);
    return () => o.disconnect();
  }, [root]);
  useEffect(() => {
    const el = holder.current;
    if (!near || !el) return;
    let stop = () => {};
    let gone = false;
    (async () => {
      const page = await doc.getPage(n);
      if (gone) return;
      const base = page.getViewport({ scale: 1 });
      // Phones refuse very large canvases.
      const density = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(12_000_000 / (width * height)));
      const viewport = page.getViewport({ scale: (width / base.width) * density });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = "h-full w-full";
      const task = page.render({ canvas, viewport });
      stop = () => task.cancel();
      await task.promise;
      if (!gone) el.replaceChildren(canvas);
    })().catch(() => {});
    return () => { gone = true; stop(); el.replaceChildren(); };
  }, [near, doc, n, width, height]);
  return <div ref={holder} data-page={n} role="img" aria-label={label} className="mx-auto mb-3 bg-white shadow-lg shadow-black/40" style={{ width, height }} />;
}
