import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, PageHeader, StatusBadge, SubmitButton, inputClass, statusLabels } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { deleteLead, updateLead } from "../../../actions";

export default async function LeadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).maybeSingle();
  if (!lead) notFound();
  const { data: convo } = await supabase.from("conversations").select("id").eq("lead_id", id).maybeSingle();

  const rows: [string, string | null][] = [
    ["Business", lead.business_name],
    ["WhatsApp", lead.whatsapp],
    ["Email", lead.email],
    ["Industry", lead.industry],
    ["Country", lead.country],
    ["Service", lead.service],
    ["Source", lead.source],
    ["Page", lead.page_url],
    ["Referrer", lead.referrer],
    ["UTM", [lead.utm_source, lead.utm_medium, lead.utm_campaign].filter(Boolean).join(" / ") || null],
    ["Language", lead.locale],
    ["Created", new Date(lead.created_at).toLocaleString("en-GB", { timeZone: "Asia/Qatar" })],
  ];

  return (
    <>
      <Link href="/admin/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Leads
      </Link>
      <PageHeader title={lead.name} action={<StatusBadge status={lead.status} />} />
      <Flash searchParams={sp} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <dl className="space-y-3 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-3 gap-2">
                <dt className="text-slate-500">{k}</dt>
                <dd className="col-span-2 break-words text-slate-200">{v || "—"}</dd>
              </div>
            ))}
          </dl>
          {lead.message && (
            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="mb-1 text-xs uppercase tracking-wider text-slate-500">Message</p>
              <p className="whitespace-pre-wrap text-sm text-slate-200">{lead.message}</p>
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            {lead.whatsapp && (
              <a href={`https://wa.me/${String(lead.whatsapp).replace(/\D/g, "").replace(/^00/, "")}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-[#25D366] px-4 py-2 text-sm font-semibold text-navy">
                Open WhatsApp
              </a>
            )}
            {convo && <Link href={`/admin/conversations/${convo.id}`} className="rounded-lg border border-white/15 px-4 py-2 text-sm hover:bg-white/5">View chat</Link>}
          </div>
        </Card>
        <Card>
          <form action={updateLead} className="space-y-4">
            <input type="hidden" name="id" value={lead.id} />
            <Field label="Status">
              <select name="status" defaultValue={lead.status} className={inputClass}>
                {Object.entries(statusLabels).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Notes">
              <textarea name="notes" defaultValue={lead.notes ?? ""} rows={8} className={inputClass} placeholder="Follow-up notes, quotation details..." />
            </Field>
            <SubmitButton>Save</SubmitButton>
          </form>
          <form action={deleteLead} className="mt-6 border-t border-white/10 pt-4">
            <input type="hidden" name="id" value={lead.id} />
            <ConfirmButton><Trash2 className="h-4 w-4" /> Delete lead</ConfirmButton>
          </form>
        </Card>
      </div>
    </>
  );
}
