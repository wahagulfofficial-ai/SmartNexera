import Link from "next/link";
import type { Metadata } from "next";
import { requireDesk } from "@/lib/desk/server";
import { waUrl } from "@/lib/desk/messages";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Card, inputClass } from "@/components/admin/ui";
import { DeskFlash, PersonFields, Phone, Pill, Tabs, mainButton, quietButton } from "@/components/desk/ui";
import { addFollowUp, setFollowUpStatus } from "../../../desk-actions";

export const metadata: Metadata = { title: "Follow-ups" };

type Row = { id: string; reason: string; due_on: string; status: "open" | "done"; assignee_id: string | null; customer_id: string; fd_customers: { name: string; phone: string } };

export default async function FollowUpsPage({ searchParams }: PageProps<"/app/desk/follow-ups">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, d, writable, today } = await requireDesk();
  const t = d.followUps;
  const show = sp.show === "done" ? "done" : "open";
  const [{ data, error }, { data: members }] = await Promise.all([
    supabase.from("fd_followups").select("id, reason, due_on, status, assignee_id, customer_id, fd_customers(name, phone)")
      .eq("workspace_id", workspace.id).eq("status", show).order("due_on", { ascending: show === "open" }).limit(200),
    supabase.from("workspace_members").select("user_id, full_name, status").eq("workspace_id", workspace.id),
  ]);
  if (error) throw new Error(`follow-ups failed: ${error.message}`);
  const rows = data as unknown as Row[];
  const names = new Map((members ?? []).map((m) => [m.user_id as string, (m.full_name as string | null) || "—"]));
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">{t.title}</h1>
      <DeskFlash sp={sp} d={d} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div>
          <Tabs active={show} items={[{ key: "open", href: "/app/desk/follow-ups", label: t.open }, { key: "done", href: "/app/desk/follow-ups?show=done", label: t.done }]} />
          {rows.length === 0 ? <p className="text-sm text-slate-400">{t.empty}</p> : (
            <ul className="space-y-3">
              {rows.map((r) => (
                <li key={r.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words font-semibold">{r.reason}</p>
                    {r.status === "open" && r.due_on <= today && <Pill kind={r.due_on < today ? "late" : "suggested"}>{r.due_on < today ? t.late : t.today}</Pill>}
                  </div>
                  <p className="mt-1 break-words text-sm"><Link href={`/app/desk/customers/${r.customer_id}`} className="hover:underline">{r.fd_customers.name}</Link> · <Phone value={r.fd_customers.phone} /></p>
                  <p className="mt-1 text-xs text-slate-400">{fmt.format(new Date(`${r.due_on}T00:00:00Z`))} · {r.assignee_id ? names.get(r.assignee_id) ?? "—" : t.anyone}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={waUrl(r.fd_customers.phone)} target="_blank" rel="noopener noreferrer" className={quietButton}>{d.requests.whatsappAsk}</a>
                    {writable && (
                      <form action={setFollowUpStatus}><input type="hidden" name="id" value={r.id} /><button type="submit" name="status" value={r.status === "open" ? "done" : "open"} className={r.status === "open" ? mainButton : quietButton}>{r.status === "open" ? t.markDone : t.reopen}</button></form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Card className="h-fit">
          <h2 className="mb-4 font-semibold">{t.add}</h2>
          {!writable ? <p className="text-sm text-amber-200">{d.readOnly}</p> : (
            <form action={addFollowUp} className="space-y-3">
              <PersonFields d={d} />
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{t.reason}</span><input name="reason" required maxLength={300} className={inputClass} /></label>
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{t.due}</span><input name="due" type="date" required defaultValue={today} className={inputClass} /></label>
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{t.assignee}</span>
                <select name="assignee" defaultValue="" className={inputClass}>
                  <option value="">{t.anyone}</option>
                  {(members ?? []).filter((m) => m.status === "active").map((m) => <option key={m.user_id} value={m.user_id}>{names.get(m.user_id)}</option>)}
                </select>
              </label>
              <button type="submit" className={mainButton}>{t.save}</button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
