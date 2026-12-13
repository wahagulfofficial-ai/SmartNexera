import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { PasswordForm } from "@/components/workspace/password-form";
import { Card } from "@/components/admin/ui";
import { LogoMark } from "@/components/ui/logo";

export const metadata: Metadata = { title: "Set a new password" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const { locale, user } = await requireUser("/app/reset-password");
  const dict = getWorkspaceDictionary(locale);
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="mb-6 flex items-center gap-2.5">
        <LogoMark className="h-9 w-9" />
        <span className="font-bold">SmartNexera</span>
      </div>
      <Card>
        <h1 className="mb-1 text-xl font-bold">{dict.auth.forgotTitle}</h1>
        <p className="mb-4 text-sm text-slate-400">{user.email}</p>
        <PasswordForm labels={{ ...dict.app.account, error: dict.auth.genericError, hint: dict.auth.passwordHint }} />
        <Link href="/app" className="mt-4 inline-block text-sm text-cyan hover:underline">{dict.app.nav.myDay}</Link>
      </Card>
    </div>
  );
}
