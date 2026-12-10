"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, Loader2, MessageCircle, Send, X } from "lucide-react";
import { WhatsAppIcon } from "../ui/whatsapp-icon";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import type { Locale } from "@/lib/i18n/config";

type Msg = { role: "user" | "assistant"; content: string; error?: boolean };

const STORAGE_KEY = "sn-chat-v1";

function newSessionId() {
  const arr = new Uint8Array(12);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Render text with clickable links (http/https only). */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="break-all text-cyan underline">
            {p.includes("wa.me") ? "WhatsApp" : p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function ChatWidget({ locale, t, whatsappHref }: { locale: Locale; t: Dictionary["chat"]; whatsappHref: string }) {
  const [initial] = useState(() => {
    if (typeof window === "undefined") return { sessionId: "", conversationId: null as string | null, messages: [] as Msg[] };
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
      if (saved?.sessionId) return { sessionId: String(saved.sessionId), conversationId: saved.conversationId ?? null, messages: (saved.messages ?? []) as Msg[] };
    } catch {}
    return { sessionId: newSessionId(), conversationId: null, messages: [] as Msg[] };
  });
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>(initial.messages);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const sessionId = initial.sessionId;
  const [conversationId, setConversationId] = useState<string | null>(initial.conversationId);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!sessionId) return;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ sessionId, conversationId, messages: messages.slice(-30) }));
  }, [sessionId, conversationId, messages]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function send(text: string) {
    const content = text.trim().slice(0, 2000);
    if (!content || loading) return;
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          conversationId,
          locale,
          pageUrl: window.location.pathname,
          messages: next.filter((m) => !m.error).slice(-20).map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.conversationId) setConversationId(data.conversationId);
      if (!res.ok || !data.reply) throw new Error(data.error || "error");
      setMessages((m) => [...m, { role: "assistant", content: data.reply }]);
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: t.error, error: true }]);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? t.close : t.open}
        aria-expanded={open}
        className="fixed bottom-5 end-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-brand to-cyan text-white shadow-xl shadow-brand/40 transition hover:scale-105"
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t.title}
          className="fixed inset-x-3 bottom-24 z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-3xl border border-white/10 bg-navy-800 shadow-2xl shadow-black/50 animate-fade-up sm:inset-x-auto sm:end-5 sm:w-[390px]"
        >
          <div className="flex items-center gap-3 bg-gradient-to-r from-brand to-cyan/80 px-4 py-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{t.title}</p>
              <p className="flex items-center gap-1.5 text-xs text-white/80">
                <span className="h-2 w-2 rounded-full bg-emerald-300" /> {t.subtitle}
              </p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="rounded-lg p-1.5 hover:bg-white/15">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            <Bubble role="assistant">{t.greeting}</Bubble>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {t.suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="rounded-full border border-cyan/30 bg-cyan/5 px-3 py-1.5 text-xs text-cyan hover:bg-cyan/15"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <Bubble key={i} role={m.role}>
                <RichText text={m.content} />
                {m.error && (
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 font-semibold text-[#25D366]">
                    <WhatsAppIcon className="h-4 w-4" /> {t.continueWhatsApp}
                  </a>
                )}
              </Bubble>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="sr-only">…</span>
                <span className="flex gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:240ms]" />
                </span>
              </div>
            )}
          </div>

          <div className="border-t border-white/10 p-3">
            <form onSubmit={onSubmit} className="flex items-center gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t.placeholder}
                maxLength={2000}
                dir="auto"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-navy px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none"
                aria-label={t.placeholder}
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label={t.send}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-white transition hover:bg-brand-600 disabled:opacity-40"
              >
                <Send className="h-4 w-4 rtl:-scale-x-100" />
              </button>
            </form>
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>{t.disclaimer}</span>
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[#25D366] hover:underline">
                <WhatsAppIcon className="h-3.5 w-3.5" /> WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Bubble({ role, children }: { role: "user" | "assistant"; children: React.ReactNode }) {
  const mine = role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        dir="auto"
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
          mine ? "rounded-ee-md bg-brand text-white" : "rounded-es-md bg-white/5 text-slate-100"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
