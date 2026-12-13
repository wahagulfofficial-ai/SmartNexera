import type { Metadata } from "next";
import { requireWorkspaceAdmin } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { AppFlash } from "@/components/workspace/flash";
import { WorkspaceFields } from "@/components/workspace/workspace-fields";
import { Card, SubmitButton } from "@/components/admin/ui";
import { updateWorkspaceSettings } from "../../actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/app/settings">) {
  const sp = await searchParams;
  const { supabase, workspace, locale } = await requireWorkspaceAdmin();
  const t = getWorkspaceDictionary(locale).app;
  const { data: audit } = await supabase
    .from("workspace_audit_logs")
    .select("id, action, target, actor_kind, created_at")
    .eq("workspace_id", workspace.id)
    .order("created_at", { ascending: false })
    .limit(25);
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: workspace.timeZone });

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{t.settings.title}</h1>
      <AppFlash searchParams={sp} t={t} locale={locale} />
      <Card className="mb-6">
        <form action={updateWorkspaceSettings} className="space-y-3">
          <WorkspaceFields
            labels={t.settings}
            locale={locale}
            defaults={{ name: workspace.name, industry: workspace.industry, country: workspace.country, timeZone: workspace.timeZone, language: workspace.preferredLanguage, size: workspace.companySize }}
          />
          <SubmitButton>{t.settings.save}</SubmitButton>
        </form>
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">{t.settings.audit}</h2>
        <ul className="divide-y divide-white/5 text-sm">
          {(audit ?? []).map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="min-w-0 break-all"><span className="font-mono text-xs text-cyan">{a.action}</span> {a.target}{a.actor_kind === "platform_admin" && <span className="text-xs text-amber-300"> · SmartNexera</span>}</span>
              <span className="text-xs text-slate-500">{fmt.format(new Date(a.created_at))}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
