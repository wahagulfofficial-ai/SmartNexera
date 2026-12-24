"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { inputClass } from "@/components/admin/ui";

const messages: Record<string, string> = {
  not_admin: "This account does not have admin access.",
  not_configured: "Supabase is not configured. Set the environment variables first.",
};

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(messages[params.get("error") ?? ""] ?? null);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const resetHref = `/en/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    const supabase = getBrowserClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: String(fd.get("password")),
    });
    setLoading(false);
    if (error) return setError("Invalid email or password.");
    router.replace("/admin");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Email</span>
        <input name="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">Password</span>
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </label>
      <div className="-mt-2 flex justify-end">
        <Link href={resetHref} className="text-sm font-medium text-cyan hover:underline">Forgot password?</Link>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
        {loading && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
      </button>
    </form>
  );
}
