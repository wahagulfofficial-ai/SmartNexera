import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Merge } from "lucide-react";
import { requirePermission } from "@/lib/admin/auth";
import { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ScoreBadge, StageBadge, qatarDate } from "@/components/admin/crm";
import { mergeCompaniesAction, updateCompanyAction } from "../../../crm-actions";

export default async function CompanyDetail({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, can } = await requirePermission("crm.read");
  const { data: c } = await supabase.from("companies").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [leads, contacts, similar] = await Promise.all([
    supabase.from("leads").select("id, name, service, stage, score, created_at").eq("company_id", id).order("created_at", { ascending: false }),
    supabase.from("contacts").select("id, full_name, job_title, email, phone_e164").eq("company_id", id),
    supabase.rpc("find_similar_companies", { p_name: c.name, p_website: c.website, p_country: c.country, p_exclude: id }),
  ]);
  const writable = can("crm.write");
  const fields: [string, string, string?][] = [
    ["name", "Company name"], ["website", "Website"], ["country", "Country"], ["city", "City"], ["industry", "Industry"],
    ["phone", "Business phone"], ["email", "Business email"], ["address", "Address"],
  ];

  return (
    <>
      <Link href="/admin/companies" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All companies
      </Link>
      <PageHeader title={c.name} />
      <Flash searchParams={sp} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <form action={updateCompanyAction} className="lg:col-span-2">
          <input type="hidden" name="id" value={c.id} />
          <fieldset disabled={!writable}>
            <Card>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {fields.map(([k, label]) => (
                  <Field key={k} label={label}><input name={k} defaultValue={c[k] ?? ""} className={inputClass} /></Field>
                ))}
                <div className="sm:col-span-2">
                  <Field label="Notes"><textarea name="notes" rows={4} defaultValue={c.notes ?? ""} className={inputClass} /></Field>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">Source: {c.source_key ?? "—"}{c.source_detail ? ` · ${c.source_detail}` : ""} · Added {qatarDate(c.created_at)}</p>
              {writable && <div className="mt-4"><SubmitButton>Save company</SubmitButton></div>}
            </Card>
          </fieldset>
        </form>
        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 font-semibold">Contacts</h2>
            <ul className="space-y-2 text-sm">
              {(contacts.data ?? []).map((p) => (
                <li key={p.id}>
                  <p className="font-medium">{p.full_name ?? "—"}{p.job_title && <span className="text-slate-500"> · {p.job_title}</span>}</p>
                  <p className="text-xs text-slate-400">{[p.email, p.phone_e164 && `+${p.phone_e164}`].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
              {!contacts.data?.length && <li className="text-slate-500">No contacts.</li>}
            </ul>
          </Card>
          {(similar.data ?? []).length > 0 && (
            <Card>
              <h2 className="mb-3 font-semibold text-amber-300">Possible duplicates</h2>
              <ul className="space-y-3 text-sm">
                {(similar.data as { id: string; name: string; country: string | null; match_reason: string }[]).map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/companies/${s.id}`} className="hover:text-cyan">{s.name}</Link>
                    <span className="text-xs text-slate-500"> · {s.match_reason === "same_website" ? "same website" : "similar name"}{s.country ? ` · ${s.country}` : ""}</span>
                    {can("crm.delete") && (
                      <form action={mergeCompaniesAction} className="mt-1">
                        <input type="hidden" name="keep" value={c.id} />
                        <input type="hidden" name="merge" value={s.id} />
                        <ConfirmButton message={`Merge "${s.name}" into "${c.name}"? Its contacts and leads move here and it is deleted.`}>
                          <Merge className="h-4 w-4" /> Merge into this company
                        </ConfirmButton>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
      <Card className="mt-5">
        <h2 className="mb-3 font-semibold">Leads</h2>
        <ul className="divide-y divide-white/5">
          {(leads.data ?? []).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <Link href={`/admin/leads/${l.id}`} className="hover:text-cyan">{l.service || l.name || "Lead"} <span className="text-xs text-slate-500">· {qatarDate(l.created_at)}</span></Link>
              <span className="flex items-center gap-2"><ScoreBadge score={l.score} /><StageBadge stage={l.stage} /></span>
            </li>
          ))}
          {!leads.data?.length && <li className="py-3 text-sm text-slate-500">No leads.</li>}
        </ul>
      </Card>
    </>
  );
}
