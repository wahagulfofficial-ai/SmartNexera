"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

/**
 * Starts a server job (audit, sync, AI draft...) and refreshes the page when
 * it finishes. Extra form fields can be passed through `fields` (name -> value)
 * or read from a form with the given id.
 */
export function RunButton({ websiteId, job, label, busyLabel, params = {}, formId, variant = "primary", confirm }: {
  websiteId: string;
  job: string;
  label: string;
  busyLabel?: string;
  params?: Record<string, string>;
  formId?: string;
  variant?: "primary" | "ghost";
  confirm?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setMsg(null);
    const extra: Record<string, string> = {};
    if (formId) {
      const form = document.getElementById(formId) as HTMLFormElement | null;
      if (form) new FormData(form).forEach((v, k) => (extra[k] = String(v)));
    }
    try {
      const res = await fetch("/api/seo/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ websiteId, job, params: { ...params, ...extra } }) });
      const j = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      setMsg(res.ok ? { ok: true, text: j.message ?? "Done." } : { ok: false, text: j.error ?? `Failed (${res.status}).` });
      if (res.ok) router.refresh();
    } catch {
      setMsg({ ok: false, text: "Network error. The job may still be running; refresh in a minute." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-60 ${variant === "primary" ? "bg-brand hover:bg-brand-600" : "border border-white/15 text-slate-200 hover:border-white/40"}`}
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {busy ? busyLabel ?? "Working…" : label}
      </button>
      {msg && <span className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</span>}
    </span>
  );
}
