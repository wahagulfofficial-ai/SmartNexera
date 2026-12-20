import Link from "next/link";
import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime, fmtNum } from "@/lib/seo/context";
import { AGENT_LABELS, type Agent } from "@/lib/seo/types";
import { SCORE_BASE } from "@/lib/seo/analyze";
import { cwvRating } from "@/lib/seo/pagespeed";
import { updateIssue } from "@/app/seo/actions";
import { RunButton } from "../run-button";
import { Card, Empty, HealthBadge, NotConnected, PriorityBadge, SectionTitle, Stat, Table, Td, Source } from "../ui";
import type { IndexStatus } from "@/lib/seo/google";
import { BingSection, CrawlImportSection } from "./sources";

type IssueRow = { id: number; agent: string; code: string; title: string; priority: string; affected_count: number; affected_urls: string[]; evidence: string | null; recommendation: string | null; status: string };

function IssueList({ issues, websiteId, canEdit, back }: { issues: IssueRow[]; websiteId: string; canEdit: boolean; back: string }) {
  if (!issues.length) return <Empty>No issues in this group.</Empty>;
  return (
    <div className="space-y-2">
      {issues.map((i) => (
        <details key={i.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2">
            <PriorityBadge p={i.priority} />
            <span className={`font-medium ${i.status !== "open" ? "text-slate-500 line-through" : ""}`}>{i.title}</span>
            <span className="text-xs text-slate-500">{AGENT_LABELS[i.agent as Agent] ?? i.agent} · {i.affected_count} URL(s){i.status !== "open" ? ` · ${i.status}` : ""}</span>
          </summary>
          <div className="mt-3 space-y-2 text-slate-300">
            {i.evidence && <p><span className="text-slate-500">Evidence: </span>{i.evidence}</p>}
            {i.recommendation && <p><span className="text-slate-500">Recommendation: </span>{i.recommendation}</p>}
            {i.affected_urls.length > 0 && <ul className="max-h-40 overflow-auto text-xs text-slate-400">{i.affected_urls.slice(0, 50).map((u) => <li key={u} className="break-all">{u}</li>)}</ul>}
            {canEdit && (
              <form action={updateIssue} className="flex gap-2">
                <input type="hidden" name="website" value={websiteId} /><input type="hidden" name="issue" value={i.id} /><input type="hidden" name="back" value={back} />
                {i.status === "open" ? <>
                  <button name="status" value="fixed" className="rounded border border-emerald-500/40 px-2 py-1 text-xs text-emerald-300">Mark fixed</button>
                  <button name="status" value="ignored" className="rounded border border-white/15 px-2 py-1 text-xs">Ignore</button>
                </> : <button name="status" value="open" className="rounded border border-white/15 px-2 py-1 text-xs">Reopen</button>}
              </form>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function startedRecently(iso: string) {
  return Date.now() - Date.parse(iso) < 10 * 60_000;
}

async function latestAudit(ctx: TabProps["ctx"]) {
  const { data } = await ctx.supabase.from("seo_audits").select("*").eq("website_id", ctx.site.id).order("started_at", { ascending: false }).limit(10);
  return { history: data ?? [], latest: (data ?? []).find((a) => a.status === "completed") ?? null };
}

export async function AuditTab({ ctx, sp }: TabProps) {
  const { supabase, site, can } = ctx;
  const { history, latest } = await latestAudit(ctx);
  const agent = typeof sp.agent === "string" ? sp.agent : "all";
  const [{ data: issues }, { data: pages }] = latest
    ? await Promise.all([
        supabase.from("seo_issues").select("*").eq("audit_id", latest.id).order("priority").limit(300),
        supabase.from("seo_pages").select("id, url, status_code, title, meta_description, h1, word_count, noindex, depth, inlinks, response_ms").eq("audit_id", latest.id).order("depth", { nullsFirst: false }).limit(200),
      ])
    : [{ data: [] }, { data: [] }];
  const list = ((issues ?? []) as IssueRow[]).filter((i) => agent === "all" || i.agent === agent).sort((a, b) => ["critical", "high", "medium", "low"].indexOf(a.priority) - ["critical", "high", "medium", "low"].indexOf(b.priority));
  const breakdown = (latest?.score_breakdown ?? {}) as Record<string, number>;
  // Recommended fixes per page, from the issues that list the page (highest priority first).
  const PRI = ["critical", "high", "medium", "low"];
  const fixesByUrl = new Map<string, { title: string; priority: string }[]>();
  for (const i of [...((issues ?? []) as IssueRow[])].sort((a, b) => PRI.indexOf(a.priority) - PRI.indexOf(b.priority))) {
    for (const u of (i.affected_urls ?? []) as string[]) {
      const arr = fixesByUrl.get(u) ?? [];
      if (!arr.some((x) => x.title === i.title)) arr.push({ title: i.title, priority: i.priority });
      fixesByUrl.set(u, arr);
    }
  }
  const running = history.find((h) => h.status === "running" && startedRecently(h.started_at));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-400">The crawler respects robots.txt and Crawl-delay, fetches one page at a time and stays on {new URL(site.url).hostname}.</p>
        {can.manage && site.verified_at && <RunButton websiteId={site.id} job="seo_audit" label="Run SEO audit" busyLabel="Crawling politely… (up to 4 min)" />}
        {!site.verified_at && <span className="text-sm text-amber-200">Verify ownership on the Overview tab to run audits.</span>}
      </div>
      {running && <p className="text-sm text-cyan">An audit started {fmtDateTime(running.started_at)} is still running.</p>}
      {!latest ? <Empty>No completed audit yet.</Empty> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="SEO health" value={<HealthBadge score={latest.score} />} hint="SmartNexera checklist score, not Google's" />
            <Stat label="Pages crawled" value={latest.pages_crawled} hint={(latest.summary as { stoppedEarly?: boolean })?.stoppedEarly ? "Stopped at the page limit" : "Whole site within limit"} />
            {Object.entries(breakdown).slice(0, 3).map(([k, v]) => <Stat key={k} label={AGENT_LABELS[k as Agent] ?? k} value={`${v}/100`} />)}
          </div>
          <details className="text-xs text-slate-500"><summary className="cursor-pointer">How the score is calculated</summary><p className="mt-1">Each issue type deducts base × (0.5 + 0.5 × share of crawled pages affected); site-wide issues count as 100%. Bases: critical {SCORE_BASE.critical}, high {SCORE_BASE.high}, medium {SCORE_BASE.medium}, low {SCORE_BASE.low}. Score = 100 − total (min 0). Status: 90+ Excellent, 75+ Good, 50+ Needs Improvement, below 50 Critical. It is not Google&apos;s ranking score.</p></details>
          <div className="flex flex-wrap gap-2 text-sm">
            {["all", "technical", "onpage", "content", "performance", "international", "local"].map((a) => (
              <Link key={a} href={`/seo/w/${site.id}/audit?agent=${a}`} className={`rounded-full border px-3 py-1 ${a === agent ? "border-cyan/50 text-cyan" : "border-white/10 text-slate-400"}`}>{a === "all" ? "All" : AGENT_LABELS[a as Agent]} ({(issues ?? []).filter((i) => a === "all" || i.agent === a).length})</Link>
            ))}
          </div>
          <IssueList issues={list} websiteId={site.id} canEdit={can.analyst} back={`/seo/w/${site.id}/audit`} />
          <SectionTitle>Pages (page-by-page)</SectionTitle>
          <Table head={["URL", "Status", "Title", "Meta description", "H1", "Words", "Depth", "Inlinks", "ms", "Recommended fixes", ""]}>
            {(pages ?? []).map((p) => (
              <tr key={p.id}>
                <Td className="max-w-[16rem] break-all text-xs">{p.url}{p.noindex && <span className="ms-1 text-amber-200">noindex</span>}</Td>
                <Td className={p.status_code >= 400 || p.status_code === 0 ? "text-red-300" : ""}>{p.status_code || "ERR"}</Td>
                <Td className="max-w-[14rem] text-xs">{p.title ?? <span className="text-red-300">missing</span>} <span className="text-slate-500">({p.title?.length ?? 0})</span></Td>
                <Td className="max-w-[14rem] text-xs">{p.meta_description ? `${p.meta_description.slice(0, 90)}…` : <span className="text-amber-200">missing</span>}</Td>
                <Td className="max-w-[10rem] text-xs">{p.h1 ?? <span className="text-amber-200">missing</span>}</Td>
                <Td>{fmtNum(p.word_count)}</Td><Td>{p.depth ?? "sitemap"}</Td><Td>{p.inlinks}</Td><Td>{p.response_ms}</Td>
                <Td className="min-w-[12rem] text-xs">{(fixesByUrl.get(p.url) ?? []).length ? (
                  <ul className="space-y-0.5">{fixesByUrl.get(p.url)!.slice(0, 4).map((f) => <li key={f.title}><PriorityBadge p={f.priority} /> {f.title}</li>)}{fixesByUrl.get(p.url)!.length > 4 && <li className="text-slate-500">+{fixesByUrl.get(p.url)!.length - 4} more</li>}</ul>
                ) : <span className="text-emerald-300/80">No issues found</span>}</Td>
                <Td>{can.content && p.status_code === 200 && <RunButton websiteId={site.id} job="page_suggestions" params={{ pageId: String(p.id) }} label="Suggest" busyLabel="…" variant="ghost" />}</Td>
              </tr>
            ))}
          </Table>
          <p className="text-xs text-slate-500">&quot;Suggest&quot; asks the On-Page SEO Specialist for a better title, description and H1; the proposals go to Approvals with before and after values.</p>
        </>
      )}
      <SectionTitle>Audit history</SectionTitle>
      <Table head={["Started", "Trigger", "Status", "Pages", "Score"]}>
        {history.map((h) => <tr key={h.id}><Td>{fmtDateTime(h.started_at)}</Td><Td>{h.trigger}</Td><Td className={h.status === "failed" ? "text-red-300" : ""}>{h.status}{h.error ? `: ${h.error}` : ""}</Td><Td>{h.pages_crawled}</Td><Td>{h.score ?? "—"}</Td></tr>)}
      </Table>
    </div>
  );
}

export async function TechnicalTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const { latest } = await latestAudit(ctx);
  const [{ data: issues }, { data: perf }, { data: gsc }, { data: gscInt }] = await Promise.all([
    latest ? supabase.from("seo_issues").select("*").eq("audit_id", latest.id).in("agent", ["technical", "performance"]).order("priority").limit(200) : Promise.resolve({ data: [] }),
    supabase.from("seo_performance_snapshots").select("*").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(2),
    supabase.from("seo_gsc_snapshots").select("index_status, fetched_at").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_integrations").select("status, property_id").eq("website_id", site.id).eq("provider", "gsc").maybeSingle(),
  ]);
  const indexStatus = ((gsc?.index_status ?? []) as IndexStatus[]);
  const s = (latest?.summary ?? {}) as { architecture?: { depth: Record<string, number>; topLinked: { url: string; inlinks: number }[]; parameterUrls: number }; robots?: { found: boolean; sitemaps: string[]; crawlDelay: number | null }; sitemap?: { found: boolean; files: string[]; urls: number }; httpToHttps?: boolean | null; blockedByRobots?: number; indexablePages?: number };
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="HTTPS" value={site.url.startsWith("https") ? (s.httpToHttps === false ? "No redirect" : "Yes") : "No"} hint="HTTP → HTTPS redirect checked by the crawler" />
        <Stat label="robots.txt" value={latest ? (s.robots?.found ? "Found" : "Missing") : "—"} hint={s.robots?.crawlDelay ? `Crawl-delay ${s.robots.crawlDelay}s` : undefined} />
        <Stat label="XML sitemap" value={latest ? (s.sitemap?.found ? `${s.sitemap.urls} URLs` : "Missing") : "—"} hint={s.sitemap?.files?.[0]} />
        <Stat label="Indexable pages found" value={latest ? fmtNum(s.indexablePages) : "—"} hint="200 + no noindex, among crawled pages" />
        <Stat label="Blocked by robots" value={latest ? fmtNum(s.blockedByRobots) : "—"} />
      </div>
      <SectionTitle action={can.manage && site.verified_at ? <RunButton websiteId={site.id} job="pagespeed" label="Run PageSpeed Insights" busyLabel="Measuring mobile and desktop…" variant="ghost" /> : undefined}>Core Web Vitals and performance</SectionTitle>
      {perf?.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {perf.map((p) => {
            const sc = p.scores as Record<string, number | null>;
            const lab = p.lab_metrics as Record<string, number | null>;
            const field = p.field_metrics as Record<string, { p75: number | null; category: string | null }> | null;
            return (
              <Card key={p.id}>
                <p className="mb-2 font-semibold capitalize">{p.strategy}</p>
                <div className="grid grid-cols-4 gap-2 text-center text-sm">{["performance", "seo", "accessibility", "best-practices"].map((k) => <div key={k}><p className="text-xl font-bold">{sc[k] ?? "—"}</p><p className="text-xs capitalize text-slate-500">{k.replace("-", " ")}</p></div>)}</div>
                <div className="mt-3 text-sm">
                  <p className="text-xs uppercase text-slate-500">Real users (Chrome UX Report, 28 days)</p>
                  {field ? <ul>{(["lcp_ms", "inp_ms", "cls"] as const).map((k) => <li key={k}>{k.replace("_ms", "").toUpperCase()}: {field[k]?.p75 ?? "—"}{k !== "cls" ? " ms" : ""} · <span className="text-slate-400">{cwvRating(k, field[k]?.p75 ?? null) ?? "no data"}</span></li>)}</ul> : <p className="text-slate-400">Not enough real-user data for this URL.</p>}
                  <p className="mt-2 text-xs uppercase text-slate-500">Lab test (Lighthouse)</p>
                  <p>LCP {lab.lcp_ms ?? "—"} ms · CLS {lab.cls ?? "—"} · TBT {lab.tbt_ms ?? "—"} ms · FCP {lab.fcp_ms ?? "—"} ms</p>
                  {(() => {
                    const au = (p.audits ?? {}) as { failed?: Record<string, { id: string; title: string }[]>; opportunities?: { id: string; title: string; savings_ms: number }[] };
                    return (
                      <>
                        {au.opportunities?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-400">Biggest speed opportunities</summary><ul className="mt-1 space-y-0.5 text-xs">{au.opportunities.map((o) => <li key={o.id}>{o.title} <span className="text-slate-500">· save ~{fmtNum(o.savings_ms)} ms</span></li>)}</ul></details> : null}
                        {Object.entries(au.failed ?? {}).filter(([, l]) => l.length).map(([cat, l]) => <details key={cat} className="mt-1"><summary className="cursor-pointer text-xs capitalize text-slate-400">Failed {cat.replace("-", " ")} checks ({l.length})</summary><ul className="mt-1 space-y-0.5 text-xs">{l.map((x) => <li key={x.id}>{x.title}</li>)}</ul></details>)}
                      </>
                    );
                  })()}
                </div>
                <Source>Google PageSpeed Insights API · {fmtDateTime(p.fetched_at)}</Source>
              </Card>
            );
          })}
        </div>
      ) : <Empty>Not measured yet. PageSpeed Insights is a free official Google API (an API key raises the quota).</Empty>}
      <SectionTitle>Google index status</SectionTitle>
      {gscInt?.property_id ? (
        indexStatus.length ? (
          <>
            <Table head={["URL", "Verdict", "Google coverage", "Page fetch", "Last crawl", "Google canonical"]}>
              {indexStatus.map((r) => (
                <tr key={r.url} className="border-t border-white/5">
                  <Td className="max-w-xs truncate">{r.url}</Td>
                  <Td>{r.error ? <span className="text-amber-300">Error</span> : r.verdict === "PASS" ? <span className="text-emerald-300">Indexed</span> : <span className="text-rose-300">{r.verdict ?? "—"}</span>}</Td>
                  <Td>{r.error ?? r.coverage ?? "—"}</Td>
                  <Td>{r.fetch ?? "—"}</Td>
                  <Td>{r.lastCrawl ? fmtDateTime(r.lastCrawl) : "—"}</Td>
                  <Td className="max-w-xs truncate">{r.googleCanonical && r.userCanonical && r.googleCanonical !== r.userCanonical ? <span className="text-amber-300">{r.googleCanonical} (differs from yours)</span> : r.googleCanonical ?? "—"}</Td>
                </tr>
              ))}
            </Table>
            <Source>Google Search Console URL Inspection API · {fmtDateTime(gsc!.fetched_at)} · homepage, sitemap pages without search impressions, then top pages</Source>
          </>
        ) : <Empty>Checked at the next Google sync (daily automation or the Search Console tab).</Empty>
      ) : (
        <NotConnected what="Google Search Console" websiteId={site.id} canManage={can.manage}>Index status comes only from Google. The crawler&apos;s own indexability checks are listed below.</NotConnected>
      )}
      <SectionTitle>Site architecture (latest audit)</SectionTitle>
      {s.architecture ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <p className="mb-2 font-semibold">Pages by clicks from the homepage</p>
            <ul className="space-y-1 text-sm">
              {["0", "1", "2", "3", "4+", "sitemap only"].filter((k) => s.architecture!.depth[k]).map((k) => (
                <li key={k} className="flex justify-between"><span className="text-slate-400">{k === "sitemap only" ? "Only in sitemap (not linked)" : k === "0" ? "Homepage" : `${k} click${k === "1" ? "" : "s"}`}</span><span>{fmtNum(s.architecture!.depth[k])}</span></li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Important pages should be within 3 clicks. Parameter URLs crawled: {fmtNum(s.architecture.parameterUrls)}.</p>
          </Card>
          <Card>
            <p className="mb-2 font-semibold">Most internally linked pages</p>
            <ul className="space-y-1 text-sm">
              {s.architecture.topLinked.map((t) => <li key={t.url} className="flex justify-between gap-3"><span className="truncate text-slate-400">{t.url}</span><span>{fmtNum(t.inlinks)}</span></li>)}
            </ul>
            <p className="mt-2 text-xs text-slate-500">These pages receive the most internal authority. Check they are the pages you most want to rank.</p>
          </Card>
        </div>
      ) : <Empty>Run an audit to map the site architecture.</Empty>}
      <BingSection ctx={ctx} />
      <CrawlImportSection ctx={ctx} />
      <SectionTitle>Technical issues (latest audit)</SectionTitle>
      <IssueList issues={(issues ?? []) as IssueRow[]} websiteId={site.id} canEdit={can.analyst} back={`/seo/w/${site.id}/technical`} />
    </div>
  );
}
