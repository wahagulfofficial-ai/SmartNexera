import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { JOB_ROLE_KEYS, ROLE_PACKS } from "@/lib/workspace/role-packs";
import { AppFlash } from "@/components/workspace/flash";
import { WorkspaceFields } from "@/components/workspace/workspace-fields";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { LogoMark } from "@/components/ui/logo";
import { createWorkspace } from "../actions";

export const metadata: Metadata = { title: "Create your workspace" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: PageProps<"/app/onboarding">) {
  const sp = await searchParams;
  const { supabase, user, locale } = await requireUser("/app/onboarding");
  const { data: existing } = await supabase.from("workspace_members").select("id").eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (existing) redirect("/app");
  const dict = getWorkspaceDictionary(locale);
  const t = dict.app.onboarding;
  const name = (user.user_metadata?.full_name as string | undefined) ?? "";

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <LogoMark className="h-9 w-9" />
        <span className="font-bold">SmartNexera</span>
      </div>
      <h1 className="mb-2 text-2xl font-bold">{t.title}</h1>
      <p className="mb-6 text-slate-400">{t.subtitle}</p>
      <AppFlash searchParams={sp} t={dict.app} locale={locale} />
      {!user.email_confirmed_at ? (
        <Card><p className="text-amber-200">{t.verifyFirst}</p></Card>
      ) : (
        <Card>
          <form action={createWorkspace} className="space-y-3">
            <WorkspaceFields labels={t} locale={locale} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t.yourName}><input name="fullName" defaultValue={name} maxLength={120} className={inputClass} /></Field>
              <Field label={t.yourRole}>
                <select name="jobRole" defaultValue="ceo" className={inputClass}>
                  {JOB_ROLE_KEYS.map((k) => <option key={k} value={k}>{ROLE_PACKS[k].label[locale] ?? ROLE_PACKS[k].label.en}</option>)}
                </select>
              </Field>
            </div>
            <SubmitButton>{t.create}</SubmitButton>
          </form>
        </Card>
      )}
    </div>
  );
}
