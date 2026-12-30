"use client";

import { getDeskDictionary } from "@/lib/desk/i18n";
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
import { USERNAME_PATTERN, saveSignUpDetails, type SignUpDetails } from "@/lib/workspace/sign-up-details";
import { DEPARTMENTS, departmentLabel } from "@/lib/fm/departments";
import { JobRoleOptions } from "./job-role-options";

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
  const lang = locale === "ar" ? "ar" : "en";
  const resetHref = `/${locale}/forgot-password${email.includes("@") ? `?email=${encodeURIComponent(email)}` : ""}`;
  const invited = next.startsWith("/app/invite/");
  // Salon owners come from /sign-up?next=/app/onboarding?type=salon and skip the assistant's job role questions.
  const salon = next === "/app/onboarding?type=salon";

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
        if (!email.includes("@")) {
          const res = await fetch("/api/auth/username", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: email, password }),
          });
          if (!res.ok) {
            const { error } = (await res.json().catch(() => ({}))) as { error?: string };
            setError(
              error === "invalid" ? t.invalid
              : error === "notVerified" ? t.notVerified
              : error === "tooManyAttempts" ? t.tooManyAttempts
              : t.genericError,
            );
            setOfferReset(error === "invalid");
            return;
          }
          // A full page load, so the browser client picks up the new session cookies.
          window.location.assign(next);
          return;
        }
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
        const field = (name: string, max: number) => String(fd.get(name) ?? "").trim().slice(0, max);
        const details: SignUpDetails = {
          username: field("username", 40).toLowerCase(),
          mobile: field("mobile", 30),
          country: field("country", 60),
          company: field("company", 120),
          job_role: field("jobRole", 50),
          department: field("department", 30),
        };
        if (!USERNAME_PATTERN.test(details.username)) {
          setError(t.usernameInvalid);
          return;
        }
        const { data: available, error: checkError } = await supabase.rpc("username_available", { p_username: details.username });
        if (checkError) {
          setError(t.genericError);
          return;
        }
        if (!available) {
          setError(t.usernameTaken);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: callback(next), data: { full_name: field("fullName", 120), ...details } },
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
          await saveSignUpDetails(supabase);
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
        <>
          <label className="block">
            <span className={label}>{t.fullName}</span>
            <input name="fullName" required maxLength={120} autoComplete="name" className={inputClass} />
          </label>
          {/* Invited employees join a company that already exists; their admin chose the role and department. */}
          {!invited && (
            <>
              <label className="block">
                <span className={label}>{salon ? getDeskDictionary(lang).onboarding.salon : t.companyName}</span>
                <input name="company" required minLength={2} maxLength={120} autoComplete="organization" className={inputClass} />
              </label>
              {!salon && <label className="block">
                <span className={label}>{t.jobRole}</span>
                <select name="jobRole" defaultValue="fm_manager" className={inputClass}>
                  <JobRoleOptions locale={lang} labels={t} />
                </select>
              </label>}
              {!salon && <label className="block">
                <span className={label}>{t.department}</span>
                <select name="department" defaultValue="" className={inputClass}>
                  <option value="">{t.noDepartment}</option>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{departmentLabel(d, lang)}</option>)}
                </select>
              </label>}
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={label}>{t.mobile}</span>
              <input name="mobile" type="tel" required={!invited} maxLength={30} pattern="[0-9+\(\) \-]{6,30}" autoComplete="tel" dir="ltr" className={inputClass} />
            </label>
            <label className="block">
              <span className={label}>{t.country}</span>
              <input name="country" required={!invited} maxLength={60} defaultValue={lang === "ar" ? "قطر" : "Qatar"} autoComplete="country-name" className={inputClass} />
            </label>
          </div>
        </>
      )}
      <label className="block">
        <span className={label}>{mode === "sign-in" ? t.emailOrUsername : t.email}</span>
        <input
          name="email"
          type={mode === "sign-in" ? "text" : "email"}
          required
          maxLength={200}
          autoComplete={mode === "sign-in" ? "username" : "email"}
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </label>
      {mode === "sign-up" && (
        <label className="block">
          <span className={label}>{t.username}</span>
          <input name="username" required minLength={3} maxLength={30} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" className={inputClass} />
          <span className="mt-1 block text-xs text-slate-500">{t.usernameHint}</span>
        </label>
      )}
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
