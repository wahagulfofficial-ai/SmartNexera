import Link from "next/link";
import type { Metadata } from "next";
import { isoFromNow } from "@/lib/workspace/time";
import { CheckCircle2, Circle, MessageSquare } from "lucide-react";
import { requireMember } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { getFmDictionary } from "@/lib/fm/i18n";
import { canUseAssistant } from "@/lib/workspace/billing";
import { ROLE_PACKS, isBuiltInJobRole } from "@/lib/workspace/role-packs";
import { WorkspaceAssistantChat } from "@/components/workspace/assistant-chat";
import { AppFlash } from "@/components/workspace/flash";
import { Card } from "@/components/admin/ui";
import { SalonHome } from "@/components/desk/home";
import { isSalon } from "@/lib/desk/server";
import { setTaskStatus } from "../actions";

export const metadata: Metadata = { title: "My Day" };

export default async function MyDayPage({ searchParams }: PageProps<"/app">) {
  const sp = await searchParams;
  const { supabase, member, workspace, user, status, locale } = await requireMember();
  if (isSalon(workspace.industry)) return <SalonHome sp={sp} />;
  const t = getWorkspaceDictionary(locale).app;
  const ask = typeof sp.ask === "string" ? sp.ask.slice(0, 500) : "";
  const c = typeof sp.c === "string" && /^[0-9a-f-]{36}$/.test(sp.c) ? sp.c : null;

  // Overdue tasks and tasks due in the next 24 hours.
  const endOfDay = isoFromNow(24 * 60 * 60 * 1000);

  const [{ data: tasks }, { data: chats }, { data: msgs }, { data: files }, { data: outputs }] = await Promise.all([
    supabase
      .from("workspace_tasks")
      .select("id, title, due_at, priority, status")
      .eq("workspace_id", workspace.id)
      .eq("status", "open")
      .or(`assignee_id.eq.${user.id},created_by.eq.${user.id}`)
      .lte("due_at", endOfDay)
      .order("due_at", { ascending: true })
      .limit(10),
    supabase
      .from("assistant_conversations")
      .select("id, title, updated_at")
      .eq("workspace_id", workspace.id)
      .order("updated_at", { ascending: false })
      .limit(8),
    c
      ? supabase.from("assistant_messages").select("id, role, content").eq("conversation_id", c).order("id").limit(200)
      : Promise.resolve({ data: [] as { id: number; role: string; content: string }[] }),
    c
      ? supabase.from("assistant_attachments").select("message_id, file_name").eq("conversation_id", c).order("created_at")
      : Promise.resolve({ data: [] as { message_id: number; file_name: string }[] }),
    c
      ? supabase.from("assistant_files").select("id, message_id, file_name").eq("conversation_id", c).order("created_at")
      : Promise.resolve({ data: [] as { id: string; message_id: number; file_name: string }[] }),
  ]);
  const outputsByMessage = new Map<number, { id: string; name: string }[]>();
  for (const o of outputs ?? []) {
    outputsByMessage.set(o.message_id, [...(outputsByMessage.get(o.message_id) ?? []), { id: o.id, name: o.file_name }]);
  }
  const filesByMessage = new Map<number, string[]>();
  for (const f of files ?? []) filesByMessage.set(f.message_id, [...(filesByMessage.get(f.message_id) ?? []), f.file_name]);

  const pack = isBuiltInJobRole(member.jobRole) ? ROLE_PACKS[member.jobRole] : ROLE_PACKS.other;
  const starters = pack.starters[locale] ?? pack.starters.en;
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: workspace.timeZone });

  return (
    <div>
      <AppFlash searchParams={sp} t={t} locale={locale} />
      <h1 className="mb-6 text-2xl font-bold">{t.hello(member.fullName?.split(" ")[0] ?? "")}</h1>
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <WorkspaceAssistantChat
          key={c ?? `new-${ask}`}
          labels={{
            assistantTitle: t.assistantTitle,
            newChat: t.newChat,
            placeholder: t.placeholder,
            send: t.send,
            thinking: t.thinking,
            chatError: t.chatError,
            chatLimited: t.chatLimited,
            chatExpired: t.chatExpired,
            chatNotConfigured: t.chatNotConfigured,
            privateNote: t.privateNote,
            attach: t.attach,
            attachHint: t.attachHint,
            removeFile: t.removeFile,
            copy: t.copy,
            copied: t.copied,
            download: t.download,
            workingOnFiles: t.workingOnFiles,
            fileErrors: t.fileErrors,
            openRecord: getFmDictionary(locale).voice.openRecord,
            voice: getFmDictionary(locale).voice,
          }}
          starters={starters}
          initialMessages={(msgs ?? []).map((m) => ({
            role: m.role as "user" | "assistant",
            content: m.content,
            files: filesByMessage.get(m.id),
            outputs: outputsByMessage.get(m.id),
          }))}
          conversationId={c}
          initialInput={ask}
          disabled={!canUseAssistant(status)}
        />
        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-semibold">{t.todayTasks}</h2>
            {(tasks ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">{t.noTasks}</p>
            ) : (
              <ul className="space-y-2">
                {tasks!.map((task) => (
                  <li key={task.id} className="flex items-start gap-2 text-sm">
                    <form action={setTaskStatus}>
                      <input type="hidden" name="id" value={task.id} />
                      <input type="hidden" name="status" value="done" />
                      <input type="hidden" name="back" value="/app" />
                      <button type="submit" aria-label={t.tasks.markDone} className="mt-0.5 text-slate-500 hover:text-emerald-400">
                        <Circle className="h-4 w-4" />
                      </button>
                    </form>
                    <span className="min-w-0">
                      <span className="block break-words">{task.title}</span>
                      {task.due_at && (
                        <span className={`text-xs ${new Date(task.due_at) < new Date() ? "text-amber-300" : "text-slate-500"}`}>
                          {fmt.format(new Date(task.due_at))}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/app/tasks" className="mt-3 inline-flex items-center gap-1 text-sm text-cyan hover:underline">
              <CheckCircle2 className="h-4 w-4" /> {t.tasks.title}
            </Link>
          </Card>
          {(chats ?? []).length > 0 && (
            <Card>
              <h2 className="mb-3 font-semibold">{t.recentChats}</h2>
              <ul className="space-y-1">
                {chats!.map((chat) => (
                  <li key={chat.id}>
                    <Link
                      href={`/app?c=${chat.id}`}
                      className={`flex items-center gap-2 truncate rounded-lg px-2 py-1.5 text-sm hover:bg-white/5 ${chat.id === c ? "bg-white/5 text-white" : "text-slate-300"}`}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <span className="truncate">{chat.title || "…"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
