import { notFound } from "next/navigation";
import { DocWorkspace } from "@/components/docs/workspace";
import { DocError } from "@/lib/docmaster/engine";
import { requireDocs } from "@/lib/docmaster/page";
import { docState } from "@/lib/docmaster/server";
import { isUuid } from "@/lib/fm/server";

export default async function DocPage({ params, searchParams }: PageProps<"/app/docs/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, ws, user, isAdmin, canWrite, workspace, locale } = await requireDocs();
  const [state, { data: others }] = await Promise.all([
    docState({ supabase, ws, userId: user.id, isAdmin, canWrite, timeZone: workspace.timeZone }, id).catch((e) => { if (e instanceof DocError) return null; throw e; }),
    supabase.from("dm_documents").select("id, title, ext").eq("workspace_id", ws).is("deleted_at", null).gt("current_version", 0).order("updated_at", { ascending: false }).limit(60),
  ]);
  if (!state) notFound();
  const list = (others ?? []).filter((o) => o.id !== id) as { id: string; title: string; ext: string }[];
  // Files uploaded together a moment ago may still be on their way to being read.
  const wanted = typeof sp.with === "string" ? sp.with.split(",").filter((x) => isUuid(x) && x !== id).slice(0, 9) : [];
  const missing = wanted.filter((x) => !list.some((o) => o.id === x));
  if (missing.length) {
    const { data } = await supabase.from("dm_documents").select("id, title, ext").eq("workspace_id", ws).in("id", missing);
    list.unshift(...((data ?? []) as typeof list));
  }
  return <DocWorkspace key={id} initial={state} others={list} locale={locale} timeZone={workspace.timeZone} ask={typeof sp.ask === "string" ? sp.ask.slice(0, 500) : undefined} withIds={wanted.filter((x) => list.some((o) => o.id === x))} />;
}
