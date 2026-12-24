"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getBrowserClient, requestPasswordReset } from "@/lib/supabase/browser";
import { MIN_PASSWORD, signUpErrorReason } from "@/lib/workspace/password";
import { inputClass } from "@/components/admin/ui";
import type { WorkspaceDictionary } from "@/lib/workspace/i18n";
import { resetErrorReason } from "@/lib/workspace/recovery";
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
  // Offer a password reset next to the error when sign-in fails or the email already has an account.
  const [offerReset, setOfferReset] = useState(false);
  const [email, setEmail] = useState(params.get("email") ?? "");
  const resetHref = `/${locale}/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`;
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
    setOfferReset(false);
    const supabase = getBrowserClient();
    const callback = (target: string) => `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(target)}`;
    try {
      if (mode === "sign-in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          const notVerified = /confirm/i.test(error.message);
          setError(notVerified ? t.notVerified : t.invalid);
          setOfferReset(!notVerified);
          return;
        }
        router.replace(next);
        router.refresh();
      } else if (mode === "sign-up") {
        if (password.length < MIN_PASSWORD) {
          setError(t.weakPassword);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callback(next), data: { full_name: String(fd.get("fullName") ?? "").trim().slice(0, 120) } },
        });
        if (error) {
          const reason = signUpErrorReason(error);
          setError(t[reason]);
          setOfferReset(reason === "alreadyRegistered");
          return;
        }
        // Supabase answers a sign-up for an existing email with a user that has no identities, and sends no email.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setError(t.alreadyRegistered);
          setOfferReset(true);
          return;
        }
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else {
          setNotice(t.checkEmail);
        }
      } else {
        const { error } = await requestPasswordReset(email, `${window.location.origin}/${locale}/reset-password`);
        if (error) {
          setError(t[resetErrorReason(error)]);
          return;
        }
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
        <input
          name="email"
          type="email"
          required
          maxLength={200}
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </label>
      {mode !== "forgot" && (
        <label className="block">
          <span className={label}>{t.password}</span>
          <input
            name="password"
            type="password"
            required
            minLength={mode === "sign-up" ? MIN_PASSWORD : undefined}
            autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
            className={inputClass}
          />
          {mode === "sign-up" && <span className="mt-1 block text-xs text-slate-500">{t.passwordHint}</span>}
        </label>
      )}
      {mode === "sign-in" && (
        <div className="-mt-2 flex justify-end">
          <Link href={resetHref} className="text-sm font-medium text-cyan hover:underline">
            {t.forgot}
          </Link>
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">
          <p>{error}</p>
          {offerReset && (
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
              <Link href={resetHref} className="font-semibold text-white underline underline-offset-2">
                {t.resetPassword}
              </Link>
              {mode === "sign-up" && (
                <Link href={`/${locale}/sign-in${nextQuery}`} className="font-semibold text-white underline underline-offset-2">
                  {t.signIn}
                </Link>
              )}
            </p>
          )}
        </div>
      )}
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
