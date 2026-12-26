import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/admin/ui";
import { AppFlash } from "@/components/workspace/flash";
import { UploadForm } from "@/components/fm/client";
import { DeleteButton } from "@/components/fm/delete-button";
import { JobForm, type Job } from "@/components/fm/job-form";
import { FmHeader } from "@/components/fm/ui";
import { fmOptions, isUuid, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";

export default async function JobPage({ params, searchParams }: PageProps<"/app/fm/maintenance/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, canWrite, isManager } = await requireFm();
  if (!isUuid(id)) notFound();
  const [{ data }, options, { data: members }, { data: docs }] = await Promise.all([
    supabase.from("fm_work_orders").select("*").eq("id", id).maybeSingle(),
    fmOptions(supabase, workspace.id),
    supabase.from("workspace_members").select("user_id, full_name").eq("workspace_id", workspace.id).eq("status", "active").order("full_name"),
    supabase.from("fm_documents").select("id, file_name").eq("work_order_id", id).order("created_at"),
  ]);
  if (!data) notFound();
  const job = data as Job;
  return (
    <div className="max-w-5xl">
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={job.title} subtitle={[f.kinds[job.kind as "ppm"], job.reference].filter(Boolean).join(" · ")} />
      {!canWrite && <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}
      <Card className="mb-6">
        <fieldset disabled={!canWrite}>
          <JobForm job={job} f={f} locale={locale} timeZone={workspace.timeZone} departments={departments} contractors={options.contractors} equipment={options.equipment} members={(members ?? []).map((m) => ({ id: m.user_id, name: m.full_name || "—" }))} />
        </fieldset>
      </Card>
      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">{f.maintenance.evidence}</h2>
        {!docs?.length ? <p className="mb-4 text-sm text-slate-400">{f.maintenance.noEvidence}</p> : (
          <ul className="mb-4 space-y-1 text-sm">{docs.map((d) => <li key={d.id}><Link href={`/app/fm/documents/${d.id}`} className="break-all text-cyan hover:underline">{d.file_name}</Link></li>)}</ul>
        )}
        {canWrite && (
          <UploadForm labels={{ ...f.documents, file: f.maintenance.addEvidence }} common={f.common} openAfter={false}>
            <input type="hidden" name="docType" value="evidence" />
            <input type="hidden" name="workOrderId" value={job.id} />
            <input type="hidden" name="department" value={job.department ?? ""} />
            <input type="hidden" name="contractorId" value={job.contractor_id ?? ""} />
          </UploadForm>
        )}
      </Card>
      {isManager && canWrite && <DeleteButton kind="job" id={job.id} label={f.common.delete} />}
    </div>
  );
}
