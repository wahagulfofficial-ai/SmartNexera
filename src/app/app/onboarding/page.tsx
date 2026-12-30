import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { isBuiltInJobRole } from "@/lib/workspace/role-packs";
import { saveSignUpDetails, type SignUpDetails } from "@/lib/workspace/sign-up-details";
import { DEPARTMENTS, departmentLabel } from "@/lib/fm/departments";
import { JobRoleOptions } from "@/components/workspace/job-role-options";
import { AppFlash } from "@/components/workspace/flash";
import { WorkspaceFields } from "@/components/workspace/workspace-fields";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { LogoMark } from "@/components/ui/logo";
import { getDeskDictionary } from "@/lib/desk/i18n";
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
  await saveSignUpDetails(supabase);
  const meta = (user.user_metadata ?? {}) as Partial<SignUpDetails> & { full_name?: string };
  const name = meta.full_name ?? "";
  const salon = sp.type === "salon";
  const d = getDeskDictionary(locale).onboarding;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <LogoMark className="h-9 w-9" />
        <span className="font-bold">SmartNexera</span>
      </div>
      <h1 className="mb-2 text-2xl font-bold">{salon ? d.title : t.title}</h1>
      <p className="mb-6 text-slate-400">{salon ? d.subtitle : t.subtitle}</p>
      <p className="mb-6 text-sm"><Link href={salon ? "/app/onboarding" : "/app/onboarding?type=salon"} className="text-cyan hover:underline">{salon ? d.switchBack : d.switchTo}</Link></p>
      <AppFlash searchParams={sp} t={dict.app} locale={locale} />
      {!user.email_confirmed_at ? (
        <Card><p className="text-amber-200">{t.verifyFirst}</p></Card>
      ) : salon ? (
        <Card>
          <form action={createWorkspace} className="space-y-3">
            <input type="hidden" name="industry" value="salon" />
            <input type="hidden" name="language" value={locale} />
            <input type="hidden" name="country" value={meta.country || "Qatar"} />
            <Field label={d.salon}><input name="name" required minLength={2} maxLength={120} defaultValue={meta.company ?? ""} className={inputClass} /></Field>
            <Field label={t.yourName}><input name="fullName" required defaultValue={name} maxLength={120} className={inputClass} /></Field>
            <SubmitButton>{d.create}</SubmitButton>
          </form>
        </Card>
      ) : (
        <Card>
          <form action={createWorkspace} className="space-y-3">
            <WorkspaceFields labels={t} locale={locale} defaults={{ name: meta.company, country: meta.country }} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t.yourName}><input name="fullName" defaultValue={name} maxLength={120} className={inputClass} /></Field>
              <Field label={t.yourRole}>
                <select name="jobRole" defaultValue={meta.job_role && isBuiltInJobRole(meta.job_role) ? meta.job_role : "fm_manager"} className={inputClass}>
                  <JobRoleOptions locale={locale} labels={dict.auth} />
                </select>
              </Field>
              <Field label={dict.auth.department}>
                <select name="technicalDepartment" defaultValue={meta.department ?? ""} className={inputClass}>
                  <option value="">{dict.auth.noDepartment}</option>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{departmentLabel(d, locale)}</option>)}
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
