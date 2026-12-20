"use client";

import { useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { CHAT_LANGUAGES, CHAT_STARTERS } from "@/lib/seo/chat-language";

type Msg = { role: "user" | "assistant"; content: string; actions?: string[] };


/** Renders **bold**, headings and bullets from the assistant's Markdown, safely as text. */
function Markdownish({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {text.split("\n").map((line, i) => {
        const h = line.match(/^#{1,4}\s+(.*)/);
        const parts = (h ? h[1] : line.replace(/^\s*[-*]\s+/, "• ")).split(/(\*\*[^*]+\*\*)/g);
        const content = parts.map((p, j) => (p.startsWith("**") && p.endsWith("**") ? <strong key={j}>{p.slice(2, -2)}</strong> : <span key={j}>{p}</span>));
        return h ? <p key={i} className="pt-2 font-semibold text-white">{content}</p> : line.trim() ? <p key={i}>{content}</p> : <div key={i} className="h-1" />;
      })}
    </div>
  );
}

export function SeoChat({ websiteId, websiteName, initial, otherSites = [] }: { websiteId: string; websiteName: string; initial: Msg[]; otherSites?: { id: string; name: string }[] }) {
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [language, setLanguage] = useState("auto");
  const [compareId, setCompareId] = useState("");
  const starters = CHAT_STARTERS[(language in CHAT_STARTERS ? language : "en") as keyof typeof CHAT_STARTERS];
  const rtl = CHAT_LANGUAGES[language]?.rtl;
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setMessages((m) => [...m, { role: "user", content: message }]);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/seo/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ websiteId, message, language, ...(compareId ? { compareWebsiteId: compareId } : {}) }) });
      const j = (await res.json().catch(() => ({}))) as { reply?: string; actions?: string[]; error?: string };
      if (!res.ok || !j.reply) setError(j.error ?? "No answer this time.");
      else setMessages((m) => [...m, { role: "assistant", content: j.reply!, actions: j.actions }]);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  return (
    <div className="flex min-h-[60vh] flex-col rounded-2xl border border-white/10 bg-white/[0.02]">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-2 text-xs text-slate-400">
        <label className="flex items-center gap-2">Reply language
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className="rounded border border-white/10 bg-navy px-2 py-1 text-slate-200">
            {Object.entries(CHAT_LANGUAGES).map(([k, l]) => <option key={k} value={k}>{l.label}</option>)}
          </select>
        </label>
        {otherSites.length > 0 && (
          <label className="flex items-center gap-2">Compare with
            <select value={compareId} onChange={(e) => setCompareId(e.target.value)} className="rounded border border-white/10 bg-navy px-2 py-1 text-slate-200">
              <option value="">No comparison (this website only)</option>
              {otherSites.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
        {compareId && <span className="text-amber-200">Your next questions also read {otherSites.find((o) => o.id === compareId)?.name}&apos;s data, labeled separately, for the comparison only.</span>}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div>
            <p className="mb-3 text-sm text-slate-400">Ask the AI SEO Manager about <strong className="text-white">{websiteName}</strong>. It only uses this website&apos;s data, in any language.</p>
            <div className="flex flex-wrap gap-2" dir={rtl ? "rtl" : "auto"}>
              {starters.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:border-cyan/50 hover:text-white">{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "ms-auto max-w-[85%] rounded-2xl bg-brand/20 px-4 py-2.5 text-sm" : "max-w-[95%] rounded-2xl border border-white/10 bg-navy-800/60 px-4 py-3"} dir="auto">
            {m.role === "user" ? m.content : <Markdownish text={m.content} />}
            {m.actions?.length ? <ul className="mt-2 space-y-1 border-t border-white/10 pt-2 text-xs text-cyan">{m.actions.map((a) => <li key={a}>✓ {a}</li>)}</ul> : null}
          </div>
        ))}
        {busy && <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Analyzing this website&apos;s data…</p>}
        {error && <p className="text-sm text-red-300">{error}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2 border-t border-white/10 p-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          rows={2}
          maxLength={4000}
          dir="auto"
          placeholder="Ask in English, العربية, اردو, हिन्दी…"
          className="min-w-0 flex-1 resize-none rounded-lg border border-white/10 bg-navy px-3 py-2 text-sm focus:border-cyan/50 focus:outline-none"
        />
        <button type="submit" disabled={busy || !input.trim()} className="self-end rounded-lg bg-brand p-3 hover:bg-brand-600 disabled:opacity-50" aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}
