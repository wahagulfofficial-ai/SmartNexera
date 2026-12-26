import { AppFlash } from "@/components/workspace/flash";
import { LogoField } from "@/components/fm/client";
import { FmHeader } from "@/components/fm/ui";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { saveFmSettings } from "../../../fm-actions";

export default async function FmSettingsPage({ searchParams }: PageProps<"/app/fm/settings">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, canWrite, isManager } = await requireFm();
  const s = f.settings;
  const { data } = await supabase.from("fm_settings").select("*").eq("workspace_id", workspace.id).maybeSingle();
  return (
    <div className="max-w-3xl">
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.settings} subtitle={s.subtitle} />
      {!isManager && <p className="mb-4 text-sm text-amber-200">{s.managersOnly}</p>}
      <Card>
        <form action={saveFmSettings}>
          <fieldset disabled={!isManager || !canWrite} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={s.ppmTarget} hint={s.targetsHint}><input type="number" name="ppmTarget" min={0} max={100} step="0.1" defaultValue={data?.ppm_target ?? ""} className={inputClass} /></Field>
              <Field label={s.cmTarget} hint={s.targetsHint}><input type="number" name="cmTarget" min={0} max={100} step="0.1" defaultValue={data?.cm_target ?? ""} className={inputClass} /></Field>
              <Field label={f.reports.client}><input name="clientName" maxLength={160} defaultValue={data?.client_name ?? ""} className={inputClass} /></Field>
              <Field label={f.reports.project}><input name="projectName" maxLength={160} defaultValue={data?.project_name ?? ""} className={inputClass} /></Field>
              <Field label={f.reports.site}><input name="siteName" maxLength={160} defaultValue={data?.site_name ?? ""} className={inputClass} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <LogoField name="companyLogo" label={s.companyLogo} hint={s.logoHint} removeLabel={s.removeLogo} initial={data?.company_logo ?? null} failed={f.documents.errors.unreadable} />
              <LogoField name="clientLogo" label={s.clientLogo} hint={s.logoHint} removeLabel={s.removeLogo} initial={data?.client_logo ?? null} failed={f.documents.errors.unreadable} />
            </div>
            <SubmitButton>{f.common.save}</SubmitButton>
          </fieldset>
        </form>
      </Card>
    </div>
  );
}
