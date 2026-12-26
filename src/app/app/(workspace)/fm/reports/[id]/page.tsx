import { notFound } from "next/navigation";
import { AppFlash } from "@/components/workspace/flash";
import { PrintButton } from "@/components/fm/client";
import { DeleteButton } from "@/components/fm/delete-button";
import { FmHeader, Fold, Pill, ghostButton, primaryButton, statusTone } from "@/components/fm/ui";
import { Card, Field, inputClass } from "@/components/admin/ui";
import { getFmDictionary } from "@/lib/fm/i18n";
import { loadReport } from "@/lib/fm/report-data";
import { unverifiedNumbers } from "@/lib/fm/report";
import { isUuid, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { reviewReport, saveReport } from "../../../../fm-actions";

export default async function ReportPage({ params, searchParams }: PageProps<"/app/fm/reports/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, workspace, locale, f, canWrite, isManager } = await requireFm();
  const report = isManager && isUuid(id) ? await loadReport(supabase, id, workspace.timeZone) : null;
  if (!report) notFound();
  const { row, sections, cover, signatures, logos, notes } = report;
  const r = f.reports;
  const own = getFmDictionary(row.language).reports;
  const editing = row.status === "draft" && canWrite;
  const doubtful = row.status === "approved" ? [] : unverifiedNumbers(row.sections, row.metrics, [row.period_from, row.period_to, row.report_no ?? "", row.title, row.site_name ?? "", row.project_name ?? "", row.client_name ?? ""]);
  const text = (name: string, label: string, value: string | null, max = 160) => <Field label={label}><input name={name} defaultValue={value ?? ""} maxLength={max} className={inputClass} /></Field>;

  return (
    <div className="max-w-5xl">
      <div className="print:hidden">
        <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
        <FmHeader title={row.title} subtitle={`${row.period_from} – ${row.period_to}`}>
          <a href={`/api/workspace/fm/reports/${id}/export?format=docx`} className={ghostButton}>{f.common.downloadWord}</a>
          <a href={`/api/workspace/fm/reports/${id}/export?format=xlsx`} className={ghostButton}>{f.common.downloadExcel}</a>
          <PrintButton label={f.common.print} />
        </FmHeader>
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <Pill tone={statusTone(row.status)}>{r.statuses[row.status]}</Pill>
          {row.status !== "approved" && <span className="text-slate-400">{r.downloadNote}</span>}
        </div>
        {sp.noText && <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{r.noText}</p>}
        {row.review_note && <p className="mb-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm">{r.note}: {row.review_note}</p>}
        {doubtful.length > 0 && <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{r.unverified} <span dir="ltr">{doubtful.join(", ")}</span></p>}

        {row.status === "submitted" && canWrite && (
          <Card className="mb-6">
            <form action={reviewReport} className="space-y-3">
              <input type="hidden" name="id" value={id} />
              <Field label={r.note}><input name="note" maxLength={1000} className={inputClass} /></Field>
              <div className="flex flex-wrap gap-2">
                <button type="submit" name="action" value="approve" className={primaryButton}>{r.approve}</button>
                <button type="submit" name="action" value="return" className={ghostButton}>{r.return}</button>
              </div>
            </form>
          </Card>
        )}
        {editing && (
          <Fold title={`${f.common.edit} · ${r.submit}`}>
            <p className="mb-4 text-sm text-slate-400">{r.draftNote}</p>
            <form action={saveReport} className="space-y-4">
              <input type="hidden" name="id" value={id} />
              <Field label={f.common.title}><input name="title" required maxLength={200} defaultValue={row.title} className={inputClass} /></Field>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {text("reportNo", r.reportNo, row.report_no, 60)}
                {text("revision", r.revision, row.revision, 20)}
                {text("preparedBy", r.prepared, row.prepared_by, 120)}
                {text("clientName", r.client, row.client_name)}
                {text("projectName", r.project, row.project_name)}
                {text("siteName", r.site, row.site_name)}
              </div>
              {sections.map((s) => (
                <Field key={s.key} label={s.title}>
                  <textarea name={`section-${s.key}`} dir="auto" rows={Math.min(12, Math.max(2, Math.ceil(s.body.length / 90) + s.body.split("\n").length - 1))} maxLength={12000} defaultValue={s.body} className={inputClass} />
                </Field>
              ))}
              <div className="flex flex-wrap gap-2">
                <button type="submit" name="action" value="save" className={ghostButton}>{f.common.save}</button>
                <button type="submit" name="action" value="submit" className={primaryButton}>{r.submit}</button>
              </div>
            </form>
          </Fold>
        )}
      </div>

      <article lang={row.language} dir={row.language === "ar" ? "rtl" : "ltr"} className="print-page rounded-2xl bg-white p-6 text-slate-900 sm:p-10 print:p-0">
        <header className="mb-8 border-b-4 border-[#0b2a5b] pb-6">
          {(logos.company || logos.client) && (
            <div className="mb-8 flex items-center justify-between gap-6">
              {/* Data URLs need no image optimization. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logos.company ? <img src={logos.company} alt="" className="max-h-16 max-w-[45%]" /> : <span />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logos.client && <img src={logos.client} alt="" className="max-h-16 max-w-[45%]" />}
            </div>
          )}
          <p className="text-sm font-semibold text-slate-500">{workspace.name}</p>
          <h1 className="mt-1 text-3xl font-bold text-[#0b2a5b]">{row.title}</h1>
          {row.status !== "approved" && <p className="mt-2 font-bold text-red-700">{own.notApproved}</p>}
          <dl className="mt-6 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {cover.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-32 shrink-0 text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
          <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
            {signatures.map((s) => <div key={s.label} className="border-t border-slate-300 pt-2"><dt className="text-slate-500">{s.label}</dt><dd className="min-h-5 font-medium">{s.name || "—"}</dd><dd className="text-xs text-slate-500">{s.date}</dd></div>)}
          </dl>
        </header>
        {sections.map((s, i) => (
          <section key={s.key} className="mb-7">
            <h2 className="mb-2 break-after-avoid text-lg font-bold text-[#0b2a5b]">{i + 1}. {s.title}</h2>
            {s.body ? <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed">{s.body}</p> : !s.table && <p className="text-sm text-slate-500">{own.noRecords}</p>}
            {s.table && (
              <div className="mt-3 overflow-x-auto print:overflow-visible">
                <table className="w-full border-collapse text-xs">
                  <thead><tr>{s.table.headers.map((h, j) => <th key={j} className="border border-slate-300 bg-[#0b2a5b] px-2 py-1.5 text-start font-semibold text-white">{h}</th>)}</tr></thead>
                  <tbody>{s.table.rows.map((cells, j) => <tr key={j} className="break-inside-avoid even:bg-slate-50">{cells.map((c, n) => <td key={n} className="border border-slate-300 px-2 py-1.5 align-top">{c}</td>)}</tr>)}</tbody>
                </table>
                {s.table.note && <p className="mt-1 text-xs text-slate-500">{s.table.note}</p>}
              </div>
            )}
          </section>
        ))}
        <footer className="border-t border-slate-300 pt-3 text-xs text-slate-500"><p className="font-semibold">{own.dataNotes}</p>{notes.map((n) => <p key={n} className="mt-1">{n}</p>)}</footer>
      </article>
      {editing && <div className="mt-6 print:hidden"><DeleteButton kind="report" id={id} label={f.common.delete} /></div>}
    </div>
  );
}
