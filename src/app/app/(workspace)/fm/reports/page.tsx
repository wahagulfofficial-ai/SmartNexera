import Link from "next/link";
import { AppFlash } from "@/components/workspace/flash";
import { GenerateForm } from "@/components/fm/client";
import { Empty, FmHeader, Fold, Pill, statusTone } from "@/components/fm/ui";
import { Card, Field, inputClass } from "@/components/admin/ui";
import { currentMonth, monthPeriod, shiftMonth } from "@/lib/fm/kpi";
import { requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";

export default async function ReportsPage({ searchParams }: PageProps<"/app/fm/reports">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, canWrite, isManager } = await requireFm();
  const r = f.reports;
  if (!isManager) return <Card><p className="text-sm text-slate-300">{r.managersOnly}</p></Card>;
  const [{ data: rows }, { data: s }] = await Promise.all([
    supabase.from("fm_reports").select("id, title, report_no, revision, period_from, period_to, status, client_name").eq("workspace_id", workspace.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("fm_settings").select("site_name, project_name, client_name").eq("workspace_id", workspace.id).maybeSingle(),
  ]);
  const last = monthPeriod(shiftMonth(currentMonth(workspace.timeZone), -1))!;
  const text = (name: string, label: string, value = "", max = 160) => <Field label={label}><input name={name} defaultValue={value} maxLength={max} className={inputClass} /></Field>;
  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.reports} subtitle={r.subtitle} />
      {canWrite ? (
        <Fold title={r.generateTitle} open={!rows?.length}>
          <GenerateForm url="/api/workspace/fm/reports" open="/app/fm/reports" labels={{ button: r.generate, working: r.generating }} common={f.common}>
            <Field label={f.common.title}><input name="title" required maxLength={200} defaultValue={locale === "ar" ? "تقرير إدارة المرافق الموحد" : "Consolidated FM Report"} className={inputClass} /></Field>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={r.from}><input type="date" name="from" required defaultValue={last.from} className={inputClass} /></Field>
              <Field label={r.to}><input type="date" name="to" required defaultValue={last.to} className={inputClass} /></Field>
              <Field label={r.language}><select name="language" defaultValue={locale} className={inputClass}><option value="en">English</option><option value="ar">العربية</option></select></Field>
              {text("reportNo", r.reportNo, "", 60)}
              {text("revision", r.revision, "0", 20)}
              {text("clientName", r.client, s?.client_name ?? "")}
              {text("projectName", r.project, s?.project_name ?? "")}
              {text("siteName", r.site, s?.site_name ?? "")}
            </div>
          </GenerateForm>
        </Fold>
      ) : <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}
      {!rows?.length ? <Empty>{r.empty}</Empty> : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {rows.map((x) => (
            <li key={x.id}>
              <Link href={`/app/fm/reports/${x.id}`} className="block px-4 py-3 hover:bg-white/[0.04]">
                <span className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium">{x.title}</span><Pill tone={statusTone(x.status)}>{r.statuses[x.status as "draft"]}</Pill></span>
                <span className="mt-1 block text-xs text-slate-500">{[`${x.period_from} – ${x.period_to}`, x.report_no, x.client_name].filter(Boolean).join(" · ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
