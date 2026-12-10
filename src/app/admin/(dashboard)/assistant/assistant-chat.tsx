"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Copy, Send, Sparkles } from "lucide-react";
import { askSalesAssistant, type AssistantMessage } from "../../assistant-actions";

const SUGGESTIONS = [
  "Who should I follow up with today?",
  "Summarise my pipeline this week",
  "Which hot leads have no follow-up date?",
  "Draft a WhatsApp follow-up for my newest qualified lead",
];

/** Turns /admin/leads/<uuid> and /admin/companies/<uuid> in replies into links. */
function linkify(text: string): ReactNode[] {
  const parts = text.split(/(\/admin\/(?:leads|companies)\/[0-9a-f-]{36})/gi);
  return parts.map((p, i) =>
    /^\/admin\/(leads|companies)\/[0-9a-f-]{36}$/i.test(p) ? (
      <Link key={i} href={p} className="text-cyan underline">
        {p.includes("/companies/") ? "open company" : "open lead"}
      </Link>
    ) : (
      <span key={i}>{p}</span>
    ),
  );
}

export function AssistantChat({ configured }: { configured: boolean }) {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  function send(text: string) {
    const content = text.trim();
    if (!content || pending) return;
    const next: AssistantMessage[] = [...messages, { role: "user", content }].slice(-40) as AssistantMessage[];
    setMessages(next);
    setInput("");
    setError(null);
    startTransition(async () => {
      const res = await askSalesAssistant(next);
      if (res.reply) setMessages((m) => [...m, { role: "assistant", content: res.reply! }]);
      else setError(res.error ?? "Something went wrong.");
    });
  }

  return (
    <div className="flex min-h-[60vh] flex-col rounded-2xl border border-white/10 bg-white/[0.03]">
      {!configured && (
        <p className="m-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          Add ANTHROPIC_API_KEY in Vercel (Settings → Environment Variables) to turn the assistant on.
        </p>
      )}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
        {messages.length === 0 && (
          <div className="py-6 text-center">
            <Sparkles className="mx-auto mb-3 h-8 w-8 text-cyan" />
            <p className="mb-4 text-sm text-slate-400">Try one of these:</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} disabled={pending || !configured} className="rounded-full border border-white/10 px-3 py-1.5 text-sm text-slate-200 hover:bg-white/5 disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              dir="auto"
              className={`max-w-[90%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%] ${
                m.role === "user" ? "bg-brand text-white" : "border border-white/10 bg-navy text-slate-200"
              }`}
            >
              {m.role === "assistant" ? linkify(m.content) : m.content}
              {m.role === "assistant" && (
                <button type="button" onClick={() => navigator.clipboard?.writeText(m.content)} className="mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-300">
                  <Copy className="h-3 w-3" /> Copy
                </button>
              )}
            </div>
          </div>
        ))}
        {pending && <p className="text-sm text-slate-500">Looking at your CRM…</p>}
        {error && <p className="text-sm text-red-300" role="alert">{error}</p>}
        <div ref={endRef} />
      </div>
      <form
        className="flex gap-2 border-t border-white/10 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={4000}
          dir="auto"
          placeholder="Ask about your leads…"
          aria-label="Message"
          disabled={!configured}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-navy px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none"
        />
        <button type="submit" disabled={pending || !input.trim() || !configured} className="flex items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50">
          <Send className="h-4 w-4" /> Ask
        </button>
      </form>
    </div>
  );
}
