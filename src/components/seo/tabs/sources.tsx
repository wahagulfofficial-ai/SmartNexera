import Link from "next/link";
import type { SiteContext } from "@/lib/seo/context";
import { fmtDateTime, fmtNum } from "@/lib/seo/context";
import { GBP_METRICS, type CrawlImportIssue, type DomainMetrics } from "@/lib/seo/providers";
import { importScreamingFrog } from "@/app/seo/actions";
import { Card, Empty, PriorityBadge, SectionTitle, Source, Stat, Table, Td } from "../ui";

/** Data from optional sources (Business Profile, Bing, Ahrefs/SEMrush/Moz, Screaming Frog), shown where it belongs. */

const latest = (ctx: SiteContext, provider: string, kind: string) =>
  ctx.supabase.from("seo_provider_snapshots").select("target, data, fetched_at").eq("website_id", ctx.site.id).eq("provider", provider).eq("kind", kind).order("fetched_at", { ascending: false }).limit(1).maybeSingle();

const sev: Record<CrawlImportIssue["severity"], string> = { critical: "critical", high: "high", medium: "medium", low: "low" };

export async function CrawlImportSection({ ctx }: { ctx: SiteContext }) {
  const { site, can } = ctx;
  const { data: snap } = await latest(ctx, "screaming_frog", "crawl_import");
  const d = snap?.data as { summary: { urls: number; html: number; ok: number; indexable: number; avg_words: number }; issues: CrawlImportIssue[] } | undefined;
  return (
    <>
      <SectionTitle>Screaming Frog crawl import</SectionTitle>
      {can.analyst && (
        <Card>
          <form action={importScreamingFrog} className="flex flex-wrap items-end gap-3 text-sm">
            <input type="hidden" name="website" value={site.id} />
            <label className="flex flex-col gap-1"><span className="text-slate-400">Internal &gt; All export (CSV, up to 15 MB)</span><input type="file" name="file" accept=".csv,text/csv" required className="text-xs" /></label>
            <button className="rounded-lg border border-white/15 px-4 py-2">Import crawl</button>
          </form>
          <p className="mt-2 text-xs text-slate-500">Use this when the site is large or blocks cloud crawlers: crawl it with Screaming Frog SEO Spider on your computer, then export Internal &gt; All. The file is analyzed on the server and only the summary and issues are kept.</p>
        </Card>
      )}
      {d ? (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="URLs" value={fmtNum(d.summary.urls)} /><Stat label="HTML pages" value={fmtNum(d.summary.html)} /><Stat label="HTML 200" value={fmtNum(d.summary.ok)} /><Stat label="Indexable" value={fmtNum(d.summary.indexable)} /><Stat label="Avg. words" value={fmtNum(d.summary.avg_words)} />
          </div>
          {d.issues.length ? (
            <div className="space-y-2">
              {d.issues.map((i) => (
                <details key={i.code} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2"><PriorityBadge p={sev[i.severity]} /> <span className="font-medium">{i.title}</span> <span className="text-xs text-slate-400">{fmtNum(i.count)} URL(s)</span></summary>
                  <ul className="mt-2 space-y-0.5 text-xs text-slate-400">{i.examples.map((u) => <li key={u} className="truncate">{u}</li>)}</ul>
                </details>
              ))}
            </div>
          ) : <Empty>No issues found in the imported crawl.</Empty>}
          <Source>Screaming Frog SEO Spider export &quot;{snap!.target}&quot; · imported {fmtDateTime(snap!.fetched_at)}</Source>
        </>
      ) : <Empty>No crawl imported yet.</Empty>}
    </>
  );
}

export async function BingSection({ ctx }: { ctx: SiteContext }) {
  const [{ data: snap }, { data: int }] = await Promise.all([latest(ctx, "bing", "webmaster"), ctx.supabase.from("seo_integrations").select("status").eq("website_id", ctx.site.id).eq("provider", "bing").maybeSingle()]);
  const d = snap?.data as { traffic: { totals: { clicks: number; impressions: number }; days: { date: string }[] }; queries: { query: string; clicks: number; impressions: number }[]; crawl: { latest: Record<string, number | string | null>; period: Record<string, number | string | null> } | null } | undefined;
  return (
    <>
      <SectionTitle>Bing Webmaster Tools</SectionTitle>
      {!d ? (
        <Empty>{int?.status === "connected" ? "Waiting for the first refresh." : <>NOT CONNECTED. Add a free Bing Webmaster API key in <Link href={`/seo/w/${ctx.site.id}/settings#integrations`} className="text-cyan">Settings &gt; Integrations</Link> to see Bing clicks, queries and crawl stats.</>}</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Bing clicks" value={fmtNum(d.traffic.totals.clicks)} hint={d.traffic.days.length ? `${d.traffic.days[0].date} → ${d.traffic.days[d.traffic.days.length - 1].date}` : undefined} />
            <Stat label="Bing impressions" value={fmtNum(d.traffic.totals.impressions)} />
            <Stat label="Pages in Bing index" value={d.crawl ? fmtNum(d.crawl.latest.in_index as number) : "—"} hint={d.crawl ? `as of ${d.crawl.latest.date}` : "no crawl stats"} />
            <Stat label="Crawl errors (period)" value={d.crawl ? fmtNum(d.crawl.period.errors as number) : "—"} hint={d.crawl ? `4xx ${fmtNum(d.crawl.period.code_4xx as number)} · 5xx ${fmtNum(d.crawl.period.code_5xx as number)}` : undefined} />
          </div>
          {d.queries.length > 0 && <Table head={["Bing query", "Clicks", "Impressions"]}>{d.queries.slice(0, 15).map((q) => <tr key={q.query}><Td>{q.query}</Td><Td>{fmtNum(q.clicks)}</Td><Td>{fmtNum(q.impressions)}</Td></tr>)}</Table>}
          <Source>Bing Webmaster Tools API · {fmtDateTime(snap!.fetched_at)}</Source>
        </>
      )}
    </>
  );
}

export async function BusinessProfileSection({ ctx }: { ctx: SiteContext }) {
  const { data: snap } = await latest(ctx, "gbp", "business_profile");
  const d = snap?.data as { start_date: string; end_date: string; totals: Record<string, number | null>; reviews: { average: number | null; total: number | null; unanswered: number; recent: { stars: number | null; comment: string; created: string | null; replied: boolean }[] } | { error: string } } | undefined;
  if (!d) return null;
  const views = ["BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_MAPS"].reduce<number | null>((n, k) => (d.totals[k] === null ? n : (n ?? 0) + (d.totals[k] as number)), null);
  const rv = "error" in d.reviews ? null : d.reviews;
  return (
    <Card>
      <p className="mb-3 font-semibold">Business Profile performance ({d.start_date} → {d.end_date})</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Profile views (Search + Maps)" value={views === null ? "—" : fmtNum(views)} />
        <Stat label="Website clicks" value={d.totals.WEBSITE_CLICKS === null ? "—" : fmtNum(d.totals.WEBSITE_CLICKS)} />
        <Stat label="Calls" value={d.totals.CALL_CLICKS === null ? "—" : fmtNum(d.totals.CALL_CLICKS)} />
        <Stat label="Direction requests" value={d.totals.BUSINESS_DIRECTION_REQUESTS === null ? "—" : fmtNum(d.totals.BUSINESS_DIRECTION_REQUESTS)} />
      </div>
      <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs text-slate-400">All metrics</summary><ul className="mt-1 text-xs">{GBP_METRICS.map(([k, l]) => <li key={k}>{l}: {d.totals[k] === null ? "not reported" : fmtNum(d.totals[k])}</li>)}</ul></details>
      {rv ? (
        <div className="mt-3 text-sm">
          <p>Rating {rv.average ?? "—"} from {fmtNum(rv.total)} reviews · <span className={rv.unanswered ? "text-amber-200" : "text-emerald-300"}>{rv.unanswered} recent without a reply</span></p>
          <ul className="mt-2 space-y-1 text-xs text-slate-400">{rv.recent.slice(0, 5).map((r, i) => <li key={i}>{"★".repeat(r.stars ?? 0)} {r.comment || "(no text)"} {r.replied ? "" : <span className="text-amber-200">· needs a reply</span>}</li>)}</ul>
        </div>
      ) : <p className="mt-3 text-xs text-amber-200">Reviews could not be loaded: {"error" in d.reviews ? d.reviews.error : ""}</p>}
      <Source>Google Business Profile Performance API and reviews API · {fmtDateTime(snap!.fetched_at)}</Source>
    </Card>
  );
}


export async function ProviderMetricsSection({ ctx }: { ctx: SiteContext }) {
  const { data: rows } = await ctx.supabase.from("seo_provider_snapshots").select("provider, target, data, fetched_at").eq("website_id", ctx.site.id).eq("kind", "domain_metrics").order("fetched_at", { ascending: false }).limit(60);
  if (!rows?.length) return null;
  const seen = new Set<string>();
  const latestRows = rows.filter((r) => { const k = `${r.provider}|${r.target}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <>
      <SectionTitle>Provider metrics (third-party estimates)</SectionTitle>
      <Table head={["Domain", "Source", "Authority", "Referring domains", "Backlinks", "Organic keywords", "Organic traffic", "Fetched"]}>
        {latestRows.map((r) => {
          const m = r.data as DomainMetrics;
          return <tr key={`${r.provider}${r.target}`}><Td className="font-medium">{r.target}</Td><Td className="text-xs">{m.source}</Td><Td>{m.authority ?? "—"} <span className="text-xs text-slate-500">{m.authority_label}</span></Td><Td>{fmtNum(m.referring_domains)}</Td><Td>{fmtNum(m.backlinks)}</Td><Td>{fmtNum(m.organic_keywords)}</Td><Td>{fmtNum(m.organic_traffic)}</Td><Td className="text-xs">{fmtDateTime(r.fetched_at)}</Td></tr>;
        })}
      </Table>
      <Source>Estimates from each provider&apos;s own index and models, refreshed weekly by the automation. Different providers give different numbers; compare like with like.</Source>
    </>
  );
}
