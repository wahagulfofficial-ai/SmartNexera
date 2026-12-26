import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { requireMember } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { ACCESS_ROLE_LABELS, jobRoleLabel } from "@/lib/workspace/role-packs";
import { AppFlash } from "@/components/workspace/flash";
import { PasswordForm } from "@/components/workspace/password-form";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { signOutApp, updateProfile } from "../../actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ searchParams }: PageProps<"/app/account">) {
  const sp = await searchParams;
  const { supabase, member, user, locale, customRoles } = await requireMember();
  const { data: details } = await supabase.from("user_profiles").select("username, mobile, country").eq("user_id", user.id).maybeSingle();
  const dict = getWorkspaceDictionary(locale);
  const t = dict.app;

  return (
    <div className="max-w-2xl">
      <h1 className="mb-6 text-2xl font-bold">{t.account.title}</h1>
      <AppFlash searchParams={sp} t={t} locale={locale} />
      <Card className="mb-6">
        <h2 className="mb-1 font-semibold">{t.account.profile}</h2>
        <p className="mb-4 text-sm text-slate-400">
          {user.email} · {ACCESS_ROLE_LABELS[member.accessRole][locale]} · {jobRoleLabel(member.jobRole, locale, customRoles)}
        </p>
        <form action={updateProfile} className="space-y-3">
          <Field label={t.account.fullName}><input name="fullName" defaultValue={member.fullName ?? ""} maxLength={120} className={inputClass} /></Field>
          <Field label={t.account.title_}><input name="title" defaultValue={member.title ?? ""} maxLength={120} className={inputClass} /></Field>
          <Field label={dict.auth.username} hint={dict.auth.usernameHint}>
            <input name="username" defaultValue={details?.username ?? ""} required={!!details?.username} maxLength={30} autoCapitalize="none" spellCheck={false} dir="ltr" className={inputClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={dict.auth.mobile}><input name="mobile" type="tel" defaultValue={details?.mobile ?? ""} maxLength={30} dir="ltr" className={inputClass} /></Field>
            <Field label={dict.auth.country}><input name="country" defaultValue={details?.country ?? ""} maxLength={60} className={inputClass} /></Field>
          </div>
          <SubmitButton>{t.account.saveProfile}</SubmitButton>
        </form>
      </Card>
      <Card className="mb-6">
        <h2 className="mb-4 font-semibold">{t.account.password}</h2>
        <PasswordForm labels={{ ...t.account, error: dict.auth.genericError, hint: dict.auth.passwordHint }} />
      </Card>
      <form action={signOutApp}>
        <button type="submit" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <LogOut className="h-4 w-4" /> {t.nav.signOut}
        </button>
      </form>
    </div>
  );
}
