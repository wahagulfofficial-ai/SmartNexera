"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { parseRecoveryHash } from "@/lib/workspace/recovery";
import type { WorkspaceDictionary } from "@/lib/workspace/i18n";
import { PasswordForm } from "./password-form";

type State = { step: "checking" } | { step: "invalid" } | { step: "ready"; email: string };

export function ResetPassword({ locale, t, labels }: { locale: string; t: WorkspaceDictionary["auth"]; labels: { newPassword: string; savePassword: string; passwordSaved: string } }) {
  const [state, setState] = useState<State>({ step: "checking" });
  const started = useRef(false);

  useEffect(() => {
    // The link's details can be read only once, because they are removed from the address bar.
    if (started.current) return;
    started.current = true;
    async function open() {
      const link = parseRecoveryHash(window.location.hash);
      if (link.kind !== "none") window.history.replaceState(null, "", window.location.pathname);
      if (link.kind === "error") return setState({ step: "invalid" });
      const { auth } = getBrowserClient();
      if (link.kind === "tokens") {
        const { error } = await auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
        if (error) return setState({ step: "invalid" });
      }
      const { data } = await auth.getUser();
      setState(data.user ? { step: "ready", email: data.user.email ?? "" } : { step: "invalid" });
    }
    open().catch(() => setState({ step: "invalid" }));
  }, []);

  async function onSaved() {
    // Dashboard staff go to the admin area, customers to their workspace.
    const { data: role } = await getBrowserClient().rpc("current_role_key");
    window.location.assign(role ? "/admin" : "/app");
  }

  if (state.step === "checking") return <Loader2 className="h-5 w-5 animate-spin text-cyan" />;
  if (state.step === "invalid") {
    return (
      <div className="space-y-4">
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">{t.resetExpired}</p>
        <Link href={`/${locale}/forgot-password`} className="text-sm font-medium text-cyan hover:underline">{t.sendLink}</Link>
      </div>
    );
  }
  return (
    <>
      <p className="mb-4 text-sm text-slate-400" dir="ltr">{state.email}</p>
      <PasswordForm labels={{ ...labels, error: t.genericError, hint: t.passwordHint }} onSaved={onSaved} />
    </>
  );
}
