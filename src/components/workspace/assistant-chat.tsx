"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Plus, Send, Sparkles } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

export type ChatLabels = {
  assistantTitle: string;
  newChat: string;
  placeholder: string;
  send: string;
  thinking: string;
  chatError: string;
  chatLimited: string;
  chatExpired: string;
  chatNotConfigured: string;
  privateNote: string;
};

/** Bold (**text**) and line breaks only; everything else is plain text. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

export function WorkspaceAssistantChat({
  labels,
  starters,
  initialMessages,
  conversationId: initialConversationId,
  disabled,
}: {
  labels: ChatLabels;
  starters: string[];
  initialMessages: Msg[];
  conversationId: string | null;
  disabled: boolean;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>(initialMessages);
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(disabled ? labels.chatExpired : null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, loading]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || loading || disabled) return;
    setError(null);
    setInput("");
    setMessages((m) => [...m, { role: "user", content: message }]);
    setLoading(true);
    try {
      const res = await fetch("/api/workspace/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.conversationId && data.conversationId !== conversationId) {
        setConversationId(data.conversationId);
        window.history.replaceState(null, "", `/app?c=${data.conversationId}`);
      }
      if (!res.ok || !data.reply) {
        setError(
          res.status === 429 ? labels.chatLimited
          : res.status === 402 ? labels.chatExpired
          : data.error === "ai_not_configured" ? labels.chatNotConfigured
          : labels.chatError,
        );
        return;
      }
      setMessages((m) => [...m, { role: "assistant", content: data.reply }]);
      if (data.tasksChanged) router.refresh();
    } catch {
      setError(labels.chatError);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  function newChat() {
    setMessages([]);
    setConversationId(null);
    setError(disabled ? labels.chatExpired : null);
    window.history.replaceState(null, "", "/app");
  }

  return (
    <div className="flex min-h-[28rem] flex-col rounded-2xl border border-white/10 bg-white/[0.03]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <Sparkles className="h-4 w-4 text-cyan" /> {labels.assistantTitle}
        </h2>
        <button type="button" onClick={newChat} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5">
          <Plus className="h-3.5 w-3.5" /> {labels.newChat}
        </button>
      </div>

      <div className="max-h-[60vh] flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {starters.map((s) => (
              <button
                key={s}
                type="button"
                disabled={disabled}
                onClick={() => void send(s)}
                className="rounded-full border border-white/10 px-3 py-1.5 text-start text-sm text-slate-300 hover:border-cyan/40 hover:text-white disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[90%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[80%] ${
                m.role === "user" ? "bg-brand text-white" : "bg-white/5 text-slate-100"
              }`}
            >
              <Rich text={m.content} />
            </div>
          </div>
        ))}
        {loading && (
          <p className="flex items-center gap-2 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" /> {labels.thinking}
          </p>
        )}
        {error && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200" role="alert">{error}</p>}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="border-t border-white/10 p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={4000}
            disabled={disabled}
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            className="min-h-[2.75rem] flex-1 resize-none rounded-xl border border-white/10 bg-navy px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={loading || disabled || !input.trim()}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50"
            aria-label={labels.send}
          >
            <Send className="h-4 w-4 rtl:-scale-x-100" />
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
          <Lock className="h-3 w-3" /> {labels.privateNote}
        </p>
      </form>
    </div>
  );
}
