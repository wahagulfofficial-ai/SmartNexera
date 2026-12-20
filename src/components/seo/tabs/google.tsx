import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime, fmtNum, fmtPct } from "@/lib/seo/context";
import type { GscRow } from "@/lib/seo/google";
import { RunButton } from "../run-button";
import { NotConnected, SectionTitle, Source, Stat, Table, Td } from "../ui";

function weekCompare(values: number[]) {
  if (values.length < 14) return null;
  const last = values.slice(-7).reduce((a, b) => a + b, 0);
  const prev = values.slice(-14, -7).reduce((a, b) => a + b, 0);
  return { last, prev, change: prev ? (last - prev) / prev : null };
}

function Change({ c }: { c: ReturnType<typeof weekCompare> }) {
  if (!c) return <span className="text-slate-500">needs 14 days of data</span>;
  return <span>{fmtNum(c.last)} vs {fmtNum(c.prev)} {c.change !== null && <span className={c.change >= 0 ? "text-emerald-300" : "text-red-300"}>({c.change >= 0 ? "+" : ""}{(c.change * 100).toFixed(0)}%)</span>}</span>;
}

function RowsTable({ rows, label, limit = 25 }: { rows: GscRow[]; label: string; limit?: number }) {
  return (
    <Table head={[label, "Clicks", "Impressions", "CTR", "Avg. position"]}>
      {rows.slice(0, limit).map((r) => <tr key={r.keys.join("|")}><Td className="max-w-md break-all">{r.keys[0]}</Td><Td>{fmtNum(r.clicks)}</Td><Td>{fmtNum(r.impressions)}</Td><Td>{fmtPct(r.ctr)}</Td><Td>{r.position.toFixed(1)}</Td></tr>)}
    </Table>
  );
}

export async function SearchConsoleTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: snap }, { data: int }] = await Promise.all([
    supabase.from("seo_gsc_snapshots").select("*").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_integrations").select("status, property_label, last_sync_at, last_error").eq("website_id", site.id).eq("provider", "gsc").maybeSingle(),
  ]);
  const sync = can.manage && int?.status === "connected" ? <RunButton websiteId={site.id} job="google_sync" label="Refresh Google data" busyLabel="Fetching from Google…" variant="ghost" /> : undefined;
  if (!snap) return <div className="space-y-3"><NotConnected what="Google Search Console" websiteId={site.id} canManage={can.manage}>{int?.status === "connected" ? "Connected: refresh to load the first 28 days of data." : int?.status === "needs_property" ? "Google is connected; choose the Search Console property in Settings." : "Connect Google in Settings to load clicks, impressions, CTR, positions, queries, pages, countries and devices from the official API."}</NotConnected>{sync}</div>;
  const t = snap.totals as { clicks: number; impressions: number; ctr: number | null; position: number | null };
  const daily = (snap.by_date as GscRow[]).sort((a, b) => a.keys[0].localeCompare(b.keys[0]));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-400">Property: {int?.property_label ?? "—"} · last sync {fmtDateTime(int?.last_sync_at)}{int?.last_error && <span className="text-red-300"> · last error: {int.last_error}</span>}</p>{sync}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Clicks" value={fmtNum(t.clicks)} hint={<>Last 7 vs previous 7 days: <Change c={weekCompare(daily.map((d) => d.clicks))} /></>} />
        <Stat label="Impressions" value={fmtNum(t.impressions)} hint={<Change c={weekCompare(daily.map((d) => d.impressions))} />} />
        <Stat label="Average CTR" value={fmtPct(t.ctr)} />
        <Stat label="Average position" value={fmtNum(t.position, 1)} />
      </div>
      <SectionTitle>Top queries</SectionTitle><RowsTable rows={snap.by_query as GscRow[]} label="Query" />
      <SectionTitle>Top pages</SectionTitle><RowsTable rows={snap.by_page as GscRow[]} label="Page" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div><SectionTitle>Countries</SectionTitle><RowsTable rows={snap.by_country as GscRow[]} label="Country" limit={15} /></div>
        <div><SectionTitle>Devices</SectionTitle><RowsTable rows={snap.by_device as GscRow[]} label="Device" /></div>
        <div><SectionTitle>Search appearance</SectionTitle>{(snap.by_appearance as GscRow[]).length ? <RowsTable rows={snap.by_appearance as GscRow[]} label="Appearance" /> : <p className="text-sm text-slate-500">No rich result appearances reported.</p>}</div>
      </div>
      <Source>Google Search Console API, final data {snap.start_date} to {snap.end_date}, fetched {fmtDateTime(snap.fetched_at)}. Index coverage details are only available per URL (URL Inspection) and in the Search Console interface.</Source>
    </div>
  );
}

export async function AnalyticsTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: snap }, { data: int }] = await Promise.all([
    supabase.from("seo_ga_snapshots").select("*").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_integrations").select("status, property_label, last_sync_at, last_error").eq("website_id", site.id).eq("provider", "ga4").maybeSingle(),
  ]);
  const sync = can.manage && int?.status === "connected" ? <RunButton websiteId={site.id} job="google_sync" label="Refresh Google data" busyLabel="Fetching from Google…" variant="ghost" /> : undefined;
  if (!snap) return <div className="space-y-3"><NotConnected what="Google Analytics 4" websiteId={site.id} canManage={can.manage}>{int?.status === "needs_property" ? "Google is connected; choose the GA4 property in Settings." : "Connect Google in Settings to load organic sessions, users, engagement, landing pages, conversions and revenue from the GA4 Data API."}</NotConnected>{sync}</div>;
  const t = snap.totals as Record<string, number>;
  const daily = (snap.by_date as Record<string, number | string>[]).map((d) => Number(d.sessions ?? 0));
  const rows = (list: Record<string, string | number>[], dim: string) => list.slice(0, 30).map((r) => (
    <tr key={String(r[dim])}><Td className="max-w-md break-all">{String(r[dim]) || "(not set)"}</Td><Td>{fmtNum(Number(r.sessions))}</Td><Td>{fmtNum(Number(r.totalUsers))}</Td><Td>{fmtPct(Number(r.engagementRate))}</Td><Td>{fmtNum(Number(r.keyEvents))}</Td><Td>{fmtNum(Number(r.totalRevenue), 2)}</Td></tr>
  ));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-400">Property: {int?.property_label ?? "—"} · last sync {fmtDateTime(int?.last_sync_at)}</p>{sync}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Organic sessions" value={fmtNum(t.sessions)} hint={<>7 vs 7 days: <Change c={weekCompare(daily)} /></>} />
        <Stat label="Users" value={fmtNum(t.totalUsers)} />
        <Stat label="Engagement rate" value={fmtPct(t.engagementRate)} />
        <Stat label="Key events (conversions)" value={fmtNum(t.keyEvents)} hint="Only if key events are configured in GA4" />
        <Stat label="Revenue" value={fmtNum(t.totalRevenue, 2)} hint="Only with e-commerce tracking" />
      </div>
      <SectionTitle>Organic landing pages</SectionTitle>
      <Table head={["Landing page", "Sessions", "Users", "Engagement", "Key events", "Revenue"]}>{rows(snap.by_landing_page as Record<string, string | number>[], "landingPage")}</Table>
      <SectionTitle>All traffic sources (channels)</SectionTitle>
      <Table head={["Channel", "Sessions", "Users", "Engagement", "Key events", "Revenue"]}>{rows(snap.by_channel as Record<string, string | number>[], "sessionDefaultChannelGroup")}</Table>
      <Source>Google Analytics Data API (GA4), {snap.start_date} to {snap.end_date}, fetched {fmtDateTime(snap.fetched_at)}. Organic = default channel group &quot;Organic Search&quot;.</Source>
    </div>
  );
}
