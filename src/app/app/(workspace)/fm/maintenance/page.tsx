import Link from "next/link";
import { AppFlash } from "@/components/workspace/flash";
import { ImportForm } from "@/components/fm/client";
import { JobForm } from "@/components/fm/job-form";
import { Chips, Empty, FmHeader, Fold, Pager, Pill, ghostButton, one, pageOf, priorityTone, statusTone, withQuery } from "@/components/fm/ui";
import { inputClass } from "@/components/admin/ui";
import { departmentLabel, isDepartment } from "@/lib/fm/departments";
import { monthPeriod, today } from "@/lib/fm/kpi";
import { fmOptions, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { zonedLocalToUtc } from "@/lib/workspace/time";

const PAGE = 40;

export default async function MaintenancePage({ searchParams }: PageProps<"/app/fm/maintenance">) {
  const sp = await searchParams;
  const { supabase, workspace, user, locale, f, departments, canWrite } = await requireFm();
  const m = f.maintenance;
  const ws = workspace.id;
  const kind = one(sp.kind) === "ppm" || one(sp.kind) === "cm" ? one(sp.kind) : "";
  const status = ["open", "completed", "cancelled"].includes(one(sp.status)) ? one(sp.status) : "";
  const department = isDepartment(sp.department) ? sp.department : "";
  const month = monthPeriod(one(sp.month)) ? one(sp.month) : "";
  const show = one(sp.show) === "overdue" || one(sp.show) === "mine" ? one(sp.show) : "";
  const search = one(sp.q).replace(/[^\p{L}\p{N} ._/-]/gu, "").trim().slice(0, 60);
  const page = pageOf(sp.page);
  const filters = { kind, status, department, month, show, q: search };
  const href = (change: Partial<typeof filters> & { page?: number }) => withQuery("/app/fm/maintenance", { ...filters, ...change });
  const day = today(workspace.timeZone);

  let query = supabase
    .from("fm_work_orders")
    .select("id, kind, reference, title, department, priority, status, planned_date, reported_at, fm_contractors(name), fm_equipment(tag)")
    .eq("workspace_id", ws);
  if (kind) query = query.eq("kind", kind);
  if (status) query = status === "open" ? query.in("status", ["open", "in_progress"]) : query.eq("status", status);
  if (department) query = query.eq("department", department);
  if (show === "overdue") query = query.eq("kind", "ppm").in("status", ["open", "in_progress"]).lt("planned_date", day);
  if (show === "mine") query = query.eq("assigned_to", user.id);
  if (search) query = query.or(`title.ilike.%${search}%,reference.ilike.%${search}%`);
  if (month) {
    const p = monthPeriod(month)!;
    const start = zonedLocalToUtc(`${p.from}T00:00`, workspace.timeZone)!.toISOString();
    const end = new Date(zonedLocalToUtc(`${p.to}T23:59`, workspace.timeZone)!.getTime() + 59_999).toISOString();
    query = query.or(`and(kind.eq.ppm,planned_date.gte.${p.from},planned_date.lte.${p.to}),and(kind.eq.cm,reported_at.gte.${start},reported_at.lte.${end})`);
  }
  const [{ data }, options, { data: members }] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id").range((page - 1) * PAGE, page * PAGE),
    fmOptions(supabase, ws),
    supabase.from("workspace_members").select("user_id, full_name").eq("workspace_id", ws).eq("status", "active").order("full_name"),
  ]);
  const jobs = (data ?? []).slice(0, PAGE);
  const exportHref = (format: string) => withQuery("/api/workspace/fm/jobs-export", { format, kind, department, month });

  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.maintenance} subtitle={m.subtitle}>
        <a href={exportHref("xlsx")} className={ghostButton}>{f.common.downloadExcel}</a>
        <a href={exportHref("csv")} className={ghostButton}>{f.common.downloadCsv}</a>
      </FmHeader>

      {canWrite ? (
        <>
          <Fold title={m.importTitle}>
            <p className="mb-3 text-sm text-slate-400">{m.importHint}</p>
            {/* A file download, not a page. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/api/workspace/fm/template" className="mb-4 inline-block text-sm text-cyan hover:underline">{m.template}</a>
            <ImportForm
              labels={{ importAs: m.importAs, importButton: m.importButton, importUnmatched: m.importUnmatched, reasons: m.reasons }}
              errors={f.documents.errors}
              common={f.common}
              kinds={f.kinds}
              t={{ done: m.importDone, problems: m.importProblems, missing: m.importMissing, row: m.importRow }}
            />
          </Fold>
          <Fold title={m.addTitle}>
            <JobForm f={f} locale={locale} timeZone={workspace.timeZone} departments={departments} contractors={options.contractors.filter((c) => c.is_active)} equipment={options.equipment} members={(members ?? []).map((x) => ({ id: x.user_id, name: x.full_name || "—" }))} />
          </Fold>
        </>
      ) : <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}

      <div className="mb-4 space-y-3">
        <Chips
          items={[
            { href: href({ kind: "", show: "", status: "" }), label: f.common.all, on: !kind && !show && !status },
            { href: href({ kind: kind === "ppm" ? "" : "ppm" }), label: f.kinds.ppm, on: kind === "ppm" },
            { href: href({ kind: kind === "cm" ? "" : "cm" }), label: f.kinds.cm, on: kind === "cm" },
            { href: href({ status: status === "open" ? "" : "open" }), label: f.workStatuses.open, on: status === "open" },
            { href: href({ status: status === "completed" ? "" : "completed" }), label: f.workStatuses.completed, on: status === "completed" },
            { href: href({ show: show === "overdue" ? "" : "overdue" }), label: m.onlyOverdue, on: show === "overdue" },
            { href: href({ show: show === "mine" ? "" : "mine" }), label: m.onlyMine, on: show === "mine" },
          ]}
        />
        <form className="flex flex-wrap gap-2">
          {(["kind", "status", "show"] as const).map((n) => filters[n] && <input key={n} type="hidden" name={n} value={filters[n]} />)}
          <input name="q" defaultValue={search} placeholder={f.common.search} aria-label={f.common.search} className={`${inputClass} sm:!w-52`} />
          <select name="department" defaultValue={department} aria-label={f.common.department} className={`${inputClass} sm:!w-48`}>
            <option value="">{f.common.department}: {f.common.all}</option>
            {departments.map((d) => <option key={d} value={d}>{departmentLabel(d, locale)}</option>)}
          </select>
          <input type="month" name="month" defaultValue={month} aria-label={f.common.month} className={`${inputClass} sm:!w-44`} />
          <button type="submit" className={ghostButton}>{f.common.filter}</button>
        </form>
      </div>

      {jobs.length === 0 ? <Empty>{m.empty}</Empty> : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {jobs.map((j) => {
            const overdue = j.kind === "ppm" && ["open", "in_progress"].includes(j.status) && j.planned_date && j.planned_date < day;
            const contractor = (j.fm_contractors as unknown as { name: string } | null)?.name;
            const tag = (j.fm_equipment as unknown as { tag: string } | null)?.tag;
            return (
              <li key={j.id}>
                <Link href={`/app/fm/maintenance/${j.id}`} className="block px-4 py-3 hover:bg-white/[0.04]">
                  <span className="flex flex-wrap items-center gap-2">
                    <Pill>{String(j.kind).toUpperCase()}</Pill>
                    <span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium">{j.title}</span>
                    {overdue && <Pill tone="bad">{m.overdue}</Pill>}
                    {j.priority !== "normal" && <Pill tone={priorityTone(j.priority)}>{f.priorities[j.priority as "high"]}</Pill>}
                    <Pill tone={statusTone(j.status)}>{f.workStatuses[j.status as "open"]}</Pill>
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {[j.reference, departmentLabel(j.department, locale), tag, contractor, j.planned_date ?? j.reported_at?.slice(0, 10)].filter(Boolean).join(" · ")}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} more={(data?.length ?? 0) > PAGE} href={(p) => href({ page: p })} f={f} />
    </div>
  );
}
