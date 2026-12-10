import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Flash, PageHeader, PrimaryLink } from "@/components/admin/ui";
import { AgentVisual } from "@/components/sections/agent-card";

export default async function AgentsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("ai_agents").select("*").order("sort_order");
  return (
    <>
      <PageHeader title={`AI Agents (${data?.length ?? 0})`} action={<PrimaryLink href="/admin/agents/new"><Plus className="h-4 w-4" /> Add agent</PrimaryLink>} />
      <Flash searchParams={sp} />
      {error && <p className="text-sm text-red-400">{error.message}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(data ?? []).map((a) => (
          <Link key={a.id} href={`/admin/agents/${a.id}`} className="overflow-hidden rounded-2xl border border-white/10 hover:border-cyan/40">
            <AgentVisual icon={a.icon} imageUrl={a.image_url} name={a.content?.en?.name ?? a.slug} />
            <div className="p-4">
              <p className="font-semibold">{a.content?.en?.name ?? a.slug}</p>
              <p className="text-xs text-slate-500">#{a.sort_order} · {a.is_active ? "Active" : "Hidden"}</p>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
