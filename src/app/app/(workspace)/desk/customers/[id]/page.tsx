import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireDesk } from "@/lib/desk/server";
import { formatWhen, waUrl } from "@/lib/desk/messages";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Card, inputClass } from "@/components/admin/ui";
import { DeskFlash, Phone, mainButton, quietButton, serviceName } from "@/components/desk/ui";
import { DeleteCustomer } from "@/components/desk/client";
import { addFollowUp, saveCustomer } from "../../../../desk-actions";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params, searchParams }: PageProps<"/app/desk/customers/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase, workspace, locale, d, writable, isAdmin, today } = await requireDesk();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: c } = await supabase.from("fd_customers").select("id, name, phone, notes").eq("workspace_id", workspace.id).eq("id", id).maybeSingle();
  if (!c) notFound();
  const [requests, enquiries, followUps] = await Promise.all([
    supabase.from("fd_requests").select("id, service_name_en, service_name_ar, starts_at, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("fd_enquiries").select("id, question, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("fd_followups").select("id, reason, due_on, status, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  const t = d.customers;
  const history = [
    ...(requests.data ?? []).map((r) => ({ id: r.id, at: r.created_at, kind: t.request, text: `${serviceName(r, locale)}, ${formatWhen(r.starts_at, locale, workspace.timeZone)}`, status: d.requests.status[r.status as "new"] })),
    ...(enquiries.data ?? []).map((r) => ({ id: r.id, at: r.created_at, kind: t.enquiry, text: r.question, status: d.enquiries.status[r.status as "new"] })),
    ...(followUps.data ?? []).map((r) => ({ id: r.id, at: r.created_at, kind: t.followUp, text: r.reason, status: r.status === "done" ? d.followUps.done : d.followUps.open })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="max-w-3xl">
      <Link href="/app/desk/customers" className="mb-3 inline-block py-1 text-sm text-cyan hover:underline">{t.back}</Link>
      <h1 className="break-words text-2xl font-bold">{c.name}</h1>
      <p className="mb-4 mt-1"><Phone value={c.phone} /></p>
      <DeskFlash sp={sp} d={d} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <a href={waUrl(c.phone)} target="_blank" rel="noopener noreferrer" className={`${quietButton} mb-6`}>{d.requests.whatsappAsk}</a>
      <div className="mb-8 grid gap-5 md:grid-cols-2">
        <Card>
          <form action={saveCustomer} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <label className="block"><span className="mb-1 block text-xs text-slate-400">{d.name}</span><input name="name" required maxLength={120} defaultValue={c.name} disabled={!writable} className={inputClass} /></label>
            <label className="block"><span className="mb-1 block text-xs text-slate-400">{t.notes}</span><textarea name="notes" rows={4} maxLength={2000} defaultValue={c.notes ?? ""} disabled={!writable} className={inputClass} /></label>
            {writable && <button type="submit" className={mainButton}>{t.saveNotes}</button>}
          </form>
        </Card>
        {writable && (
          <Card>
            <h2 className="mb-3 font-semibold">{d.followUps.add}</h2>
            <form action={addFollowUp} className="space-y-3">
              <input type="hidden" name="customer" value={c.id} />
              <input type="hidden" name="back" value={`/app/desk/customers/${c.id}`} />
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{d.followUps.reason}</span><input name="reason" required maxLength={300} className={inputClass} /></label>
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{d.followUps.due}</span><input name="due" type="date" required defaultValue={today} className={inputClass} /></label>
              <button type="submit" className={mainButton}>{d.followUps.save}</button>
            </form>
          </Card>
        )}
      </div>
      <h2 className="mb-3 text-lg font-semibold">{t.history}</h2>
      {history.length === 0 ? <p className="text-sm text-slate-400">{t.noHistory}</p> : (
        <ul className="mb-8 divide-y divide-white/10 border-y border-white/10">
          {history.map((x) => (
            <li key={x.id} className="py-3 text-sm">
              <p className="flex justify-between gap-3 text-xs text-slate-400"><span>{x.kind}</span><span>{x.status}</span></p>
              <p className="mt-0.5 whitespace-pre-wrap break-words">{x.text}</p>
            </li>
          ))}
        </ul>
      )}
      {isAdmin && <DeleteCustomer id={c.id} labels={t} />}
    </div>
  );
}
