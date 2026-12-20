import type { TabProps } from "@/lib/seo/tabs";
import { fmtDate, fmtNum, fmtPct } from "@/lib/seo/context";
import { findCannibalization, type GscRow } from "@/lib/seo/google";
import { addKeyword, importKeywordMetrics, updateKeyword } from "@/app/seo/actions";
import { strikingDistance, type GscQueryRow } from "@/lib/seo/keywords";
import { RunButton } from "../run-button";
import { Card, Empty, Field, NotConnected, PriorityBadge, SectionTitle, Source, SubmitButton, Table, Td, inputClass } from "../ui";

export async function KeywordsTab({ ctx, sp }: TabProps) {
  const { supabase, site, can } = ctx;
  const filter = typeof sp.source === "string" ? sp.source : "all";
  let q = supabase.from("seo_keywords").select("*").eq("website_id", site.id).order("priority").order("impressions", { ascending: false, nullsFirst: false }).limit(500);
  if (filter !== "all") q = q.eq("source", filter);
  const [{ data: kws }, { data: gsc }, { data: comps }, { data: allKw }] = await Promise.all([
    q,
    supabase.from("seo_gsc_snapshots").select("by_query, by_query_page, start_date, end_date").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_competitors").select("name, url, analysis, analyzed_at").eq("website_id", site.id).not("analysis", "is", null),
    supabase.from("seo_keywords").select("keyword").eq("website_id", site.id).limit(5000),
  ]);
  const cannibal = gsc ? findCannibalization((gsc.by_query_page ?? []) as GscRow[]).slice(0, 20) : [];
  const quickWins = gsc ? strikingDistance((gsc.by_query ?? []) as GscQueryRow[]) : [];
  const have = new Set((allKw ?? []).map((k) => k.keyword.toLowerCase()));
  const gaps = (comps ?? []).flatMap((c) => (((c.analysis as { keyword_gaps?: { keyword: string; intent: string; evidence: string; priority: string }[] } | null)?.keyword_gaps) ?? []).map((g) => ({ ...g, competitor: c.name })))
    .filter((g) => g.keyword && !have.has(g.keyword.toLowerCase()));
  const clusterStats = [...(kws ?? []).reduce((m, k) => {
    const key = k.cluster || "Unclustered";
    const e = m.get(key) ?? { n: 0, impressions: 0, pages: new Set<string>() };
    e.n++; e.impressions += k.impressions ?? 0; if (k.target_url) e.pages.add(k.target_url);
    return m.set(key, e);
  }, new Map<string, { n: number; impressions: number; pages: Set<string> }>())].sort((a, b) => b[1].impressions - a[1].impressions);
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
          <p className="mt-2 text-xs text-slate-500">Search volume and difficulty are never invented: they show &quot;Not available&quot; until you import them from a keyword tool below (the source is shown under each number). Intent for Search Console queries is set by simple word rules and can be blank. Positions, clicks and impressions are measured by Google Search Console (28-day average).</p>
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

      <SectionTitle>Quick wins: queries on page 1-2 of Google</SectionTitle>
      {!gsc ? <NotConnected what="Google Search Console" websiteId={site.id} canManage={can.manage}>Opportunities come from your real positions in Google.</NotConnected> : quickWins.length ? (
        <>
          <Table head={["Query", "Avg. position", "Impressions", "Clicks", "CTR", ""]}>
            {quickWins.map((w) => (
              <tr key={w.keyword}>
                <Td className="font-medium">{w.keyword}</Td><Td>{w.position}</Td><Td>{fmtNum(w.impressions)}</Td><Td>{fmtNum(w.clicks)}</Td><Td>{fmtPct(w.ctr)}</Td>
                <Td>{can.analyst && !have.has(w.keyword.toLowerCase()) && (
                  <form action={addKeyword}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} /><input type="hidden" name="keyword" value={w.keyword} /><input type="hidden" name="priority" value="high" /><button className="text-xs text-cyan hover:underline">Track</button></form>
                )}</Td>
              </tr>
            ))}
          </Table>
          <Source>Google Search Console, {gsc.start_date} to {gsc.end_date}. Positions 4-20 with at least 20 impressions: Google already sees the page as relevant, so better titles, content and internal links here usually pay off fastest. Rankings are not guaranteed.</Source>
        </>
      ) : <Empty>No queries in positions 4-20 with enough impressions yet.</Empty>}

      <SectionTitle>Keyword gaps vs competitors</SectionTitle>
      {gaps.length ? (
        <Table head={["Topic / keyword", "Intent", "Evidence", "Competitor", "Priority", ""]}>
          {gaps.slice(0, 40).map((g, i) => (
            <tr key={`${g.keyword}-${i}`}>
              <Td className="font-medium">{g.keyword}</Td><Td className="text-xs capitalize">{g.intent}</Td><Td className="text-xs text-slate-400">{g.evidence}</Td><Td className="text-xs">{g.competitor}</Td><Td><PriorityBadge p={g.priority} /></Td>
              <Td>{can.analyst && (
                <form action={addKeyword}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} /><input type="hidden" name="keyword" value={g.keyword} /><input type="hidden" name="intent" value={g.intent} /><input type="hidden" name="priority" value={g.priority} /><input type="hidden" name="language" value={site.primary_language} /><input type="hidden" name="country" value={site.country ?? ""} /><button className="text-xs text-cyan hover:underline">Add</button></form>
              )}</Td>
            </tr>
          ))}
        </Table>
      ) : <Empty>Analyze a competitor in the Competitors tab. Topics it targets (from its public pages and sitemap) that are missing from your keyword list appear here. No volume or difficulty is guessed.</Empty>}

      <SectionTitle>Keyword clusters</SectionTitle>
      {clusterStats.length ? (
        <Table head={["Cluster", "Keywords", "Impressions (Search Console)", "Mapped pages"]}>
          {clusterStats.map(([name, c]) => <tr key={name}><Td className="font-medium">{name}</Td><Td>{c.n}</Td><Td>{c.impressions ? fmtNum(c.impressions) : "—"}</Td><Td className="text-xs">{c.pages.size ? [...c.pages].slice(0, 3).join(", ") + (c.pages.size > 3 ? ` +${c.pages.size - 3}` : "") : <span className="text-amber-200/80">No page mapped yet</span>}</Td></tr>)}
        </Table>
      ) : <Empty>Clusters appear once keywords have a cluster (AI ideas set one automatically).</Empty>}

      {can.analyst && (
        <Card>
          <h2 className="mb-1 font-semibold">Import search volume and difficulty</h2>
          <p className="mb-3 text-sm text-slate-400">Paste rows exported from a keyword tool you trust (Google Keyword Planner, Semrush, Ahrefs…): <code>keyword, volume, difficulty</code>. Leave a value empty if the tool did not give one. The source you name is shown next to every number.</p>
          <form action={importKeywordMetrics} className="space-y-3">
            <input type="hidden" name="website" value={site.id} />
            <Field label="Data source" hint="Tool and export date"><input name="metrics_source" required minLength={3} placeholder="Google Keyword Planner, Dec 2026" className={inputClass} /></Field>
            <Field label="Rows"><textarea name="rows" rows={5} required className={`${inputClass} font-mono text-xs`} placeholder={"keyword,volume,difficulty\nai chatbot for restaurants,320,28"} /></Field>
            <SubmitButton>Import metrics</SubmitButton>
          </form>
        </Card>
      )}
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
