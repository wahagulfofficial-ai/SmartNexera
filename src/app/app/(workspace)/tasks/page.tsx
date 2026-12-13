import Link from "next/link";
import type { Metadata } from "next";
import { Sparkles, Trash2 } from "lucide-react";
import { requireMember } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { canUseAssistant } from "@/lib/workspace/billing";
import { AppFlash } from "@/components/workspace/flash";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { createTask, deleteTask, setTaskStatus } from "../../actions";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/app/tasks">) {
  const sp = await searchParams;
  const { supabase, workspace, user, status, locale } = await requireMember();
  const t = getWorkspaceDictionary(locale).app;
  const tt = t.tasks;
  const writable = canUseAssistant(status);
  const show = sp.show === "done" ? "done" : "open";

  const [{ data: tasks }, { data: members }] = await Promise.all([
    supabase
      .from("workspace_tasks")
      .select("id, title, notes, due_at, priority, status, visibility, source, created_by, assignee_id")
      .eq("workspace_id", workspace.id)
      .eq("status", show)
      .order(show === "open" ? "due_at" : "completed_at", { ascending: show === "open", nullsFirst: false })
      .limit(200),
    supabase.from("workspace_members").select("user_id, full_name").eq("workspace_id", workspace.id).eq("status", "active"),
  ]);
  const names = new Map((members ?? []).map((m) => [m.user_id, m.full_name as string | null]));
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: workspace.timeZone });
  const prioClass: Record<string, string> = { high: "text-red-300", normal: "text-slate-400", low: "text-slate-500" };

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{tt.title}</h1>
      <AppFlash searchParams={sp} t={t} locale={locale} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div>
          <div className="mb-3 flex gap-2 text-sm">
            <Link href="/app/tasks" className={`rounded-lg px-3 py-1.5 ${show === "open" ? "bg-white/10" : "text-slate-400 hover:text-white"}`}>{tt.open}</Link>
            <Link href="/app/tasks?show=done" className={`rounded-lg px-3 py-1.5 ${show === "done" ? "bg-white/10" : "text-slate-400 hover:text-white"}`}>{tt.done}</Link>
          </div>
          {(tasks ?? []).length === 0 ? (
            <Card><p className="text-sm text-slate-400">{tt.empty}</p></Card>
          ) : (
            <ul className="space-y-2">
              {tasks!.map((task) => {
                const mine = task.created_by === user.id || task.assignee_id === user.id;
                return (
                  <li key={task.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="min-w-0 flex-1">
                      <p className={`break-words font-medium ${task.status === "done" ? "text-slate-500 line-through" : ""}`}>{task.title}</p>
                      {task.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-400">{task.notes}</p>}
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                        {task.due_at && <span className={task.status === "open" && new Date(task.due_at) < new Date() ? "text-amber-300" : ""}>{fmt.format(new Date(task.due_at))}</span>}
                        <span className={prioClass[task.priority]}>{tt[task.priority as "low" | "normal" | "high"]}</span>
                        <span>{task.visibility === "team" ? tt.team : tt.private}</span>
                        {task.assignee_id && task.assignee_id !== user.id && <span>→ {names.get(task.assignee_id) ?? "—"}</span>}
                        {task.source === "assistant" && <span className="inline-flex items-center gap-1 text-cyan"><Sparkles className="h-3 w-3" /> {tt.fromAssistant}</span>}
                      </p>
                    </div>
                    {writable && mine && (
                      <div className="flex items-center gap-2">
                        <form action={setTaskStatus}>
                          <input type="hidden" name="id" value={task.id} />
                          <input type="hidden" name="status" value={task.status === "open" ? "done" : "open"} />
                          <button type="submit" className="rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5">
                            {task.status === "open" ? tt.markDone : tt.reopen}
                          </button>
                        </form>
                        {task.created_by === user.id && (
                          <form action={deleteTask}>
                            <input type="hidden" name="id" value={task.id} />
                            <button type="submit" aria-label={tt.delete} className="rounded-lg p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-300">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <Card className="h-fit">
          <h2 className="mb-4 font-semibold">{tt.new}</h2>
          {!writable ? (
            <p className="text-sm text-amber-200">{tt.readOnly}</p>
          ) : (
            <form action={createTask} className="space-y-3">
              <Field label={tt.titleField}><input name="title" required maxLength={200} className={inputClass} /></Field>
              <Field label={tt.notes}><textarea name="notes" rows={3} maxLength={4000} className={inputClass} /></Field>
              <Field label={tt.due}><input name="due" type="datetime-local" className={inputClass} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={tt.priority}>
                  <select name="priority" defaultValue="normal" className={inputClass}>
                    <option value="low">{tt.low}</option>
                    <option value="normal">{tt.normal}</option>
                    <option value="high">{tt.high}</option>
                  </select>
                </Field>
                <Field label={tt.visibility}>
                  <select name="visibility" defaultValue="private" className={inputClass}>
                    <option value="private">{tt.private}</option>
                    <option value="team">{tt.team}</option>
                  </select>
                </Field>
              </div>
              <Field label={tt.assignee}>
                <select name="assignee" defaultValue={user.id} className={inputClass}>
                  <option value={user.id}>{tt.me}</option>
                  {(members ?? []).filter((m) => m.user_id !== user.id).map((m) => (
                    <option key={m.user_id} value={m.user_id}>{m.full_name || m.user_id.slice(0, 8)}</option>
                  ))}
                </select>
              </Field>
              <SubmitButton>{tt.add}</SubmitButton>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
