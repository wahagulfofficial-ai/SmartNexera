import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { AppFlash } from "@/components/workspace/flash";
import { RunButton } from "@/components/fm/client";
import { DeleteButton } from "@/components/fm/delete-button";
import { DepartmentField, FmHeader, OptionField, Pill, ghostButton } from "@/components/fm/ui";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { completeness, reportedKpis, type ReportAnalysis } from "@/lib/fm/analysis";
import { DOC_TYPES, DOC_TYPE_LABELS, isDepartment, type DocType } from "@/lib/fm/departments";
import { CHECK_LABELS } from "@/lib/fm/ingest";
import { monthPeriod, sumKpis } from "@/lib/fm/kpi";
import { fmOptions, isUuid, kpiRows, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { saveDocument } from "../../../../fm-actions";

export default async function DocumentPage({ params, searchParams }: PageProps<"/app/fm/documents/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, workspace, user, locale, f, departments, canWrite, isManager } = await requireFm();
  const d = f.documents;
  if (!isUuid(id)) notFound();
  const [{ data: doc }, { count: chunks }, options] = await Promise.all([
    supabase.from("fm_documents").select("*").eq("id", id).maybeSingle(),
    supabase.from("fm_document_chunks").select("id", { count: "exact", head: true }).eq("document_id", id),
    fmOptions(supabase, workspace.id),
  ]);
  if (!doc) notFound();
  const mayEdit = canWrite && (isManager || doc.uploaded_by === user.id);
  const analysis = doc.analysis as ReportAnalysis | null;
  const month = (doc.period_month as string | null)?.slice(0, 7) ?? "";
  const reported = analysis && reportedKpis(analysis);
  // Own records for the same contractor, department and month, to put next to the claims.
  const own = analysis && doc.contractor_id && month
    ? sumKpis((await kpiRows(supabase, workspace.id, monthPeriod(month)!)).filter((r) => r.contractor_id === doc.contractor_id && (!isDepartment(doc.department) || r.department === doc.department)))
    : null;
  const stamp = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: workspace.timeZone }).format(new Date(doc.created_at));
  const lists = analysis
    ? ([
        [d.inconsistencies, analysis.inconsistencies], [d.missingEvidence, analysis.missing_evidence], [d.outstandingWork, analysis.outstanding],
        [d.recurring, analysis.recurring_failures], [d.achievements, analysis.achievements], [d.followUp, analysis.follow_up],
      ] as const)
    : [];
  const pair = (v: [number, number] | null | undefined, p: number | null | undefined) => (v ? `${f.kpi.of(v[0], v[1])} (${p}%)` : d.notStated);
  const mine = (a: number, b: number, p: number | null) => (b ? `${f.kpi.of(a, b)} (${p}%)` : f.common.noData);

  return (
    <div className="max-w-5xl">
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={doc.file_name} subtitle={`${DOC_TYPE_LABELS[doc.doc_type as DocType][locale]} · ${d.uploadedBy} ${stamp}`}>
        <a href={`/api/workspace/fm/documents/${id}/file`} className={ghostButton}><Download className="h-4 w-4" /> {d.download}</a>
      </FmHeader>
      <div className="mb-6 space-y-1 text-sm text-amber-200">
        {doc.classified_by_ai && <p>{d.aiClassified}</p>}
        {doc.read_by_ai && <p>{d.aiRead}</p>}
        {doc.truncated && <p>{d.truncated}</p>}
        {!chunks && <p className="text-slate-400">{d.noText}</p>}
      </div>

      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">{d.details}</h2>
        <form action={saveDocument}>
          <fieldset disabled={!mayEdit} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={d.type}><select name="docType" defaultValue={doc.doc_type} className={inputClass}>{DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t][locale]}</option>)}</select></Field>
              <DepartmentField departments={departments} value={doc.department} locale={locale} f={f} />
              <OptionField name="contractor" label={f.common.contractor} options={options.contractors} value={doc.contractor_id} none={f.common.none} />
              <Field label={d.month}><input type="month" name="month" defaultValue={month} className={inputClass} /></Field>
            </div>
            {mayEdit && <SubmitButton>{f.common.save}</SubmitButton>}
          </fieldset>
        </form>
      </Card>

      {!!chunks && (doc.doc_type.endsWith("_report") || analysis) && (
        <Card className="mb-6">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="font-semibold">{d.analysis}</h2><p className="mt-1 text-xs text-slate-400">{d.analysisNote}</p></div>
            {mayEdit && <RunButton url={`/api/workspace/fm/documents/${id}/analyse`} label={analysis ? d.analyseAgain : d.analyse} common={f.common} />}
          </div>
          {analysis && reported && (
            <div className="space-y-6">
              <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed">{analysis.summary}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[26rem] text-sm">
                  <thead><tr className="align-bottom text-xs text-slate-400"><th /><th className="pb-2 pe-3 text-start font-medium">{d.reportedKpis}</th><th className="pb-2 text-start font-medium">{d.recordedKpis}</th></tr></thead>
                  <tbody>
                    <tr className="border-t border-white/5"><td className="py-2 pe-3">{f.kpi.ppmCompliance}</td><td className="py-2 pe-3">{pair(reported.ppm, reported.ppmCompliance)}</td><td className="py-2">{own ? mine(own.ppmCompleted, own.ppmPlanned, own.ppmCompliance) : f.common.noData}</td></tr>
                    <tr className="border-t border-white/5"><td className="py-2 pe-3">{f.kpi.cmClosure}</td><td className="py-2 pe-3">{pair(reported.cm, reported.cmClosureRate)}</td><td className="py-2">{own ? mine(own.cmClosed, own.cmTotal, own.cmClosureRate) : f.common.noData}</td></tr>
                    <tr className="border-t border-white/5"><td className="py-2 pe-3">{f.kpi.downtime}</td><td className="py-2 pe-3">{reported.downtimeHours === null ? d.notStated : f.kpi.hours(reported.downtimeHours)}</td><td className="py-2">{own?.downtimeHours == null ? f.common.noData : f.kpi.hours(own.downtimeHours)}</td></tr>
                  </tbody>
                </table>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">{d.checks} · {completeness(analysis)}%</h3>
                <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
                  {analysis.checks.map((c) => (
                    <li key={c.item} className="flex items-start gap-2">
                      <Pill tone={c.present === "yes" ? "good" : c.present === "partial" ? "warn" : "bad"}>{d.present[c.present]}</Pill>
                      <span>{CHECK_LABELS[c.item][locale]}{c.note && <span dir="auto" className="block text-xs text-slate-500">{c.note}</span>}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid gap-6 md:grid-cols-2">
                {lists.map(([label, items]) => (
                  <div key={label}>
                    <h3 className="mb-1.5 text-sm font-semibold">{label}</h3>
                    {items.length === 0 ? <p className="text-sm text-slate-500">{d.nothingFound}</p> : (
                      <ul className="list-disc space-y-1 ps-5 text-sm">{items.map((x, i) => <li key={i} dir="auto">{x.text}{x.ref && <span className="text-xs text-cyan"> [{x.ref}]</span>}</li>)}</ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
      {mayEdit && <DeleteButton kind="document" id={id} label={f.common.delete} />}
    </div>
  );
}
