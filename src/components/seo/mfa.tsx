"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/browser";

type Factor = { id: string; friendly_name?: string; status: string };

/** Authenticator-app (TOTP) two-factor authentication through Supabase Auth MFA. */
export function MfaSetup({ onDone }: { onDone?: () => void } = {}) {
  const [supabase] = useState(getBrowserClient);
  const [factors, setFactors] = useState<Factor[]>([]);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors((data?.totp ?? []) as Factor[]);
  }
  useEffect(() => {
    let active = true;
    supabase.auth.mfa.listFactors().then(({ data }) => {
      if (active) setFactors((data?.totp ?? []) as Factor[]);
    });
    return () => {
      active = false;
    };
  }, [supabase]);

  async function start() {
    setMsg(null);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
    if (error || !data) return setMsg(error?.message ?? "Could not start setup.");
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function verify() {
    if (!enroll) return;
    const ch = await supabase.auth.mfa.challenge({ factorId: enroll.id });
    if (ch.error) return setMsg(ch.error.message);
    const v = await supabase.auth.mfa.verify({ factorId: enroll.id, challengeId: ch.data.id, code: code.trim() });
    if (v.error) return setMsg("That code did not match. Check the time on your phone and try again.");
    setEnroll(null);
    setCode("");
    setMsg("Two-factor authentication is on.");
    load();
    onDone?.();
  }

  async function remove(id: string) {
    if (!window.confirm("Turn off this authenticator?")) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    setMsg(error ? error.message : "Authenticator removed.");
    load();
  }

  const verified = factors.filter((f) => f.status === "verified");
  return (
    <div className="space-y-4 text-sm">
      {verified.length ? (
        <ul className="space-y-2">
          {verified.map((f) => (
            <li key={f.id} className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
              <span>✓ {f.friendly_name ?? "Authenticator app"}</span>
              <button type="button" onClick={() => remove(f.id)} className="text-xs text-red-300 hover:underline">Remove</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-amber-200">Two-factor authentication is off. Owners and SEO managers should turn it on.</p>
      )}
      {enroll ? (
        <div className="space-y-3">
          <p>Scan this QR code with Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enroll.qr} alt="Authenticator QR code" className="h-44 w-44 rounded bg-white p-2" />
          <p className="text-xs text-slate-400">Or enter this key: <code className="break-all">{enroll.secret}</code></p>
          <div className="flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="123456" className="w-32 rounded-lg border border-white/10 bg-navy px-3 py-2" />
            <button type="button" onClick={verify} className="rounded-lg bg-brand px-4 py-2 font-semibold hover:bg-brand-600">Verify</button>
          </div>
        </div>
      ) : (
        !verified.length && <button type="button" onClick={start} className="rounded-lg bg-brand px-4 py-2 font-semibold hover:bg-brand-600">Set up authenticator app</button>
      )}
      {msg && <p className="text-cyan">{msg}</p>}
    </div>
  );
}

/** Second step of sign-in: enter the code from the authenticator app (raises the session to aal2). */
export function MfaChallenge({ onDone }: { onDone: () => void }) {
  const [supabase] = useState(getBrowserClient);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = data?.totp?.find((f) => f.status === "verified");
    if (!factor) { setBusy(false); return setMsg("No authenticator is set up on this account."); }
    const ch = await supabase.auth.mfa.challenge({ factorId: factor.id });
    if (ch.error) { setBusy(false); return setMsg(ch.error.message); }
    const v = await supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.data.id, code: code.trim() });
    setBusy(false);
    if (v.error) return setMsg("That code did not match. Check the time on your phone and try again.");
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3 text-sm">
      <label className="block">Code from your authenticator app
        <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" autoFocus className="mt-1 block w-40 rounded-lg border border-white/10 bg-navy px-3 py-2 text-lg tracking-widest" />
      </label>
      <button type="submit" disabled={busy || code.trim().length < 6} className="rounded-lg bg-brand px-4 py-2 font-semibold hover:bg-brand-600 disabled:opacity-50">{busy ? "Checking…" : "Continue"}</button>
      {msg && <p className="text-red-300">{msg}</p>}
    </form>
  );
}

/** Client wrapper for the MFA step page: challenge when a factor exists, otherwise set one up. */
export function MfaGate({ hasFactor }: { hasFactor: boolean }) {
  const router = useRouter();
  const done = () => { router.replace("/seo"); router.refresh(); };
  return hasFactor ? <MfaChallenge onDone={done} /> : <MfaSetup onDone={done} />;
}
