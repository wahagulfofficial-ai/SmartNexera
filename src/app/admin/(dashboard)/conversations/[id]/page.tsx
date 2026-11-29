import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { deleteConversation } from "../../../actions";

export default async function ConversationDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const [{ data: convo }, { data: messages }] = await Promise.all([
    supabase.from("conversations").select("*").eq("id", id).maybeSingle(),
    supabase.from("messages").select("*").eq("conversation_id", id).order("created_at"),
  ]);
  if (!convo) notFound();
  return (
    <>
      <Link href="/admin/conversations" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Conversations</Link>
      <PageHeader
        title="Conversation"
        action={convo.lead_id ? <Link href={`/admin/leads/${convo.lead_id}`} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold">View lead</Link> : null}
      />
      <p className="mb-6 text-xs text-slate-500">
        Started {new Date(convo.created_at).toLocaleString("en-GB", { timeZone: "Asia/Qatar" })} · {convo.locale?.toUpperCase()} · {convo.page_url}
      </p>
      <div className="max-w-3xl space-y-3">
        {(messages ?? []).map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "bg-brand" : "bg-white/5"}`} dir="auto">
              {m.content}
            </div>
          </div>
        ))}
      </div>
      <form action={deleteConversation} className="mt-8 border-t border-white/10 pt-6">
        <input type="hidden" name="id" value={convo.id} />
        <ConfirmButton><Trash2 className="h-4 w-4" /> Delete conversation</ConfirmButton>
      </form>
    </>
  );
}
