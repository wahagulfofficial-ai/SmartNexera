import Link from "next/link";
import { AppFlash } from "@/components/workspace/flash";
import { UploadForm } from "@/components/fm/client";
import { Empty, FmHeader, Fold, OptionField, Pager, Pill, ghostButton, one, pageOf, withQuery } from "@/components/fm/ui";
import { Card, Field, inputClass } from "@/components/admin/ui";
import { DOC_TYPES, DOC_TYPE_LABELS, departmentLabel, isDepartment, type DocType } from "@/lib/fm/departments";
import { fmOptions, requireFm } from "@/lib/fm/server";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";

const PAGE = 30;

export default async function DocumentsPage({ searchParams }: PageProps<"/app/fm/documents">) {
  const sp = await searchParams;
  const { supabase, workspace, locale, f, departments, canWrite } = await requireFm();
  const d = f.documents;
  const ws = workspace.id;
  const search = one(sp.q).trim().slice(0, 200);
  const type = (DOC_TYPES as readonly string[]).includes(one(sp.type)) ? one(sp.type) : "";
  const department = isDepartment(sp.department) ? sp.department : "";
  const page = pageOf(sp.page);
  let query = supabase.from("fm_documents").select("id, file_name, doc_type, department, period_month, read_by_ai, analysed_at, created_at, fm_contractors(name)").eq("workspace_id", ws);
  if (type) query = query.eq("doc_type", type);
  if (department) query = query.eq("department", department);
  const [{ data }, options, { data: hits }] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id").range((page - 1) * PAGE, page * PAGE),
    fmOptions(supabase, ws),
    search ? supabase.rpc("fm_search_documents", { ws, p_query: search, p_department: department || null, p_doc_type: type || null, p_limit: 12 }) : Promise.resolve({ data: null }),
  ]);
  const docs = (data ?? []).slice(0, PAGE);
  const found = (hits ?? []) as { document_id: string; file_name: string; ref: string; content: string }[];

  return (
    <div>
      <AppFlash searchParams={sp} t={getWorkspaceDictionary(locale).app} locale={locale} />
      <FmHeader title={f.tabs.documents} subtitle={d.subtitle} />
      {canWrite ? (
        <Fold title={d.uploadTitle} open={!docs.length && !type && !department && !search}>
          <UploadForm labels={d} common={f.common}>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={d.type}>
                <select name="docType" defaultValue="auto" className={inputClass}><option value="auto">{d.autoType}</option>{DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t][locale]}</option>)}</select>
              </Field>
              <Field label={f.common.department}>
                <select name="department" defaultValue="auto" className={inputClass}><option value="auto">{d.autoDepartment}</option><option value="">{f.common.general}</option>{departments.map((x) => <option key={x} value={x}>{departmentLabel(x, locale)}</option>)}</select>
              </Field>
              <OptionField name="contractorId" label={f.common.contractor} options={options.contractors} none="—" />
              <Field label={d.month}><input type="month" name="month" className={inputClass} /></Field>
            </div>
          </UploadForm>
        </Fold>
      ) : <p className="mb-4 text-sm text-amber-200">{f.common.readOnly}</p>}

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={search} placeholder={d.searchPlaceholder} aria-label={d.searchPlaceholder} className={`${inputClass} sm:!w-72`} />
        <select name="type" defaultValue={type} aria-label={d.type} className={`${inputClass} sm:!w-52`}><option value="">{d.type}: {f.common.all}</option>{DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t][locale]}</option>)}</select>
        <select name="department" defaultValue={department} aria-label={f.common.department} className={`${inputClass} sm:!w-52`}><option value="">{f.common.department}: {f.common.all}</option>{departments.map((x) => <option key={x} value={x}>{departmentLabel(x, locale)}</option>)}</select>
        <button type="submit" className={ghostButton}>{f.common.search}</button>
      </form>

      {search && (
        <Card className="mb-6">
          <h2 className="mb-3 font-semibold">{d.results}</h2>
          {found.length === 0 ? <p className="text-sm text-slate-400">{d.noResults}</p> : (
            <ul className="space-y-3">
              {found.map((h, i) => (
                <li key={i} className="border-t border-white/5 pt-3 first:border-0 first:pt-0">
                  <Link href={`/app/fm/documents/${h.document_id}`} className="text-sm font-medium text-cyan hover:underline">{h.file_name} · {h.ref}</Link>
                  <p dir="auto" className="mt-1 line-clamp-4 whitespace-pre-line break-words text-xs text-slate-300">{h.content}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {docs.length === 0 ? <Empty>{d.empty}</Empty> : (
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {docs.map((x) => (
            <li key={x.id}>
              <Link href={`/app/fm/documents/${x.id}`} className="block px-4 py-3 hover:bg-white/[0.04]">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 basis-40 break-words text-sm font-medium">{x.file_name}</span>
                  {x.analysed_at && <Pill tone="info">{d.analysis}</Pill>}
                  <Pill>{DOC_TYPE_LABELS[x.doc_type as DocType][locale]}</Pill>
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  {[departmentLabel(x.department, locale), (x.fm_contractors as unknown as { name: string } | null)?.name, x.period_month?.slice(0, 7)].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} more={(data?.length ?? 0) > PAGE} href={(p) => withQuery("/app/fm/documents", { type, department, q: search, page: p })} f={f} />
    </div>
  );
}
