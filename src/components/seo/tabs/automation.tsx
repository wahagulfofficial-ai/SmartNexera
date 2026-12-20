import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import { approveMonitoring, shareReport, updateSettings } from "@/app/seo/actions";
import { RunButton } from "../run-button";
import { AUTOMATION_TASKS } from "@/lib/seo/automation";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
import { Card, Empty, Field, SectionTitle, SubmitButton, Table, Td, inputClass } from "../ui";

export const AUTO_TASKS: [string, string][] = [["meta_title", "SEO title drafts"], ["meta_description", "Meta description drafts"], ["heading", "Heading suggestions"], ["image_alt", "Approved image alt text"], ["internal_links", "Internal link suggestions"], ["structured_data", "Approved structured data"], ["content_draft", "Content drafts"], ["sitemap", "Approved sitemap updates"]];

export async function AutomationTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: s }, { data: runs }] = await Promise.all([
    supabase.from("seo_website_settings").select("*").eq("website_id", site.id).single(),
    supabase.from("seo_automation_runs").select("*").eq("website_id", site.id).order("started_at", { ascending: false }).limit(60),
  ]);
  return (
    <div className="space-y-6">
      {s && (
        <Card>
          <form action={approveMonitoring} className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <input type="hidden" name="website" value={site.id} /><input type="hidden" name="back" value="automation" />
            <input type="hidden" name="approve" value={s.monitoring_approved_at ? "0" : "1"} />
            <p>{s.monitoring_approved_at ? <span className="text-emerald-300">Monitoring approved {fmtDateTime(s.monitoring_approved_at)}: scheduled tasks run as set below.</span> : <span className="text-amber-200">Monitoring is not approved yet: nothing runs on a schedule for this website.</span>}</p>
            {can.manage && <SubmitButton>{s.monitoring_approved_at ? "Pause all scheduled monitoring" : "Approve and start monitoring"}</SubmitButton>}
          </form>
        </Card>
      )}
      {s && (
        <Card>
          <form action={updateSettings} className="space-y-5">
            <input type="hidden" name="website" value={site.id} /><input type="hidden" name="back" value={`/seo/w/${site.id}/automation`} />
            <fieldset disabled={!can.manage} className="space-y-5">
              <div>
                <p className="mb-2 font-semibold">Operating mode</p>
                <label className="mb-1 flex items-start gap-2 text-sm"><input type="radio" name="mode" value="recommend" defaultChecked={s.mode === "recommend"} className="mt-1" /> <span><strong>Mode A: Recommendation.</strong> The AI analyzes the website, identifies issues and prepares suggested changes with before and after values. Every suggestion waits for approval.</span></label>
                <label className="flex items-start gap-2 text-sm"><input type="radio" name="mode" value="controlled" defaultChecked={s.mode === "controlled"} className="mt-1" /> <span><strong>Mode B: Controlled automation.</strong> Low-risk change types you tick below are approved automatically (metadata drafts, approved alt text, internal link suggestions, content drafts, structured data, sitemap updates; SEO reports are always generated on schedule). URL changes, deleting pages, robots.txt, canonicals, publishing, redirects, security and access settings always wait for a named person (enforced in the database). Important website content is never published or overwritten without that approval, and every change keeps its history and can be rolled back.</span></label>
                <div className="mt-2 grid gap-1 ps-6 text-sm sm:grid-cols-2">{AUTO_TASKS.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="allowed_auto_tasks" value={k} defaultChecked={(s.allowed_auto_tasks as string[]).includes(k)} /> {l}</label>)}</div>
              </div>
              <div>
                <p className="mb-2 font-semibold">Schedules for {site.name}</p>
                <p className="mb-3 text-xs text-slate-500">The scheduler runs once a day (03:00 UTC). Untick a task to stop it for this website only. Tasks that need something missing (Google, verification, AI key) are recorded as skipped with the reason.</p>
                <div className="grid gap-4 md:grid-cols-3 text-sm">
                  {(["daily", "weekly", "monthly"] as const).map((sch) => (
                    <div key={sch} className="rounded-xl border border-white/10 p-3">
                      <label className="flex items-center gap-2 font-semibold capitalize"><input type="checkbox" name={`${sch}_enabled`} defaultChecked={s[`${sch}_enabled`]} /> {sch} tasks</label>
                      {sch === "weekly" && <label className="mt-2 flex items-center gap-2 text-xs text-slate-400">Every <select name="weekly_day" defaultValue={s.weekly_day ?? 1} className="rounded border border-white/15 bg-transparent px-1 py-0.5">{DAYS.map((d, i) => <option key={d} value={i} className="bg-slate-900">{d}</option>)}</select> (UTC)</label>}
                      {sch === "monthly" && <label className="mt-2 flex items-center gap-2 text-xs text-slate-400">On day <input name="monthly_day" type="number" min={1} max={28} defaultValue={s.monthly_day ?? 1} className="w-14 rounded border border-white/15 bg-transparent px-1 py-0.5" /> of each month</label>}
                      <ul className="mt-2 space-y-1">
                        {AUTOMATION_TASKS.filter((t) => t.schedule === sch).map((t) => (
                          <li key={t.key}><label className="flex items-start gap-2 text-xs"><input type="checkbox" name="tasks" value={t.key} defaultChecked={!((s.disabled_tasks as string[] | null) ?? []).includes(t.key)} className="mt-0.5" /> <span>{t.label}{t.needs && <span className="text-slate-500"> · needs {t.needs}</span>}</span></label></li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-4">
                <Field label="Traffic drop alert (%)" hint="Last 7 days vs previous 7"><input name="traffic_drop_pct" type="number" min={5} max={90} defaultValue={s.traffic_drop_pct} className={inputClass} /></Field>
                <Field label="Alert email" hint="Critical alerts (needs RESEND_API_KEY)"><input name="notify_email" type="email" defaultValue={s.notify_email ?? ""} className={inputClass} /></Field>
                <Field label="Max pages per audit"><input name="crawl_max_pages" type="number" min={1} max={500} defaultValue={s.crawl_max_pages} className={inputClass} /></Field>
                <Field label="Delay between pages (ms)" hint="robots.txt Crawl-delay wins if higher"><input name="crawl_delay_ms" type="number" min={200} max={10000} defaultValue={s.crawl_delay_ms} className={inputClass} /></Field>
              </div>
              {can.manage && <SubmitButton>Save automation settings</SubmitButton>}
            </fieldset>
          </form>
        </Card>
      )}
      <SectionTitle>Run history</SectionTitle>
      {!runs?.length ? <Empty>No runs yet. Scheduled runs start after the cron job is set up (see the administrator manual) and the website is verified.</Empty> : (
        <Table head={["When", "Schedule", "Task", "Status", "Detail"]}>
          {runs.map((r) => <tr key={r.id}><Td className="text-xs">{fmtDateTime(r.started_at)}</Td><Td className="text-xs">{r.schedule}</Td><Td className="text-xs">{r.task.replace(/_/g, " ")}</Td><Td className={`text-xs ${r.status === "failed" ? "text-red-300" : r.status === "warning" ? "text-amber-200" : "text-emerald-300"}`}>{r.status}</Td><Td className="text-xs text-slate-400">{r.detail}{r.data ? <details><summary className="cursor-pointer text-slate-500">Details</summary><pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap text-[11px]">{JSON.stringify(r.data, null, 1).slice(0, 4000)}</pre></details> : null}</Td></tr>)}
        </Table>
      )}
    </div>
  );
}

export async function ReportsTab({ ctx }: TabProps) {
  const { supabase, site, can, role } = ctx;
  const { data: reports } = await supabase.from("seo_reports").select("id, kind, period, period_start, period_end, generated_at, shared_with_client").eq("website_id", site.id).order("generated_at", { ascending: false }).limit(100);
  return (
    <div className="space-y-6">
      {can.manage && (
        <Card>
          <p className="mb-3 font-semibold">Generate a report</p>
          <div className="flex flex-wrap gap-3">
            {(["daily", "weekly", "monthly"] as const).map((p) => <RunButton key={p} websiteId={site.id} job="report" params={{ kind: "seo", period: p }} label={`SEO report (${p})`} busyLabel="Building…" variant="ghost" />)}
            {(["daily", "weekly", "monthly"] as const).map((p) => <RunButton key={`s-${p}`} websiteId={site.id} job="report" params={{ kind: "security", period: p }} label={`Security report (${p})`} busyLabel="Building…" variant="ghost" />)}
          </div>
          <p className="mt-2 text-xs text-slate-500">Each report records its period, data sources, generation date and any missing-data limitations. Daily, weekly and monthly reports are also generated automatically on the schedule set in the Automation tab (each one can be switched off there). Download any report as PDF or Excel.</p>
        </Card>
      )}
      {role === "client" && <p className="text-sm text-slate-400">Reports shared with you by {site.name}&apos;s SEO team.</p>}
      {!reports?.length ? <Empty>No reports yet.</Empty> : (
        <Table head={["Report", "Period", "Generated", "Download", ...(can.manage ? ["Client access"] : [])]}>
          {reports.map((r) => (
            <tr key={r.id}>
              <Td className="font-medium">{r.kind === "seo" ? "SEO report" : "Security report"} <span className="text-xs capitalize text-slate-500">{r.period}</span></Td>
              <Td className="text-xs">{r.period_start} → {r.period_end}</Td>
              <Td className="text-xs">{fmtDateTime(r.generated_at)}</Td>
              <Td><a href={`/api/seo/reports/${r.id}?format=pdf`} className="me-3 text-cyan hover:underline">PDF</a><a href={`/api/seo/reports/${r.id}?format=xlsx`} className="text-cyan hover:underline">Excel</a></Td>
              {can.manage && <Td><form action={shareReport}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="report" value={r.id} /><input type="hidden" name="share" value={r.shared_with_client ? "0" : "1"} /><button className="rounded border border-white/15 px-2 py-1 text-xs">{r.shared_with_client ? "Approved for clients · withdraw" : "Approve for client view"}</button></form></Td>}
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
