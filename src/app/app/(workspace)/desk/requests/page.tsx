import type { Metadata } from "next";
import { requireDesk } from "@/lib/desk/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { DeskFlash, REQUEST_COLUMNS, RequestCard, Tabs, type RequestRow } from "@/components/desk/ui";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage({ searchParams }: PageProps<"/app/desk/requests">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, d, writable } = await requireDesk();
  const t = d.requests;
  const show = sp.show === "confirmed" || sp.show === "past" ? sp.show : "waiting";
  const now = new Date().toISOString();
  const base = supabase.from("fd_requests").select(REQUEST_COLUMNS).eq("workspace_id", workspace.id);
  const { data, error } = await (show === "waiting"
    ? base.in("status", ["new", "suggested"]).order("starts_at")
    : show === "confirmed"
      ? base.eq("status", "confirmed").gte("starts_at", now).order("starts_at")
      : base.or(`status.eq.declined,and(status.eq.confirmed,starts_at.lt.${now})`).order("starts_at", { ascending: false })
  ).limit(200);
  if (error) throw new Error(`requests failed: ${error.message}`);
  const rows = data as unknown as RequestRow[];
  // The request just answered comes first, with its WhatsApp reply ready.
  const answered = typeof sp.answered === "string" ? sp.answered : "";
  rows.sort((a, b) => Number(b.id === answered) - Number(a.id === answered));

  return (
    <div className="max-w-3xl">
      <h1 className="mb-4 text-2xl font-bold">{t.title}</h1>
      <DeskFlash sp={sp} d={d} t={getWorkspaceDictionary(locale).app} locale={locale} />
      {!writable && <p className="mb-4 text-sm text-amber-200">{d.readOnly}</p>}
      <Tabs active={show} items={[
        { key: "waiting", href: "/app/desk/requests", label: t.waiting },
        { key: "confirmed", href: "/app/desk/requests?show=confirmed", label: t.confirmed },
        { key: "past", href: "/app/desk/requests?show=past", label: t.past },
      ]} />
      {rows.length === 0 ? <p className="text-sm text-slate-400">{show === "waiting" ? t.emptyWaiting : t.empty}</p> : (
        <ul className="space-y-3">{rows.map((r) => <RequestCard key={r.id} r={r} d={d} locale={locale} salon={workspace.name} timeZone={workspace.timeZone} writable={writable} highlight={r.id === answered} />)}</ul>
      )}
    </div>
  );
}
