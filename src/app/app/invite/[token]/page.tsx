import Link from "next/link";
import type { Metadata } from "next";
import { getServerClient } from "@/lib/supabase/server";
import { getAppLocale } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Card, SubmitButton } from "@/components/admin/ui";
import { LogoMark } from "@/components/ui/logo";
import { acceptInvitation } from "../../actions";

export const metadata: Metadata = { title: "Invitation", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params, searchParams }: PageProps<"/app/invite/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const locale = await getAppLocale();
  const dict = getWorkspaceDictionary(locale);
  const t = dict.app.invite;
  const supabase = await getServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const next = encodeURIComponent(`/app/invite/${token}`);
  const error = typeof sp.error === "string" ? sp.error : null;
  const errorText =
    error === "email_mismatch" ? t.mismatch
    : error === "already_in_workspace" ? t.already
    : error === "invalid_invitation" ? t.invalid
    : error ? dict.app.errors.generic : null;

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="mb-6 flex items-center gap-2.5">
        <LogoMark className="h-9 w-9" />
        <span className="font-bold">SmartNexera</span>
      </div>
      <Card>
        <h1 className="mb-3 text-xl font-bold">{t.title}</h1>
        {errorText && <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300" role="alert">{errorText}</p>}
        {user ? (
          <form action={acceptInvitation} className="space-y-3">
            <input type="hidden" name="token" value={token} />
            <p className="text-sm text-slate-400">{user.email}</p>
            <SubmitButton>{t.accept}</SubmitButton>
          </form>
        ) : (
          <>
            <p className="mb-4 text-sm text-slate-300">{t.signInFirst}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/${locale}/sign-in?next=${next}`} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">{dict.auth.signIn}</Link>
              <Link href={`/${locale}/sign-up?next=${next}`} className="rounded-lg border border-white/10 px-4 py-2 text-sm hover:bg-white/5">{dict.auth.createAccount}</Link>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
