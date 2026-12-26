import Link from "next/link";
import { FileText, FileUp, Wrench, type LucideIcon } from "lucide-react";
import { Card } from "@/components/admin/ui";
import { AppFlash } from "@/components/workspace/flash";
import { FmHeader, KpiTiles, MonthNav, Pill, one, priorityTone, withQuery } from "@/components/fm/ui";
import { DEPARTMENT_PACKS, DOC_TYPE_LABELS, departmentLabel, type DocType } from "@/lib/fm/departments";
import { currentMonth, groupKpis, monthPeriod, shiftMonth, sumKpis, today, type Kpis } from "@/lib/fm/kpi";
import { kpiRows, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";

function Meter({ value, className }: { value: number | null; className: string }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden>
      {value !== null && <span className={`block h-full rounded-full ${className}`} style={{ width: `${Math.min(100, value)}%` }} />}
    </span>
  );
}

export default async function FmOverviewPage({ searchParams }: PageProps<"/app/fm">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, isManager } = await requireFm();
  const ws = workspace.id;
  const thisMonth = currentMonth(workspace.timeZone);
  const month = monthPeriod(one(sp.month)) && one(sp.month) <= thisMonth ? one(sp.month) : thisMonth;
  const period = monthPeriod(month)!;
  const months = [5, 4, 3, 2, 1, 0].map((n) => shiftMonth(month, -n));
  const day = today(workspace.timeZone);

  const [monthly, { data: undated }, { data: repeat }, { data: settings }, { data: due }, { data: urgent }, { data: docs }, { count: jobs }, { count: docCount }, { count: equipmentCount }] =
    await Promise.all([
      Promise.all(months.map((m) => kpiRows(supabase, ws, monthPeriod(m)!))),
      supabase.rpc("fm_undated", { ws }),
      supabase.rpc("fm_repeat_failures", { ws, p_from: period.from, p_to: period.to }),
      supabase.from("fm_settings").select("ppm_target, cm_target").eq("workspace_id", ws).maybeSingle(),
      supabase.from("fm_work_orders").select("id, kind, reference, title, department, priority, planned_date, reported_at").eq("workspace_id", ws).eq("kind", "ppm").in("status", ["open", "in_progress"]).lt("planned_date", day).order("planned_date").limit(8),
      supabase.from("fm_work_orders").select("id, kind, reference, title, department, priority, planned_date, reported_at").eq("workspace_id", ws).eq("kind", "cm").in("status", ["open", "in_progress"]).in("priority", ["high", "critical"]).order("reported_at").limit(8),
      supabase.from("fm_documents").select("id, file_name, doc_type, department").eq("workspace_id", ws).order("created_at", { ascending: false }).limit(5),
      supabase.from("fm_work_orders").select("id", { count: "exact", head: true }).eq("workspace_id", ws),
      supabase.from("fm_documents").select("id", { count: "exact", head: true }).eq("workspace_id", ws),
      supabase.from("fm_equipment").select("id", { count: "exact", head: true }).eq("workspace_id", ws),
    ]);
  const rows = monthly[5];
  const k = sumKpis(rows);
  const byDepartment = groupKpis(rows, "department");
  const targets = { ppm: settings?.ppm_target == null ? null : Number(settings.ppm_target), cm: settings?.cm_target == null ? null : Number(settings.cm_target) };
  const u = (undated as { ppm: number; cm: number }[] | null)?.[0];
  const outstanding = [...(urgent ?? []), ...(due ?? [])];
  const fresh = !jobs;
  const steps: { href: string; label: string; icon: LucideIcon; done: boolean }[] = [
    { href: "/app/fm/maintenance", label: f.overview.startImport, icon: FileUp, done: !!jobs },
    { href: "/app/fm/documents", label: f.overview.startDocuments, icon: FileText, done: !!docCount },
    { href: "/app/fm/equipment", label: f.overview.startEquipment, icon: Wrench, done: !!equipmentCount },
  ];
  const cell = (v: number | null) => (v === null ? <span className="text-slate-500">{f.common.noData}</span> : `${v}%`);
  const stat = (d: Kpis | undefined, what: "ppm" | "cm") => cell(d ? (what === "ppm" ? d.ppmCompliance : d.cmClosureRate) : null);

  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.title} subtitle={f.overview.subtitle}>
        <MonthNav month={month} max={thisMonth} href={(m) => withQuery("/app/fm", { month: m === thisMonth ? null : m })} f={f} />
      </FmHeader>

      {fresh && (
        <Card className="mb-6 !border-cyan/25">
          <h2 className="font-semibold">{f.overview.startTitle}</h2>
          <p className="mb-3 mt-1 text-sm text-slate-400">{f.overview.startBody}</p>
          <ul className="grid gap-2 md:grid-cols-3">
            {steps.map(({ href, label, icon: Icon, done }) => (
              <li key={href}>
                <Link href={href} className="flex h-full items-center gap-3 rounded-xl border border-white/10 p-3 text-sm hover:border-cyan/40">
                  <Icon className={`h-5 w-5 shrink-0 ${done ? "text-emerald-300" : "text-cyan"}`} /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!fresh && <KpiTiles k={k} last={sumKpis(monthly[4])} targets={targets} f={f} />}
      {u && Number(u.ppm) + Number(u.cm) > 0 && <p className="mt-3 text-sm text-amber-200">{f.overview.undated(Number(u.ppm), Number(u.cm))}</p>}

      <h2 className="mb-3 mt-8 text-lg font-semibold">{f.overview.byDepartment}</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {departments.map((d) => {
          const s = byDepartment.get(d);
          return (
            <Link key={d} href={withQuery(`/app/fm/departments/${d}`, { month: month === thisMonth ? null : month })} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 hover:border-cyan/40">
              <p className="font-semibold">{departmentLabel(d, locale)}</p>
              <p className="mt-0.5 text-xs text-slate-500">{DEPARTMENT_PACKS[d].summary[locale] ?? DEPARTMENT_PACKS[d].summary.en}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-xs text-slate-400">PPM</dt><dd className="font-semibold">{stat(s, "ppm")}</dd></div>
                <div><dt className="text-xs text-slate-400">CM</dt><dd className="font-semibold">{stat(s, "cm")}</dd></div>
              </dl>
            </Link>
          );
        })}
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        {!fresh && (
          <Card>
            <h2 className="mb-3 font-semibold">{f.overview.trend}</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-start text-xs text-slate-400"><th className="pb-2 text-start font-medium">{f.common.month}</th><th className="pb-2 text-start font-medium">{f.kpi.ppmCompliance}</th><th className="pb-2 text-start font-medium">{f.kpi.cmClosure}</th></tr></thead>
              <tbody>
                {months.map((m, i) => {
                  const s = sumKpis(monthly[i]);
                  return (
                    <tr key={m} className="border-t border-white/5">
                      <td className="py-2 pe-3" dir="ltr">{m}</td>
                      <td className="w-2/5 py-2 pe-4">{cell(s.ppmCompliance)}<Meter value={s.ppmCompliance} className="bg-cyan" /></td>
                      <td className="w-2/5 py-2">{cell(s.cmClosureRate)}<Meter value={s.cmClosureRate} className="bg-violet-400" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}
        <Card>
          <h2 className="mb-3 font-semibold">{f.overview.outstanding}</h2>
          {outstanding.length === 0 ? <p className="text-sm text-slate-400">{f.overview.noOutstanding}</p> : (
            <ul className="divide-y divide-white/5">
              {outstanding.map((j) => (
                <li key={j.id}>
                  <Link href={`/app/fm/maintenance/${j.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm hover:text-cyan">
                    <Pill>{String(j.kind).toUpperCase()}</Pill>
                    <span className="min-w-0 flex-1 break-words">{j.title}</span>
                    {j.priority !== "normal" && <Pill tone={priorityTone(j.priority)}>{f.priorities[j.priority as "high"]}</Pill>}
                    <span className="text-xs text-slate-500" dir="ltr">{j.kind === "ppm" ? j.planned_date : j.reported_at?.slice(0, 10)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">{f.overview.repeat}</h2>
          {!(repeat as unknown[] | null)?.length ? <p className="text-sm text-slate-400">{f.overview.noRepeat}</p> : (
            <ul className="divide-y divide-white/5 text-sm">
              {(repeat as { equipment_id: string; tag: string; name: string; failures: number }[]).slice(0, 8).map((r) => (
                <li key={r.equipment_id} className="flex justify-between gap-2 py-2"><span>{r.tag} · {r.name}</span><Pill tone="warn">{r.failures}</Pill></li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">{f.overview.recentDocuments}</h2>
          {!docs?.length ? <p className="text-sm text-slate-400">{f.common.noData}</p> : (
            <ul className="divide-y divide-white/5 text-sm">
              {docs.map((d) => (
                <li key={d.id}>
                  <Link href={`/app/fm/documents/${d.id}`} className="block py-2 hover:text-cyan">
                    <span className="block truncate">{d.file_name}</span>
                    <span className="text-xs text-slate-500">{DOC_TYPE_LABELS[d.doc_type as DocType][locale]} · {departmentLabel(d.department, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {isManager && !fresh && <Link href="/app/fm/reports" className="mt-6 inline-block text-sm text-cyan hover:underline">{f.reports.generateTitle}</Link>}
    </div>
  );
}
