import Link from "next/link";
import type { Metadata } from "next";
import { requireDesk } from "@/lib/desk/server";
import { formatWhen, waUrl } from "@/lib/desk/messages";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Card, inputClass } from "@/components/admin/ui";
import { DeskFlash, PersonFields, Phone, Pill, Tabs, mainButton, quietButton } from "@/components/desk/ui";
import { addEnquiry, setEnquiryStatus } from "../../../desk-actions";

export const metadata: Metadata = { title: "Enquiries" };

type Row = { id: string; question: string; channel: "phone" | "whatsapp" | "instagram" | "walk_in" | "other"; status: "new" | "replied" | "closed"; created_at: string; customer_id: string; fd_customers: { name: string; phone: string } };

export default async function EnquiriesPage({ searchParams }: PageProps<"/app/desk/enquiries">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, d, writable } = await requireDesk();
  const t = d.enquiries;
  const show = sp.show === "closed" ? "closed" : "open";
  const { data, error } = await supabase.from("fd_enquiries").select("id, question, channel, status, created_at, customer_id, fd_customers(name, phone)")
    .eq("workspace_id", workspace.id).in("status", show === "open" ? ["new", "replied"] : ["closed"]).order("status").order("created_at", { ascending: show === "open" }).limit(200);
  if (error) throw new Error(`enquiries failed: ${error.message}`);
  const rows = data as unknown as Row[];
  const move = (id: string, status: string, label: string, cls: string) => (
    <form action={setEnquiryStatus}><input type="hidden" name="id" value={id} /><button type="submit" name="status" value={status} className={cls}>{label}</button></form>
  );
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">{t.title}</h1>
      <DeskFlash sp={sp} d={d} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div>
          <Tabs active={show} items={[{ key: "open", href: "/app/desk/enquiries", label: t.open }, { key: "closed", href: "/app/desk/enquiries?show=closed", label: t.closed }]} />
          {rows.length === 0 ? <p className="text-sm text-slate-400">{t.empty}</p> : (
            <ul className="space-y-3">
              {rows.map((r) => (
                <li key={r.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words font-semibold"><Link href={`/app/desk/customers/${r.customer_id}`} className="hover:underline">{r.fd_customers.name}</Link></p>
                    <Pill kind={r.status}>{t.status[r.status]}</Pill>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{r.question}</p>
                  <p className="mt-2 text-xs text-slate-400"><Phone value={r.fd_customers.phone} /> · {t.channels[r.channel]} · {formatWhen(r.created_at, locale, workspace.timeZone)}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={waUrl(r.fd_customers.phone)} target="_blank" rel="noopener noreferrer" className={quietButton}>{d.requests.whatsappAsk}</a>
                    {writable && r.status === "new" && move(r.id, "replied", t.markReplied, mainButton)}
                    {writable && r.status !== "closed" && move(r.id, "closed", t.close, quietButton)}
                    {writable && r.status === "closed" && move(r.id, "new", t.reopen, quietButton)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Card className="h-fit">
          <h2 className="mb-4 font-semibold">{t.add}</h2>
          {!writable ? <p className="text-sm text-amber-200">{d.readOnly}</p> : (
            <form action={addEnquiry} className="space-y-3">
              <PersonFields d={d} />
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{t.question}</span><textarea name="question" required rows={3} maxLength={1000} className={inputClass} /></label>
              <label className="block"><span className="mb-1 block text-xs text-slate-400">{t.channel}</span>
                <select name="channel" className={inputClass}>{Object.entries(t.channels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <button type="submit" className={mainButton}>{t.save}</button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
