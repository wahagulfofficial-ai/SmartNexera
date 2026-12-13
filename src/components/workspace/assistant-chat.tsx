"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, FileText, Loader2, Lock, Paperclip, Plus, Send, Sparkles, X } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string; files?: string[] };

const MAX_FILES = 5;
const MAX_BYTES = 4 * 1024 * 1024;
const DOC_EXTS = ["pdf", "doc", "docx", "xls", "xlsx", "csv", "txt", "ppt", "pptx"];
const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"];
// Extensions and MIME types both, so phone file pickers (iOS in particular) do not grey files out.
const ACCEPT = [
  ...DOC_EXTS.map((e) => `.${e}`),
  ...IMAGE_EXTS.map((e) => `.${e}`),
  "image/*",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
  "text/plain",
].join(",");

const extOf = (name: string) => name.toLowerCase().split(".").pop() ?? "";
const isImage = (f: File) => f.type.startsWith("image/") || IMAGE_EXTS.includes(extOf(f.name));

/**
 * Photos from phones are large (and HEIC on iPhone). Draw them onto a canvas
 * at most 1600 px wide or tall and send a JPEG, which is plenty for the
 * assistant to read and keeps uploads small. GIFs stay as they are.
 */
async function shrinkImage(file: File): Promise<File | null> {
  if (file.type === "image/gif" && file.size <= MAX_BYTES) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) return null;
    const base = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
  attach: string;
  attachHint: string;
  removeFile: string;
  copy: string;
  copied: string;
  /** Use {name} for the file name. */
  fileErrors: { too_large: string; unsupported: string; old_format: string; empty: string; unreadable: string; too_many: string };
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
  const [files, setFiles] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function fileError(code: keyof ChatLabels["fileErrors"], name = "") {
    return labels.fileErrors[code].replace("{name}", name);
  }

  async function onPickFiles(e: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    setError(null);
    const next = [...files];
    setPreparing(true);
    try {
      for (const original of picked) {
        const ext = extOf(original.name);
        if (ext === "xls" || ext === "ppt") return setError(fileError("old_format", original.name));
        let f: File | null = original;
        if (isImage(original)) {
          f = await shrinkImage(original);
          if (!f) return setError(fileError("unreadable", original.name));
        } else if (!DOC_EXTS.includes(ext)) {
          return setError(fileError("unsupported", original.name));
        }
        if (next.length >= MAX_FILES) return setError(fileError("too_many"));
        // Vercel accepts request bodies up to ~4.5 MB, so the limit is for all files together.
        if (f.size + next.reduce((n, x) => n + x.size, 0) > MAX_BYTES) return setError(fileError("too_large", original.name));
        if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
      }
    } finally {
      setFiles(next);
      setPreparing(false);
    }
  }

  async function copyMessage(i: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(i);
      setTimeout(() => setCopiedIndex((c) => (c === i ? null : c)), 2000);
    } catch {
      /* clipboard not available */
    }
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, loading]);

  async function send(text: string) {
    const message = text.trim();
    const attached = files;
    if ((!message && attached.length === 0) || loading || disabled) return;
    setError(null);
    setInput("");
    setFiles([]);
    setMessages((m) => [...m, { role: "user", content: message, files: attached.map((f) => f.name) }]);
    setLoading(true);
    try {
      let res: Response;
      if (attached.length) {
        const form = new FormData();
        if (conversationId) form.set("conversationId", conversationId);
        form.set("message", message);
        for (const f of attached) form.append("files", f);
        res = await fetch("/api/workspace/assistant", { method: "POST", body: form });
      } else {
        res = await fetch("/api/workspace/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId, message }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (data.conversationId && data.conversationId !== conversationId) {
        setConversationId(data.conversationId);
        window.history.replaceState(null, "", `/app?c=${data.conversationId}`);
      }
      if (!res.ok || !data.reply) {
        const code = typeof data.error === "string" && data.error.startsWith("file_") ? data.error.slice(5) : null;
        if (code && code in labels.fileErrors) {
          // Nothing was saved: take the message back so the user can fix the file and resend.
          setMessages((m) => m.slice(0, -1));
          setInput(message);
          setError(fileError(code as keyof ChatLabels["fileErrors"], data.fileName ?? ""));
          return;
        }
        setError(
          res.status === 429 ? labels.chatLimited
          : res.status === 402 ? labels.chatExpired
          : res.status === 413 ? fileError("too_large", attached[0]?.name ?? "")
          : data.error === "too_many_files" ? fileError("too_many")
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
    setFiles([]);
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
              {m.files && m.files.length > 0 && (
                <ul className="mb-2 flex flex-wrap gap-1.5">
                  {m.files.map((f) => (
                    <li key={f} className="inline-flex max-w-full items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-xs">
                      <FileText className="h-3 w-3 shrink-0" /> <span className="truncate">{f}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Rich text={m.content} />
              {m.role === "assistant" && (
                <button
                  type="button"
                  onClick={() => void copyMessage(i, m.content)}
                  className="mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-slate-400 hover:bg-white/5 hover:text-white"
                >
                  {copiedIndex === i ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedIndex === i ? labels.copied : labels.copy}
                </button>
              )}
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
        {files.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-2">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs text-slate-200">
                <FileText className="h-3.5 w-3.5 shrink-0 text-cyan" />
                <span className="max-w-[12rem] truncate">{f.name}</span>
                <span className="text-slate-500">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                <button
                  type="button"
                  onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                  className="rounded p-0.5 hover:bg-white/10"
                  aria-label={`${labels.removeFile}: ${f.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={onPickFiles} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={loading || preparing || disabled || files.length >= MAX_FILES}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 text-slate-300 hover:border-cyan/40 hover:text-white disabled:opacity-50"
            aria-label={labels.attach}
            title={labels.attachHint}
          >
            {preparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
          </button>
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
            disabled={loading || preparing || disabled || (!input.trim() && files.length === 0)}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold hover:bg-brand-600 disabled:opacity-50"
            aria-label={labels.send}
          >
            <Send className="h-4 w-4 rtl:-scale-x-100" />
          </button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
          <Lock className="h-3 w-3" /> {labels.privateNote} {labels.attachHint}
        </p>
      </form>
    </div>
  );
}
