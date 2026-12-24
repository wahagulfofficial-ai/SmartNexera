"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { inputClass } from "@/components/admin/ui";
import { MIN_PASSWORD } from "@/lib/workspace/password";

export function PasswordForm({ labels, onSaved }: { labels: { newPassword: string; savePassword: string; passwordSaved: string; error: string; hint: string }; onSaved?: () => void }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    if (password.length < MIN_PASSWORD) return setState("error");
    setState("saving");
    const { error } = await getBrowserClient().auth.updateUser({ password });
    setState(error ? "error" : "saved");
    if (error) return;
    form.reset();
    onSaved?.();
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400">{labels.newPassword}</span>
        <input name="password" type="password" minLength={MIN_PASSWORD} required autoComplete="new-password" className={inputClass} />
        <span className="mt-1 block text-xs text-slate-500">{labels.hint}</span>
      </label>
      <button type="submit" disabled={state === "saving"} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
        {state === "saving" && <Loader2 className="h-4 w-4 animate-spin" />} {labels.savePassword}
      </button>
      {state === "saved" && <p className="text-sm text-emerald-300">{labels.passwordSaved}</p>}
      {state === "error" && <p className="text-sm text-red-300" role="alert">{labels.error}</p>}
    </form>
  );
}
