import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth";
import { Flash, PageHeader } from "@/components/admin/ui";

const PAGE_SIZE = 30;

export default async function ConversationsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { supabase } = await requireAdmin();
  const { data, count } = await supabase
    .from("conversations")
    .select("id, locale, page_url, message_count, lead_id, created_at, updated_at, messages(content, role, created_at)", { count: "exact" })
    .order("updated_at", { ascending: false })
    .order("created_at", { referencedTable: "messages", ascending: true })
    .limit(1, { referencedTable: "messages" })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  return (
    <>
      <PageHeader title={`Conversations (${count ?? 0})`} />
      <Flash searchParams={sp} />
      <div className="space-y-2">
        {(data ?? []).map((c) => (
          <Link key={c.id} href={`/admin/conversations/${c.id}`} className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 p-4 hover:border-cyan/40">
            <span className="min-w-0">
              <span className="block truncate text-sm text-slate-200">{(c.messages as { content: string }[])?.[0]?.content ?? "(no messages)"}</span>
              <span className="block text-xs text-slate-500">
                {new Date(c.updated_at).toLocaleString("en-GB", { timeZone: "Asia/Qatar" })} · {c.locale?.toUpperCase()} · {c.message_count} messages · {c.page_url}
              </span>
            </span>
            {c.lead_id && <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs text-emerald-300">Lead</span>}
          </Link>
        ))}
        {!data?.length && <p className="text-sm text-slate-500">No conversations yet.</p>}
      </div>
      {pages > 1 && (
        <div className="mt-4 flex gap-2 text-sm">
          {page > 1 && <Link href={`/admin/conversations?page=${page - 1}`} className="rounded-lg border border-white/10 px-3 py-1.5">Previous</Link>}
          {page < pages && <Link href={`/admin/conversations?page=${page + 1}`} className="rounded-lg border border-white/10 px-3 py-1.5">Next</Link>}
        </div>
      )}
    </>
  );
}
