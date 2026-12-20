import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import { TASK_STATUSES, TASK_STATUS_LABELS, isOverdue, type TaskStatus } from "@/lib/seo/tasks";
import { createTask, deleteTask, importTasks, updateTask } from "@/app/seo/actions";
import { Card, Empty, PriorityBadge, SectionTitle, Stat } from "../ui";

type TaskRow = {
  id: number; title: string; detail: string | null; priority: string; status: TaskStatus; source: string;
  assignee_id: string | null; due_date: string | null; created_at: string; completed_at: string | null;
};

const SOURCE_LABELS: Record<string, string> = { manual: "Added by hand", issue: "From the SEO audit", strategy: "From the 90-day strategy", ai: "Suggested by AI" };
const input = "rounded-lg border border-white/10 bg-navy px-3 py-2 text-sm text-white placeholder:text-slate-500";

/** SEO task list for one website (spec §18): who does what, by when. */
export async function TasksTab({ ctx, sp }: TabProps) {
  const { supabase, site, can, user, role } = ctx;
  const [{ data: rows }, { data: members }, { data: access }, { data: strategy }] = await Promise.all([
    supabase.from("seo_tasks").select("id, title, detail, priority, status, source, assignee_id, due_date, created_at, completed_at").eq("website_id", site.id).order("created_at", { ascending: false }).limit(500),
    supabase.from("seo_members").select("id, user_id, role, full_name, email").eq("org_id", site.org_id).eq("status", "active"),
    supabase.from("seo_website_access").select("member_id").eq("website_id", site.id),
    supabase.from("seo_strategies").select("plan").eq("website_id", site.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const tasks = (rows ?? []) as TaskRow[];
  const allowed = new Set((access ?? []).map((a) => a.member_id));
  const people = (members ?? []).filter((m) => m.role !== "client" && (m.role === "owner" || allowed.has(m.id)));
  const name = (uid: string | null) => {
    if (!uid) return "Unassigned";
    const m = (members ?? []).find((x) => x.user_id === uid);
    return m ? m.full_name || m.email || "Member" : "Former member";
  };
  const today = new Date().toISOString().slice(0, 10);
  const filter = typeof sp.show === "string" ? sp.show : "open";
  const shown = tasks.filter((t) =>
    filter === "mine" ? t.assignee_id === user.id && (t.status === "todo" || t.status === "in_progress")
      : filter === "all" ? true
      : t.status === "todo" || t.status === "in_progress");
  const months = ((strategy?.plan as { months?: { month: number; theme: string }[] } | null)?.months ?? []);
  const count = (s: TaskStatus) => tasks.filter((t) => t.status === s).length;
  const overdue = tasks.filter((t) => isOverdue(t.status, t.due_date, today)).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="To do" value={count("todo")} />
        <Stat label="In progress" value={count("in_progress")} />
        <Stat label="Overdue" value={overdue} />
        <Stat label="Done" value={count("done")} />
      </div>

      {can.analyst && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <SectionTitle>Add a task</SectionTitle>
            <form action={createTask} className="space-y-3">
              <input type="hidden" name="website" value={site.id} />
              <input name="title" required maxLength={300} placeholder="What needs to be done" className={`${input} w-full`} />
              <textarea name="detail" maxLength={4000} rows={2} placeholder="Details, links, acceptance notes (optional)" className={`${input} w-full`} />
              <div className="flex flex-wrap gap-2">
                <select name="priority" defaultValue="medium" className={input}>
                  {["critical", "high", "medium", "low"].map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
                </select>
                <select name="assignee" defaultValue="" className={input}>
                  <option value="">Unassigned</option>
                  {people.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name || m.email}</option>)}
                </select>
                <input type="date" name="due" className={input} aria-label="Due date" />
                <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold">Add task</button>
              </div>
            </form>
          </Card>
          <Card>
            <SectionTitle>Add from your data</SectionTitle>
            <p className="mb-3 text-sm text-slate-400">Turn the latest audit&apos;s open critical and high issues, or a month of the 90-day strategy, into tasks. Items already on the list are skipped.</p>
            <div className="flex flex-wrap gap-2">
              <form action={importTasks}>
                <input type="hidden" name="website" value={site.id} /><input type="hidden" name="from" value="issues" />
                <button className="rounded-lg border border-white/15 px-3 py-2 text-sm">Add critical and high issues</button>
              </form>
              {months.length > 0 ? (
                <form action={importTasks} className="flex gap-2">
                  <input type="hidden" name="website" value={site.id} /><input type="hidden" name="from" value="strategy" />
                  <select name="month" className={input}>{months.map((m) => <option key={m.month} value={m.month}>Month {m.month}: {m.theme}</option>)}</select>
                  <button className="rounded-lg border border-white/15 px-3 py-2 text-sm">Add month</button>
                </form>
              ) : <p className="text-xs text-slate-500">No strategy yet. Generate it on the Overview tab.</p>}
            </div>
          </Card>
        </div>
      )}

      <div>
        <SectionTitle action={
          <nav className="flex gap-1 text-xs">
            {[["open", "Open"], ["mine", "Assigned to me"], ["all", "All"]].map(([k, l]) => (
              <a key={k} href={`?show=${k}`} className={`rounded px-2 py-1 ${filter === k ? "bg-white/10 text-white" : "text-slate-400"}`}>{l}</a>
            ))}
          </nav>
        }>Tasks</SectionTitle>
        {!shown.length ? <Empty>{tasks.length ? "No tasks in this view." : "No tasks yet."}</Empty> : (
          <div className="space-y-2">
            {shown.map((t) => {
              const mine = t.assignee_id === user.id;
              const late = isOverdue(t.status, t.due_date, today);
              return (
                <details key={t.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                    <PriorityBadge p={t.priority} />
                    <span className={`font-medium ${t.status === "done" || t.status === "cancelled" ? "text-slate-500 line-through" : ""}`}>{t.title}</span>
                    <span className="text-xs text-slate-500">
                      {TASK_STATUS_LABELS[t.status]} · {name(t.assignee_id)}
                      {t.due_date ? <> · <span className={late ? "text-red-300" : ""}>due {t.due_date}{late ? " (overdue)" : ""}</span></> : null}
                    </span>
                  </summary>
                  <div className="mt-3 space-y-3 text-slate-300">
                    {t.detail && <p className="whitespace-pre-line">{t.detail}</p>}
                    <p className="text-xs text-slate-500">{SOURCE_LABELS[t.source] ?? t.source} · created {fmtDateTime(t.created_at)}{t.completed_at ? ` · done ${fmtDateTime(t.completed_at)}` : ""}</p>
                    {(can.analyst || mine) && (
                      <form action={updateTask} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="website" value={site.id} /><input type="hidden" name="task" value={t.id} />
                        {TASK_STATUSES.filter((s) => s !== t.status).map((s) => (
                          <button key={s} name="status" value={s} className="rounded border border-white/15 px-2 py-1 text-xs">{TASK_STATUS_LABELS[s]}</button>
                        ))}
                      </form>
                    )}
                    {can.analyst && (
                      <div className="flex flex-wrap items-center gap-2">
                        <form action={updateTask} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="website" value={site.id} /><input type="hidden" name="task" value={t.id} />
                          <select name="assignee" defaultValue={t.assignee_id ?? ""} className={`${input} py-1 text-xs`}>
                            <option value="">Unassigned</option>
                            {people.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name || m.email}</option>)}
                          </select>
                          <input type="date" name="due" defaultValue={t.due_date ?? ""} className={`${input} py-1 text-xs`} aria-label="Due date" />
                          <button className="rounded border border-white/15 px-2 py-1 text-xs">Save</button>
                        </form>
                        <form action={deleteTask}>
                          <input type="hidden" name="website" value={site.id} /><input type="hidden" name="task" value={t.id} />
                          <button className="rounded border border-red-500/40 px-2 py-1 text-xs text-red-300">Delete</button>
                        </form>
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}
        {role === "content_editor" && <p className="mt-3 text-xs text-slate-500">You can update the status of tasks assigned to you.</p>}
      </div>
    </div>
  );
}
