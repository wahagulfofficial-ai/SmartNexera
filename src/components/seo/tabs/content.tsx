import Link from "next/link";
import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import type { ContentBrief } from "@/lib/seo/ai";
import { requestPublish, saveContent } from "@/app/seo/actions";
import { checkContent } from "@/lib/seo/content-quality";
import { RunButton } from "../run-button";
import { Card, Empty, Field, SectionTitle, SubmitButton, Table, Td, inputClass } from "../ui";

const TYPES: [string, string][] = [["service_page", "Service page"], ["product_description", "Product description"], ["blog_article", "Blog article"], ["industry_guide", "Industry guide"], ["landing_page", "Landing page"], ["location_page", "Location page"], ["faq", "FAQ"], ["comparison", "Comparison article"], ["educational", "Educational content"], ["other", "Other"]];

export async function ContentTab({ ctx, sp }: TabProps) {
  const { supabase, site, can } = ctx;
  const editId = typeof sp.edit === "string" ? sp.edit : null;
  const [{ data: items }, { data: current }, { data: pages }] = await Promise.all([
    supabase.from("seo_content").select("id, title, content_type, target_keyword, status, ai_generated, language, updated_at").eq("website_id", site.id).order("updated_at", { ascending: false }).limit(200),
    editId && /^[0-9a-f-]{36}$/.test(editId) ? supabase.from("seo_content").select("*").eq("id", editId).eq("website_id", site.id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("seo_gsc_snapshots").select("by_page").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const brief = (current?.brief ?? {}) as Partial<ContentBrief>;
  const { data: others } = current
    ? await supabase.from("seo_content").select("title, body").eq("website_id", site.id).neq("id", current.id).order("updated_at", { ascending: false }).limit(60)
    : { data: [] as { title: string; body: string | null }[] };
  const checks = current ? checkContent(current.body ?? "", brief, current.target_keyword, (others ?? []).map((o) => ({ title: o.title, body: o.body ?? "" }))) : [];
  const base = `/seo/w/${site.id}/content`;
  return (
    <div className="space-y-6">
      {current || sp.new ? (
        <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
          <Card>
            <form action={saveContent} className="space-y-3">
              <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} />
              {current && <input type="hidden" name="content" value={current.id} />}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Title"><input name="title" defaultValue={current?.title ?? ""} required className={inputClass} /></Field>
                <Field label="Type"><select name="content_type" defaultValue={current?.content_type ?? "blog_article"} className={inputClass}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label="Target keyword"><input name="target_keyword" defaultValue={current?.target_keyword ?? ""} className={inputClass} /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Language"><input name="language" defaultValue={current?.language ?? site.primary_language} className={inputClass} /></Field>
                  <Field label="Status"><select name="status" defaultValue={current?.status ?? "draft"} className={inputClass}><option value="draft">Draft</option><option value="in_review">In review</option><option value="approved">Approved</option>{can.manage && <option value="published">Published</option>}</select></Field>
                </div>
              </div>
              <Field label="Body (Markdown)"><textarea name="body" rows={24} defaultValue={current?.body ?? ""} dir="auto" className={`${inputClass} font-mono text-xs`} /></Field>
              <div className="flex flex-wrap gap-2"><SubmitButton>Save</SubmitButton><Link href={base} className="rounded-lg border border-white/15 px-4 py-2 text-sm">Close</Link></div>
            </form>
            {current && current.status !== "published" && (
              <form action={requestPublish} className="mt-3">
                <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} /><input type="hidden" name="content" value={current.id} />
                <button className="text-sm text-cyan hover:underline">Request approval to publish →</button>
              </form>
            )}
          </Card>
          <div className="space-y-6">
          {current && (
            <Card>
              <h2 className="mb-2 font-semibold">Quality checks</h2>
              <ul className="space-y-2 text-sm">
                {checks.map((c) => (
                  <li key={c.label}>
                    <span className={c.ok ? "text-emerald-300" : c.severity === "high" ? "text-rose-300" : "text-amber-200"}>{c.ok ? "✓" : "!"} {c.label}</span>
                    <p className="text-xs text-slate-400">{c.detail}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-slate-500">Checked on the saved version. Content must be original, accurate and written for people: no doorway pages, keyword stuffing, fake reviews or misleading claims.</p>
            </Card>
          )}
          {current && Object.keys(brief).length > 0 && (
            <Card>
              <h2 className="mb-2 font-semibold">SEO brief</h2>
              <dl className="space-y-2 text-sm">
                <div><dt className="text-xs text-slate-500">Search intent</dt><dd className="capitalize">{brief.search_intent}</dd></div>
                <div><dt className="text-xs text-slate-500">Keywords</dt><dd>{brief.primary_keyword} · {brief.secondary_keywords?.join(", ")}</dd></div>
                <div><dt className="text-xs text-slate-500">SEO title ({brief.seo_title?.length ?? 0})</dt><dd>{brief.seo_title}</dd></div>
                <div><dt className="text-xs text-slate-500">Meta description ({brief.meta_description?.length ?? 0})</dt><dd>{brief.meta_description}</dd></div>
                <div><dt className="text-xs text-slate-500">Headings</dt><dd>{brief.outline?.map((o, i) => <p key={i} className={o.level === "h3" ? "ps-6 text-slate-400" : o.level === "h2" ? "ps-3" : "font-semibold"}>{o.level.toUpperCase()} {o.text}</p>)}</dd></div>
                <div><dt className="text-xs text-slate-500">Keyword placement</dt><dd>{brief.keyword_placement}</dd></div>
                <div><dt className="text-xs text-slate-500">Internal links</dt><dd>{brief.internal_links?.map((l) => <p key={l.url + l.anchor}>&quot;{l.anchor}&quot; → {l.url} <span className="text-slate-500">({l.reason})</span></p>)}</dd></div>
                <div><dt className="text-xs text-slate-500">External references</dt><dd>{brief.external_references?.map((r) => <p key={r.source}>{r.source} <span className="text-slate-500">({r.why})</span></p>)}</dd></div>
                <div><dt className="text-xs text-slate-500">FAQ</dt><dd>{brief.faq?.map((f) => <p key={f.question}><strong>{f.question}</strong> {f.answer}</p>)}</dd></div>
                <div><dt className="text-xs text-slate-500">Schema</dt><dd>{brief.schema_suggestions?.join(", ")}</dd></div>
                <div><dt className="text-xs text-slate-500">Call to action</dt><dd>{brief.call_to_action}</dd></div>
                {brief.fact_check_notes?.length ? <div><dt className="text-xs text-amber-200">Check before publishing</dt><dd className="text-amber-100/80">{brief.fact_check_notes.join(" · ")}</dd></div> : null}
              </dl>
            </Card>
          )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
          <div>
            <SectionTitle action={<Link href={`${base}?new=1`} className="rounded-lg border border-white/15 px-3 py-1.5 text-sm">+ Blank draft</Link>}>Content</SectionTitle>
            {!items?.length ? <Empty>No drafts yet. Generate an SEO brief and draft with the Content SEO Specialist, or write one yourself.</Empty> : (
              <Table head={["Title", "Type", "Keyword", "Status", "Updated"]}>
                {items.map((c) => <tr key={c.id}><Td><Link href={`${base}?edit=${c.id}`} className="font-medium hover:text-cyan">{c.title}</Link>{c.ai_generated && <span className="ms-2 text-xs text-slate-500">AI draft</span>}</Td><Td className="text-xs">{TYPES.find((t) => t[0] === c.content_type)?.[1]}</Td><Td className="text-xs">{c.target_keyword ?? "—"}</Td><Td className="text-xs capitalize">{c.status.replace("_", " ")}</Td><Td className="text-xs text-slate-500">{fmtDateTime(c.updated_at)}</Td></tr>)}
              </Table>
            )}
            {pages?.by_page && (pages.by_page as unknown[]).length > 0 && <p className="mt-3 text-xs text-slate-500">Content performance for published pages is in the Search Console and Analytics tabs (clicks, impressions and organic sessions per page).</p>}
          </div>
          {can.content && (
            <Card>
              <h2 className="mb-1 font-semibold">AI content brief + draft</h2>
              <p className="mb-3 text-xs text-slate-400">Original, people-first content with intent, keywords, title, description, headings, internal links, references, FAQ, schema and a call to action. Facts to verify are flagged.</p>
              <form id="brief-form" className="space-y-3">
                <Field label="Type"><select name="contentType" className={inputClass}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label="Topic"><input name="topic" required className={inputClass} placeholder="e.g. Office cleaning services in Doha" /></Field>
                <Field label="Target keyword (optional)"><input name="keyword" className={inputClass} /></Field>
                <Field label="Language"><input name="language" defaultValue={site.primary_language} className={inputClass} /></Field>
                <Field label="Notes for the writer"><textarea name="notes" rows={3} className={inputClass} placeholder="Facts, offers, tone, what to avoid…" /></Field>
              </form>
              <div className="mt-3"><RunButton websiteId={site.id} job="content_brief" formId="brief-form" label="Generate brief and draft" busyLabel="Writing… (about a minute)" /></div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
