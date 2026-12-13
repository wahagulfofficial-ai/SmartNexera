"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { inputClass } from "@/components/admin/ui";
import type { WorkspaceDictionary } from "@/lib/workspace/i18n";
import { safeNext } from "@/lib/workspace/safe-next";

type Mode = "sign-in" | "sign-up" | "forgot";

export function AuthForm({ mode, locale, t, configured }: { mode: Mode; locale: string; t: WorkspaceDictionary["auth"]; configured: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get("next");
  const next = safeNext(rawNext, mode === "sign-up" ? "/app/onboarding" : "/app");
  const nextQuery = rawNext ? `?next=${encodeURIComponent(next)}` : "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    !configured ? t.notConfigured : params.get("error") === "link" ? t.genericError : null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const invited = next.startsWith("/app/invite/");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!configured) return;
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim().toLowerCase();
    const password = String(fd.get("password") ?? "");
    setLoading(true);
    setError(null);
    setNotice(null);
    const supabase = getBrowserClient();
    const callback = (target: string) => `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(target)}`;
    try {
      if (mode === "sign-in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setError(/confirm/i.test(error.message) ? t.notVerified : t.invalid);
          return;
        }
        router.replace(next);
        router.refresh();
      } else if (mode === "sign-up") {
        if (password.length < 8) {
          setError(t.passwordHint);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callback(next), data: { full_name: String(fd.get("fullName") ?? "").trim().slice(0, 120) } },
        });
        if (error) {
          setError(t.genericError);
          return;
        }
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else {
          setNotice(t.checkEmail);
        }
      } else {
        await supabase.auth.resetPasswordForEmail(email, { redirectTo: callback("/app/reset-password") });
        setNotice(t.linkSent);
      }
    } catch {
      setError(t.genericError);
    } finally {
      setLoading(false);
    }
  }

  const label = "mb-1 block text-sm text-slate-300";
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {invited && <p className="rounded-lg border border-cyan/20 bg-cyan/5 px-3 py-2 text-sm text-cyan">{t.invited}</p>}
      {mode === "sign-up" && (
        <label className="block">
          <span className={label}>{t.fullName}</span>
          <input name="fullName" required maxLength={120} autoComplete="name" className={inputClass} />
        </label>
      )}
      <label className="block">
        <span className={label}>{t.email}</span>
        <input name="email" type="email" required maxLength={200} autoComplete="email" className={inputClass} />
      </label>
      {mode !== "forgot" && (
        <label className="block">
          <span className={label}>{t.password}</span>
          <input
            name="password"
            type="password"
            required
            minLength={mode === "sign-up" ? 8 : undefined}
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
            className={inputClass}
          />
          {mode === "sign-up" && <span className="mt-1 block text-xs text-slate-500">{t.passwordHint}</span>}
        </label>
      )}
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {notice && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200" role="status">{notice}</p>}
      <button
        type="submit"
        disabled={loading || !configured}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60"
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {mode === "sign-in" ? t.signIn : mode === "sign-up" ? t.createAccount : t.sendLink}
      </button>
      <div className="flex flex-wrap justify-between gap-2 text-sm text-slate-400">
        {mode === "sign-in" && (
          <>
            <span>{t.noAccount} <Link href={`/${locale}/sign-up${nextQuery}`} className="text-cyan hover:underline">{t.startTrial}</Link></span>
            <Link href={`/${locale}/forgot-password`} className="hover:text-white">{t.forgot}</Link>
          </>
        )}
        {mode === "sign-up" && (
          <span>{t.haveAccount} <Link href={`/${locale}/sign-in${nextQuery}`} className="text-cyan hover:underline">{t.signIn}</Link></span>
        )}
        {mode === "forgot" && <Link href={`/${locale}/sign-in`} className="text-cyan hover:underline">{t.signIn}</Link>}
      </div>
      {mode === "sign-up" && (
        <p className="text-xs text-slate-500">
          <Link href={`/${locale}/privacy-policy`} className="hover:text-white">{t.terms}</Link>
        </p>
      )}
    </form>
  );
}
