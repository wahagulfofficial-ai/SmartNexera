import type { TabProps } from "@/lib/seo/tabs";
import { fmtDate, fmtNum, fmtPct } from "@/lib/seo/context";
import { findCannibalization, type GscRow } from "@/lib/seo/google";
import { addKeyword, updateKeyword } from "@/app/seo/actions";
import { RunButton } from "../run-button";
import { Card, Empty, Field, NotConnected, PriorityBadge, SectionTitle, Source, SubmitButton, Table, Td, inputClass } from "../ui";

export async function KeywordsTab({ ctx, sp }: TabProps) {
  const { supabase, site, can } = ctx;
  const filter = typeof sp.source === "string" ? sp.source : "all";
  let q = supabase.from("seo_keywords").select("*").eq("website_id", site.id).order("priority").order("impressions", { ascending: false, nullsFirst: false }).limit(500);
  if (filter !== "all") q = q.eq("source", filter);
  const [{ data: kws }, { data: gsc }] = await Promise.all([q, supabase.from("seo_gsc_snapshots").select("by_query_page, start_date, end_date").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle()]);
  const cannibal = gsc ? findCannibalization((gsc.by_query_page ?? []) as GscRow[]).slice(0, 20) : [];
  const clusters = [...new Set((kws ?? []).map((k) => k.cluster).filter(Boolean))];
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2 text-sm">
              {[["all", "All"], ["search_console", "From Search Console"], ["manual", "Manual"], ["ai_suggestion", "AI ideas"]].map(([k, l]) => (
                <a key={k} href={`?source=${k}`} className={`rounded-full border px-3 py-1 ${k === filter ? "border-cyan/50 text-cyan" : "border-white/10 text-slate-400"}`}>{l}</a>
              ))}
            </div>
            {can.analyst && <RunButton websiteId={site.id} job="keyword_ideas" label="AI keyword ideas" busyLabel="Researching…" variant="ghost" />}
          </div>
          {!kws?.length ? <Empty>No keywords yet. Add target keywords, connect Search Console to import the queries you already appear for, or ask for AI ideas.</Empty> : (
            <Table head={["Keyword", "Intent", "Volume", "Difficulty", "Avg. position", "Clicks / Impr.", "Target URL", "Priority", "Cluster", "Source", "Updated"]}>
              {kws.map((k) => (
                <tr key={k.id}>
                  <Td className="font-medium">{k.keyword}<div className="text-xs text-slate-500">{[k.country, k.language].filter(Boolean).join(" · ")}</div></Td>
                  <Td className="text-xs capitalize">{k.intent ?? "—"}</Td>
                  <Td className="text-xs">{k.search_volume !== null ? <>{fmtNum(k.search_volume)}<div className="text-slate-500">{k.metrics_source}</div></> : <span className="text-slate-500">Not available</span>}</Td>
                  <Td className="text-xs">{k.difficulty !== null ? k.difficulty : <span className="text-slate-500">Not available</span>}</Td>
                  <Td className="text-xs">{k.position !== null ? <span title={k.position_source ?? ""}>{fmtNum(Number(k.position), 1)}</span> : "—"}</Td>
                  <Td className="text-xs">{k.impressions !== null ? `${fmtNum(k.clicks)} / ${fmtNum(k.impressions)}` : "—"}</Td>
                  <Td colSpan={3}>
                    {can.analyst ? (
                      <form action={updateKeyword} className="flex flex-wrap gap-1">
                        <input type="hidden" name="website" value={site.id} /><input type="hidden" name="keyword_id" value={k.id} />
                        <input name="target_url" defaultValue={k.target_url ?? ""} placeholder="/page" className="w-36 rounded border border-white/10 bg-navy px-2 py-1 text-xs" />
                        <select name="priority" defaultValue={k.priority} className="rounded border border-white/10 bg-navy px-1 py-1 text-xs">{["critical", "high", "medium", "low"].map((p) => <option key={p}>{p}</option>)}</select>
                        <input name="cluster" defaultValue={k.cluster ?? ""} placeholder="cluster" className="w-24 rounded border border-white/10 bg-navy px-2 py-1 text-xs" />
                        <button className="rounded border border-white/15 px-2 text-xs">Save</button>
                        <button name="delete" value="1" className="rounded px-1 text-xs text-red-300">✕</button>
                      </form>
                    ) : <span className="text-xs">{k.target_url ?? "—"} · <PriorityBadge p={k.priority} /> · {k.cluster ?? ""}</span>}
                  </Td>
                  <Td className="text-xs">{k.source.replace("_", " ")}{k.is_estimate && <div className="text-amber-200/80">unmeasured</div>}</Td>
                  <Td className="text-xs text-slate-500">{fmtDate(k.last_updated)}</Td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-2 text-xs text-slate-500">Search volume and difficulty are never invented: they show &quot;Not available&quot; until a keyword data provider (e.g. SEMrush, Ahrefs) is connected. Positions, clicks and impressions are measured by Google Search Console (28-day average).</p>
        </div>
        {can.analyst && (
          <Card>
            <h2 className="mb-3 font-semibold">Add keywords</h2>
            <form action={addKeyword} className="space-y-3">
              <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} />
              <Field label="Keywords" hint="One per line"><textarea name="keyword" rows={4} required className={inputClass} /></Field>
              <Field label="Intent"><select name="intent" className={inputClass}><option value="">Not set</option>{["informational", "commercial", "navigational", "transactional"].map((i) => <option key={i}>{i}</option>)}</select></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Country"><input name="country" defaultValue={site.country ?? ""} className={inputClass} /></Field>
                <Field label="Language"><input name="language" defaultValue={site.primary_language} className={inputClass} /></Field>
              </div>
              <Field label="Target URL"><input name="target_url" className={inputClass} /></Field>
              <Field label="Cluster"><input name="cluster" list="clusters" className={inputClass} /><datalist id="clusters">{clusters.map((c) => <option key={c} value={c!} />)}</datalist></Field>
              <Field label="Priority"><select name="priority" defaultValue="medium" className={inputClass}>{["critical", "high", "medium", "low"].map((p) => <option key={p}>{p}</option>)}</select></Field>
              <SubmitButton>Add</SubmitButton>
            </form>
          </Card>
        )}
      </div>
      <SectionTitle>Keyword cannibalization</SectionTitle>
      {!gsc ? <NotConnected what="Google Search Console" websiteId={site.id} canManage={can.manage}>Cannibalization is detected from real Search Console query and page data.</NotConnected> : cannibal.length ? (
        <Table head={["Query", "Impressions", "Competing pages (impressions · position)"]}>
          {cannibal.map((c) => <tr key={c.query}><Td className="font-medium">{c.query}</Td><Td>{fmtNum(c.impressions)}</Td><Td className="text-xs">{c.pages.map((p) => <div key={p.page} className="break-all">{p.page} <span className="text-slate-500">· {fmtNum(p.impressions)} · pos {p.position}</span></div>)}</Td></tr>)}
        </Table>
      ) : <Empty>No query splits its impressions across several pages. Good.</Empty>}
      {gsc && <Source>Google Search Console, {gsc.start_date} to {gsc.end_date}. A query counts when two or more pages each get at least 15% of its impressions.</Source>}
    </div>
  );
}

export async function RankingsTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: gsc }, { data: hist }] = await Promise.all([
    supabase.from("seo_gsc_snapshots").select("by_query, start_date, end_date, fetched_at").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_keyword_rankings").select("keyword, date, position").eq("website_id", site.id).order("date", { ascending: false }).limit(3000),
  ]);
  if (!gsc) return <NotConnected what="Google Search Console" websiteId={site.id} canManage={can.manage}>Google rankings here are real average positions from Search Console. We do not scrape Google results.</NotConnected>;
  const dates = [...new Set((hist ?? []).map((h) => h.date))].slice(0, 8).reverse();
  const byKw = new Map<string, Record<string, number>>();
  for (const h of hist ?? []) byKw.set(h.keyword, { ...(byKw.get(h.keyword) ?? {}), [h.date]: Number(h.position) });
  const rows = (gsc.by_query as GscRow[]).slice(0, 100);
  return (
    <div className="space-y-6">
      {dates.length > 1 && (
        <>
          <SectionTitle>Position history (tracked top queries, daily)</SectionTitle>
          <Table head={["Keyword", ...dates.map((d) => d.slice(5)), "Change"]}>
            {[...byKw.entries()].slice(0, 50).map(([k, v]) => {
              const firstD = dates.find((d) => v[d] !== undefined);
              const lastD = [...dates].reverse().find((d) => v[d] !== undefined);
              const change = firstD && lastD ? Math.round((v[firstD] - v[lastD]) * 10) / 10 : null;
              return <tr key={k}><Td>{k}</Td>{dates.map((d) => <Td key={d} className="text-xs">{v[d] !== undefined ? v[d].toFixed(1) : "—"}</Td>)}<Td className={change && change > 0 ? "text-emerald-300" : change && change < 0 ? "text-red-300" : ""}>{change === null ? "—" : change > 0 ? `▲ ${change}` : change < 0 ? `▼ ${-change}` : "0"}</Td></tr>;
            })}
          </Table>
        </>
      )}
      <SectionTitle>Queries you appear for on Google</SectionTitle>
      <Table head={["Query", "Avg. position", "Clicks", "Impressions", "CTR"]}>
        {rows.map((r) => <tr key={r.keys[0]}><Td>{r.keys[0]}</Td><Td>{r.position.toFixed(1)}</Td><Td>{fmtNum(r.clicks)}</Td><Td>{fmtNum(r.impressions)}</Td><Td>{fmtPct(r.ctr)}</Td></tr>)}
      </Table>
      <Source>Google Search Console, {gsc.start_date} to {gsc.end_date} (average position across all searches; personalized results vary).</Source>
    </div>
  );
}
