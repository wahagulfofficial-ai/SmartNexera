import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/admin/ui";
import { FmHeader, KpiTiles, MonthNav, Pill, one, priorityTone, statusTone, withQuery } from "@/components/fm/ui";
import { DEPARTMENT_PACKS, DOC_TYPE_LABELS, departmentLabel, isDepartment, type DocType } from "@/lib/fm/departments";
import { currentMonth, monthPeriod, shiftMonth, sumKpis } from "@/lib/fm/kpi";
import { kpiRows, requireFm } from "@/lib/fm/server";

export default async function DepartmentPage({ params, searchParams }: PageProps<"/app/fm/departments/[department]">) {
  const { department: d } = await params;
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments } = await requireFm();
  if (!isDepartment(d) || !departments.includes(d)) notFound();
  const ws = workspace.id;
  const thisMonth = currentMonth(workspace.timeZone);
  const month = monthPeriod(one(sp.month)) && one(sp.month) <= thisMonth ? one(sp.month) : thisMonth;
  const path = `/app/fm/departments/${d}`;
  const pack = DEPARTMENT_PACKS[d];

  const [now, before, { data: settings }, { data: jobs }, { data: observations }, { data: docs }] = await Promise.all([
    kpiRows(supabase, ws, monthPeriod(month)!),
    kpiRows(supabase, ws, monthPeriod(shiftMonth(month, -1))!),
    supabase.from("fm_settings").select("ppm_target, cm_target").eq("workspace_id", ws).maybeSingle(),
    supabase.from("fm_work_orders").select("id, kind, title, priority, status, planned_date, reported_at").eq("workspace_id", ws).eq("department", d).in("status", ["open", "in_progress"]).order("planned_date", { nullsFirst: false }).order("reported_at").limit(12),
    supabase.from("fm_observations").select("id, title, priority, status").eq("workspace_id", ws).eq("department", d).neq("status", "closed").order("target_date", { nullsFirst: false }).limit(8),
    supabase.from("fm_documents").select("id, file_name, doc_type").eq("workspace_id", ws).eq("department", d).order("created_at", { ascending: false }).limit(8),
  ]);
  const own = (rows: typeof now) => sumKpis(rows.filter((r) => r.department === d));
  const target = (v: unknown) => (v == null ? null : Number(v));

  return (
    <div>
      <FmHeader title={departmentLabel(d, locale)} subtitle={pack.summary[locale] ?? pack.summary.en}>
        <MonthNav month={month} max={thisMonth} href={(m) => withQuery(path, { month: m === thisMonth ? null : m })} f={f} />
      </FmHeader>
      <Card className="mb-6 !border-cyan/25">
        <h2 className="mb-3 font-semibold">{f.department.assistant}</h2>
        <div className="flex flex-wrap gap-2">
          {(pack.starters[locale] ?? pack.starters.en).map((s) => (
            <Link key={s} href={withQuery("/app", { ask: s })} className="rounded-full border border-white/10 px-3 py-1.5 text-sm text-slate-300 hover:border-cyan/40 hover:text-white">{s}</Link>
          ))}
        </div>
      </Card>
      <KpiTiles k={own(now)} last={own(before)} targets={{ ppm: target(settings?.ppm_target), cm: target(settings?.cm_target) }} f={f} />
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold"><Link href={withQuery("/app/fm/maintenance", { department: d })} className="hover:text-cyan">{f.department.openJobs}</Link></h2>
          {!jobs?.length ? <p className="text-sm text-slate-400">{f.common.none}</p> : (
            <ul className="divide-y divide-white/5 text-sm">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/app/fm/maintenance/${j.id}`} className="flex flex-wrap items-center gap-2 py-2 hover:text-cyan">
                    <Pill>{String(j.kind).toUpperCase()}</Pill><span className="min-w-0 flex-1 break-words">{j.title}</span>
                    <Pill tone={priorityTone(j.priority)}>{f.priorities[j.priority as "high"]}</Pill>
                    <span className="text-xs text-slate-500" dir="ltr">{j.planned_date ?? j.reported_at?.slice(0, 10) ?? ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold"><Link href={withQuery("/app/fm/observations", { department: d })} className="hover:text-cyan">{f.tabs.observations}</Link></h2>
          {!observations?.length ? <p className="text-sm text-slate-400">{f.common.none}</p> : (
            <ul className="divide-y divide-white/5 text-sm">
              {observations.map((o) => <li key={o.id} className="flex items-center gap-2 py-2"><span className="min-w-0 flex-1 break-words">{o.title}</span><Pill tone={statusTone(o.status)}>{f.observationStatuses[o.status as "open"]}</Pill></li>)}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold"><Link href={withQuery("/app/fm/documents", { department: d })} className="hover:text-cyan">{f.tabs.documents}</Link></h2>
          {!docs?.length ? <p className="text-sm text-slate-400">{f.common.none}</p> : (
            <ul className="divide-y divide-white/5 text-sm">
              {docs.map((x) => <li key={x.id}><Link href={`/app/fm/documents/${x.id}`} className="flex justify-between gap-2 py-2 hover:text-cyan"><span className="min-w-0 truncate">{x.file_name}</span><span className="shrink-0 text-xs text-slate-500">{DOC_TYPE_LABELS[x.doc_type as DocType][locale]}</span></Link></li>)}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
