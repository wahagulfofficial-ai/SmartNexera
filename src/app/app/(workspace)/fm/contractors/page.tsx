import Link from "next/link";
import { AppFlash } from "@/components/workspace/flash";
import { DeleteButton } from "@/components/fm/delete-button";
import { DepartmentField, Empty, FmHeader, Fold, MonthNav, Pill, one, withQuery } from "@/components/fm/ui";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { completeness, reportedKpis, type ReportAnalysis } from "@/lib/fm/analysis";
import { departmentLabel, type Department } from "@/lib/fm/departments";
import type { FmDictionary } from "@/lib/fm/i18n";
import { currentMonth, groupKpis, monthPeriod } from "@/lib/fm/kpi";
import { kpiRows, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { saveContractor } from "../../../fm-actions";

type Row = { id: string; name: string; department: string | null; contact: string | null; notes: string | null; is_active: boolean };

function ContractorForm({ row, f, locale, departments }: { row?: Row; f: FmDictionary; locale: "en" | "ar"; departments: Department[] }) {
  const c = f.contractors;
  return (
    <form action={saveContractor} className="space-y-3">
      {row && <input type="hidden" name="id" value={row.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={c.name}><input name="name" required minLength={2} maxLength={160} defaultValue={row?.name} className={inputClass} /></Field>
        <DepartmentField departments={departments} value={row ? row.department : null} locale={locale} f={f} />
        <Field label={c.contact}><input name="contact" maxLength={300} defaultValue={row?.contact ?? ""} className={inputClass} /></Field>
        <Field label={f.common.status}>
          <select name="active" defaultValue={row && !row.is_active ? "0" : "1"} className={inputClass}><option value="1">{c.active}</option><option value="0">{c.inactive}</option></select>
        </Field>
      </div>
      <Field label={f.common.notes}><textarea name="notes" rows={2} maxLength={2000} defaultValue={row?.notes ?? ""} className={inputClass} /></Field>
      <SubmitButton>{row ? f.common.save : f.common.add}</SubmitButton>
    </form>
  );
}

export default async function ContractorsPage({ searchParams }: PageProps<"/app/fm/contractors">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, canWrite, isManager } = await requireFm();
  const c = f.contractors;
  const ws = workspace.id;
  const thisMonth = currentMonth(workspace.timeZone);
  const month = monthPeriod(one(sp.month)) && one(sp.month) <= thisMonth ? one(sp.month) : thisMonth;
  const [{ data }, rows, { data: reports }] = await Promise.all([
    supabase.from("fm_contractors").select("*").eq("workspace_id", ws).order("is_active", { ascending: false }).order("name"),
    kpiRows(supabase, ws, monthPeriod(month)!),
    supabase.from("fm_documents").select("id, file_name, contractor_id, period_month, analysis").eq("workspace_id", ws).not("contractor_id", "is", null).not("analysis", "is", null).order("period_month", { ascending: false, nullsFirst: false }).order("analysed_at", { ascending: false }).limit(300),
  ]);
  const recorded = groupKpis(rows, "contractor_id");
  const list = (data ?? []) as Row[];
  const show = (v: number | null | undefined, unit = "%") => (v === null || v === undefined ? <span className="font-normal text-slate-500">{f.common.noData}</span> : `${v}${unit}`);

  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.contractors} subtitle={c.subtitle}>
        <MonthNav month={month} max={thisMonth} href={(m) => withQuery("/app/fm/contractors", { month: m === thisMonth ? null : m })} f={f} />
      </FmHeader>
      {isManager && canWrite && <Fold title={c.addTitle}><ContractorForm f={f} locale={locale} departments={departments} /></Fold>}
      {list.length === 0 ? <Empty>{c.empty}</Empty> : (
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((x) => {
            const k = recorded.get(x.id);
            const own = (reports ?? []).filter((r) => r.contractor_id === x.id);
            const current = own.find((r) => r.period_month === `${month}-01`);
            const a = current?.analysis as ReportAnalysis | undefined;
            const r = a && reportedKpis(a);
            const lines: [string, number | null | undefined, number | null | undefined][] = [
              [f.kpi.ppmCompliance, k?.ppmCompliance, r?.ppmCompliance],
              [f.kpi.cmClosure, k?.cmClosureRate, r?.cmClosureRate],
            ];
            const done = a && completeness(a);
            return (
              <Card key={x.id} className={x.is_active ? "" : "opacity-60"}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <h2 className="min-w-0 flex-1 break-words font-semibold">{x.name}</h2>
                  <Pill>{departmentLabel(x.department, locale)}</Pill>
                  {!x.is_active && <Pill>{c.inactive}</Pill>}
                </div>
                <table className="w-full text-sm">
                  <thead><tr className="align-bottom text-xs text-slate-400"><th /><th className="pb-1.5 text-start font-medium">{c.recorded}</th><th className="pb-1.5 text-start font-medium">{c.reported}</th></tr></thead>
                  <tbody>
                    {lines.map(([label, mine, theirs]) => {
                      const differs = mine != null && theirs != null && Math.abs(mine - theirs) >= 1;
                      return (
                        <tr key={label} className="border-t border-white/5">
                          <td className="py-2 pe-2 text-slate-300">{label}</td><td className="py-2 pe-2 font-semibold">{show(mine)}</td>
                          <td className="py-2 font-semibold">{show(theirs)}{differs && <span className="mt-0.5 block text-xs font-normal text-amber-200">{c.difference}</span>}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t border-white/5"><td className="py-2 pe-2 text-slate-300">{f.kpi.sla}</td><td className="py-2 font-semibold">{show(k?.slaCompliance)}</td><td /></tr>
                    <tr className="border-t border-white/5"><td className="py-2 pe-2 text-slate-300">{f.kpi.response}</td><td className="py-2 font-semibold">{k?.avgResponseHours == null ? show(null) : f.kpi.hours(k.avgResponseHours)}</td><td /></tr>
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-slate-400">{current ? <>{c.completeness}: {show(done)} · <Link href={`/app/fm/documents/${current.id}`} className="text-cyan hover:underline">{current.file_name}</Link></> : c.noReport}</p>
                {own.length > 1 && (
                  <details className="mt-2 text-xs text-slate-400">
                    <summary className="cursor-pointer">{c.history} ({own.length})</summary>
                    <ul className="mt-1 space-y-1">
                      {own.map((d) => {
                        const h = reportedKpis(d.analysis as ReportAnalysis);
                        return <li key={d.id}><Link href={`/app/fm/documents/${d.id}`} className="hover:text-cyan">{d.period_month?.slice(0, 7) ?? "—"} · PPM {h.ppmCompliance === null ? "—" : `${h.ppmCompliance}%`} · CM {h.cmClosureRate === null ? "—" : `${h.cmClosureRate}%`}</Link></li>;
                      })}
                    </ul>
                  </details>
                )}
                {isManager && canWrite && (
                  <details className="mt-3 border-t border-white/5 pt-3">
                    <summary className="cursor-pointer text-sm text-slate-300">{f.common.edit}</summary>
                    <div className="mt-3 space-y-3"><ContractorForm row={x} f={f} locale={locale} departments={departments} /><DeleteButton kind="contractor" id={x.id} label={f.common.delete} /></div>
                  </details>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
