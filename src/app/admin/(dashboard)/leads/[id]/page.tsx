import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, Building2, ExternalLink, MessageSquare, Trash2 } from "lucide-react";
import { requirePermission } from "@/lib/admin/auth";
import { getServices } from "@/lib/content";
import { BILLING_STATUSES, stageLabel } from "@/lib/crm/stages";
import { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { LeadFields } from "@/components/admin/lead-fields";
import { ScoreBadge, StageBadge, qatarDate, toQatarInput } from "@/components/admin/crm";
import { addLeadNote, deleteLeadAction, recordOptOut, updateLeadAction } from "../../../crm-actions";

type Activity = {
  id: string; kind: string; body: string | null; from_stage: string | null; to_stage: string | null;
  actor_id: string | null; actor_label: string | null; created_at: string;
};

export default async function LeadDetail({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, can, user } = await requirePermission("crm.read");
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).maybeSingle();
  if (!lead) notFound();

  const [activities, company, contact, convo, staff, services, optOuts, similar] = await Promise.all([
    supabase.from("lead_activities").select("*").eq("lead_id", id).order("created_at", { ascending: false }).limit(100),
    lead.company_id ? supabase.from("companies").select("id, name, website, country").eq("id", lead.company_id).maybeSingle() : Promise.resolve({ data: null }),
    lead.contact_id ? supabase.from("contacts").select("id, full_name, email, phone_e164, job_title").eq("id", lead.contact_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("conversations").select("id").eq("lead_id", id).limit(1).maybeSingle(),
    supabase.from("user_roles").select("user_id, full_name, role"),
    getServices(),
    lead.contact_id ? supabase.from("opt_out_records").select("channel, created_at, reason").eq("contact_id", lead.contact_id) : Promise.resolve({ data: [] }),
    lead.company_id
      ? supabase.rpc("find_similar_companies", { p_name: lead.business_name ?? "", p_website: lead.website, p_country: lead.country, p_exclude: lead.company_id })
      : Promise.resolve({ data: [] }),
  ]);
  const staffName = new Map((staff.data ?? []).map((s) => [s.user_id as string, (s.full_name as string) || (s.role as string)]));
  const writable = can("crm.write");

  const tracking: [string, string | null][] = [
    ["Source", lead.lead_source_key ?? lead.source],
    ["Page", lead.page_url],
    ["Referrer", lead.referrer],
    ["UTM", [lead.utm_source, lead.utm_medium, lead.utm_campaign].filter(Boolean).join(" / ") || null],
    ["Language", lead.locale],
    ["Created", qatarDate(lead.created_at, true)],
    ["Stage since", qatarDate(lead.stage_changed_at, true)],
  ];

  return (
    <>
      <Link href="/admin/leads" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All leads
      </Link>
      <PageHeader
        title={lead.business_name || lead.name || "Lead"}
        action={<div className="flex items-center gap-2"><ScoreBadge score={lead.score} /><StageBadge stage={lead.stage} /></div>}
      />
      <Flash searchParams={sp} />

      {(optOuts.data ?? []).length > 0 && (
        <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <Ban className="me-2 inline h-4 w-4" />
          This contact opted out ({(optOuts.data ?? []).map((o) => o.channel).join(", ")}). No marketing messages may be sent.
        </p>
      )}

      <div className="mb-5 grid gap-4 md:grid-cols-3">
        <Card>
          <p className="mb-1 text-xs uppercase tracking-wider text-slate-500">Company</p>
          {company.data ? (
            <Link href={`/admin/companies/${company.data.id}`} className="flex items-center gap-2 font-medium hover:text-cyan">
              <Building2 className="h-4 w-4" /> {company.data.name}
            </Link>
          ) : <p className="text-sm text-slate-500">Not linked</p>}
          {company.data?.website && (
            <a href={company.data.website} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-cyan">
              {company.data.website} <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {(similar.data ?? []).length > 0 && (
            <p className="mt-2 text-xs text-amber-300">Possible duplicate companies: {(similar.data as { id: string; name: string }[]).map((c, i) => (
              <span key={c.id}>{i > 0 && ", "}<Link href={`/admin/companies/${c.id}`} className="underline">{c.name}</Link></span>
            ))}</p>
          )}
        </Card>
        <Card>
          <p className="mb-1 text-xs uppercase tracking-wider text-slate-500">Contact</p>
          {contact.data ? (
            <div className="text-sm">
              <p className="font-medium">{contact.data.full_name ?? "—"}{contact.data.job_title && <span className="text-slate-500"> · {contact.data.job_title}</span>}</p>
              {contact.data.email && <a href={`mailto:${contact.data.email}`} className="block text-slate-400 hover:text-cyan">{contact.data.email}</a>}
              {contact.data.phone_e164 && (
                <a href={`https://wa.me/${contact.data.phone_e164}`} target="_blank" rel="noopener noreferrer" className="block text-[#25D366] hover:underline">+{contact.data.phone_e164}</a>
              )}
            </div>
          ) : <p className="text-sm text-slate-500">No contact details yet</p>}
        </Card>
        <Card>
          <p className="mb-1 text-xs uppercase tracking-wider text-slate-500">Owner · Follow-up</p>
          <p className="text-sm">{lead.owner_id ? staffName.get(lead.owner_id) ?? "Staff member" : "Unassigned"}</p>
          <p className="text-sm text-slate-400">{lead.next_follow_up_at ? qatarDate(lead.next_follow_up_at, true) : "No follow-up set"}</p>
          {convo.data && (
            <Link href={`/admin/conversations/${convo.data.id}`} className="mt-2 inline-flex items-center gap-1.5 text-xs text-cyan hover:underline">
              <MessageSquare className="h-3.5 w-3.5" /> View website chat
            </Link>
          )}
        </Card>
      </div>

      <form action={updateLeadAction} className="space-y-5">
        <input type="hidden" name="id" value={lead.id} />
        <fieldset disabled={!writable} className="space-y-5">
          <LeadFields
            services={[...services.map((s) => s.content.en.title), "Custom AI Integration"]}
            staff={staff.data ?? []}
            values={{
              name: lead.name, businessName: lead.business_name, email: lead.email, phone: lead.whatsapp, website: lead.website,
              country: lead.country, industry: lead.industry, service: lead.service, recommendedService: lead.recommended_service,
              message: lead.message, notes: lead.notes, consent: lead.consent_status, stage: lead.stage, score: lead.score,
              ownerId: lead.owner_id, nextFollowUpAt: toQatarInput(lead.next_follow_up_at), estimatedValue: lead.estimated_value,
              currency: lead.currency,
            }}
          />
          <Card>
            <p className="mb-4 text-sm font-semibold text-cyan">Research and closing</p>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Field label="Research summary" hint="Verified facts first; label AI observations as such">
                <textarea name="researchSummary" rows={5} defaultValue={lead.research_summary ?? ""} className={inputClass} />
              </Field>
              <div className="space-y-4">
                <Field label="Lost / not interested reason"><input name="lostReason" defaultValue={lead.lost_reason ?? ""} className={inputClass} /></Field>
                <Field label="Billing status" hint="Won requires customer acceptance and billing agreed or paid">
                  <select name="billingStatus" defaultValue={lead.billing_status} className={inputClass}>
                    {BILLING_STATUSES.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
                  </select>
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="customerAccepted" defaultChecked={!!lead.customer_accepted_at} />
                  Customer has accepted the proposal{lead.customer_accepted_at ? ` (${qatarDate(lead.customer_accepted_at)})` : ""}
                </label>
              </div>
            </div>
          </Card>
          {writable && <SubmitButton>Save lead</SubmitButton>}
        </fieldset>
      </form>

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 id="activity" className="mb-4 font-semibold">Activity history</h2>
          {writable && (
            <form action={addLeadNote} className="mb-5 flex gap-2">
              <input type="hidden" name="id" value={lead.id} />
              <input name="body" placeholder="Add a note (call outcome, meeting, next step...)" className={inputClass} />
              <button type="submit" className="shrink-0 rounded-lg bg-brand px-4 text-sm font-semibold hover:bg-brand-600">Add</button>
            </form>
          )}
          <ol className="space-y-3">
            {((activities.data ?? []) as Activity[]).map((a) => (
              <li key={a.id} className="border-s-2 border-white/10 ps-3 text-sm">
                <p className="text-xs text-slate-500">
                  {qatarDate(a.created_at, true)} · {a.actor_id ? (a.actor_id === user.id ? "You" : staffName.get(a.actor_id) ?? "Staff") : a.actor_label ?? "System"}
                </p>
                {a.kind === "stage_change" && <p>Stage: {a.from_stage ? stageLabel(a.from_stage) : "—"} → <strong>{stageLabel(a.to_stage ?? "")}</strong></p>}
                {a.kind === "created" && <p>Lead created{a.to_stage ? ` in ${stageLabel(a.to_stage)}` : ""}</p>}
                {a.body && <p className="whitespace-pre-wrap text-slate-300">{a.body}</p>}
              </li>
            ))}
            {!activities.data?.length && <li className="text-sm text-slate-500">No activity yet.</li>}
          </ol>
        </Card>
        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 font-semibold">Tracking</h2>
            <dl className="space-y-2 text-sm">
              {tracking.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs uppercase tracking-wider text-slate-500">{k}</dt>
                  <dd className="break-words text-slate-300">{v || "—"}</dd>
                </div>
              ))}
            </dl>
          </Card>
          {writable && lead.stage !== "opted_out" && (
            <Card>
              <h2 className="mb-3 font-semibold">Record opt-out</h2>
              <form action={recordOptOut} className="space-y-3">
                <input type="hidden" name="id" value={lead.id} />
                <select name="channel" defaultValue="all" className={inputClass}>
                  <option value="all">All channels</option>
                  <option value="email">Email only</option>
                  <option value="whatsapp">WhatsApp only</option>
                  <option value="phone">Phone only</option>
                  <option value="linkedin">LinkedIn only</option>
                </select>
                <input name="reason" placeholder="Reason (optional)" className={inputClass} />
                <ConfirmButton message="Record an opt-out? Marketing messages to this contact will be blocked immediately.">
                  <Ban className="h-4 w-4" /> Record opt-out
                </ConfirmButton>
              </form>
            </Card>
          )}
          {can("crm.delete") && (
            <form action={deleteLeadAction}>
              <input type="hidden" name="id" value={lead.id} />
              <ConfirmButton message="Delete this lead and its history? This cannot be undone. (Opt-outs are kept.)">
                <Trash2 className="h-4 w-4" /> Delete lead
              </ConfirmButton>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
