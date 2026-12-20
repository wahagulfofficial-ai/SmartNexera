import Link from "next/link";
import type { Metadata } from "next";
import { requireOrg, fmtNum, fmtPct, fmtDateTime } from "@/lib/seo/context";
import { Card, Flash, HealthBadge, PageHeader, Stat, Table, Td, Empty } from "@/components/seo/ui";

export const metadata: Metadata = { title: "Overview" };

type Totals = { clicks?: number; impressions?: number; ctr?: number | null; position?: number | null };

export default async function SeoOverview({ searchParams }: PageProps<"/seo">) {
  const sp = await searchParams;
  const { supabase, org, sites } = await requireOrg();
  const ids = sites.map((s) => s.id);
  const [audits, gsc, ga, alerts, approvals, avail] = ids.length
    ? await Promise.all([
        supabase.from("seo_audits").select("website_id, score, summary, pages_crawled, finished_at").in("website_id", ids).eq("status", "completed").order("started_at", { ascending: false }).limit(500),
        supabase.from("seo_gsc_snapshots").select("website_id, totals, end_date").in("website_id", ids).order("fetched_at", { ascending: false }).limit(500),
        supabase.from("seo_ga_snapshots").select("website_id, totals").in("website_id", ids).order("fetched_at", { ascending: false }).limit(500),
        supabase.from("seo_security_alerts").select("website_id, severity").in("website_id", ids).eq("status", "open").limit(5000),
        supabase.from("seo_approvals").select("website_id").in("website_id", ids).eq("status", "pending").limit(5000),
        supabase.from("seo_automation_runs").select("website_id, status, detail, started_at").in("website_id", ids).eq("task", "availability").order("started_at", { ascending: false }).limit(500),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const first = <T extends { website_id: string }>(rows: T[] | null) => {
    const m = new Map<string, T>();
    for (const r of rows ?? []) if (!m.has(r.website_id)) m.set(r.website_id, r);
    return m;
  };
  const lastAudit = first(audits.data as { website_id: string; score: number; summary: { counts?: Record<string, number>; indexablePages?: number }; pages_crawled: number; finished_at: string }[]);
  const lastGsc = first(gsc.data as { website_id: string; totals: Totals; end_date: string }[]);
  const lastGa = first(ga.data as { website_id: string; totals: Record<string, number> }[]);
  const lastAvail = first(avail.data as { website_id: string; status: string; detail: string; started_at: string }[]);
  const countBy = (rows: { website_id: string }[] | null) => (rows ?? []).reduce<Record<string, number>>((m, r) => ((m[r.website_id] = (m[r.website_id] ?? 0) + 1), m), {});
  const alertCount = countBy(alerts.data as { website_id: string }[]);
  const critCount = countBy((alerts.data as { website_id: string; severity: string }[] | null)?.filter((a) => a.severity === "critical") ?? []);
  const pendingCount = countBy(approvals.data as { website_id: string }[]);

  const scores = [...lastAudit.values()].map((a) => a.score);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const g = [...lastGsc.values()].map((x) => x.totals);
  const clicks = g.reduce((n, t) => n + (t.clicks ?? 0), 0);
  const impressions = g.reduce((n, t) => n + (t.impressions ?? 0), 0);
  const posW = g.reduce((n, t) => n + (t.position ?? 0) * (t.impressions ?? 0), 0);
  const organic = [...lastGa.values()].reduce((n, x) => n + Number(x.totals.sessions ?? 0), 0);
  const issues = [...lastAudit.values()].reduce((n, a) => n + (a.summary?.counts ? Object.values(a.summary.counts).reduce((x, y) => x + y, 0) : 0), 0);
  const indexed = [...lastAudit.values()].reduce((n, a) => n + (a.summary?.indexablePages ?? 0), 0);
  const attention = sites.filter((s) => !s.verified_at || (lastAudit.get(s.id)?.score ?? 100) < 75 || critCount[s.id] || lastAvail.get(s.id)?.status === "warning").length;
  const online = sites.filter((s) => lastAvail.get(s.id) && lastAvail.get(s.id)!.status === "ok").length;

  return (
    <>
      <PageHeader title="All websites" action={(org.role === "owner" || org.role === "seo_manager") && <Link href="/seo/websites/new" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">+ Add website</Link>} />
      <Flash searchParams={sp} />
      {org.role === "client" && <p className="mb-4 rounded-lg border border-cyan/20 bg-cyan/5 px-4 py-3 text-sm text-cyan">You have read-only client access. Open a website and its Reports tab to see reports shared with you.</p>}
      {!sites.length ? (
        <Card>
          <h2 className="text-lg font-semibold">Add your first website</h2>
          <p className="mt-1 text-sm text-slate-400">Register a website, verify ownership, connect Google Search Console and Analytics, run the first SEO and security audits and get a personalized 90-day strategy.</p>
          <Link href="/seo/websites/new" className="mt-4 inline-block rounded-lg bg-brand px-4 py-2 text-sm font-semibold">Add website</Link>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Stat label="Connected websites" value={sites.length} hint={`${sites.filter((s) => s.verified_at).length} verified`} />
            <Stat label="Online / need attention" value={`${online} / ${attention}`} hint="Online = last daily check OK" />
            <Stat label="Avg. SEO health" value={avgScore ?? "—"} hint={`${scores.length} audited · SmartNexera score, not Google's`} />
            <Stat label="Organic sessions (28d)" value={lastGa.size ? fmtNum(organic) : "N/C"} hint={`GA4 on ${lastGa.size} of ${sites.length}`} />
            <Stat label="Clicks / impressions" value={lastGsc.size ? `${fmtNum(clicks)} / ${fmtNum(impressions)}` : "N/C"} hint={`Search Console on ${lastGsc.size} of ${sites.length}`} />
            <Stat label="Average CTR" value={impressions ? fmtPct(clicks / impressions) : "—"} />
            <Stat label="Avg. position" value={impressions ? fmtNum(posW / impressions, 1) : "—"} hint="Impression-weighted" />
            <Stat label="Indexable pages found" value={scores.length ? fmtNum(indexed) : "—"} hint="From crawls; Google's index count needs Search Console UI" />
            <Stat label="Technical issue types" value={fmtNum(issues)} />
            <Stat label="Security alerts / approvals" value={`${Object.values(alertCount).reduce((a, b) => a + b, 0)} / ${Object.values(pendingCount).reduce((a, b) => a + b, 0)}`} hint="Open alerts / pending approvals" />
          </div>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Compare websites</h2>
          <Table head={["Website", "SEO health", "Clicks (28d)", "Impr.", "CTR", "Avg. pos.", "Organic sessions", "Security", "Pending", "Status"]}>
            {sites.map((s) => {
              const a = lastAudit.get(s.id);
              const t = lastGsc.get(s.id)?.totals;
              const av = lastAvail.get(s.id);
              return (
                <tr key={s.id} className="hover:bg-white/[0.02]">
                  <Td><Link href={`/seo/w/${s.id}/overview`} className="font-semibold hover:text-cyan">{s.name}</Link><div className="text-xs text-slate-500">{s.url}</div></Td>
                  <Td><HealthBadge score={a?.score} /></Td>
                  <Td>{t ? fmtNum(t.clicks) : <span className="text-xs text-slate-500">N/C</span>}</Td>
                  <Td>{t ? fmtNum(t.impressions) : "—"}</Td>
                  <Td>{t ? fmtPct(t.ctr) : "—"}</Td>
                  <Td>{t ? fmtNum(t.position, 1) : "—"}</Td>
                  <Td>{lastGa.get(s.id) ? fmtNum(Number(lastGa.get(s.id)!.totals.sessions ?? 0)) : <span className="text-xs text-slate-500">N/C</span>}</Td>
                  <Td>{alertCount[s.id] ? <span className={critCount[s.id] ? "text-red-300" : "text-amber-200"}>{alertCount[s.id]} open{critCount[s.id] ? ` (${critCount[s.id]} critical)` : ""}</span> : "—"}</Td>
                  <Td>{pendingCount[s.id] ?? 0}</Td>
                  <Td className="text-xs">{!s.verified_at ? <span className="text-amber-200">Verify ownership</span> : av ? <span title={fmtDateTime(av.started_at)} className={av.status === "ok" ? "text-emerald-300" : "text-red-300"}>{av.detail}</span> : <span className="text-slate-500">No daily check yet</span>}</Td>
                </tr>
              );
            })}
          </Table>
          <p className="mt-2 text-xs text-slate-500">N/C = not connected. Nothing on this page is estimated: values come from each website&apos;s own audits and connected Google properties.</p>
        </>
      )}
      {!sites.length && <Empty>Websites are kept separate: each has its own settings, keywords, Google connections, reports and history.</Empty>}
    </>
  );
}
