import Link from "next/link";
import type { Metadata } from "next";
import { requireOrg, fmtNum, fmtPct, fmtDateTime } from "@/lib/seo/context";
import { Card, Flash, HealthBadge, PageHeader, PriorityBadge, Stat, Table, Td, Empty } from "@/components/seo/ui";
import { ScoreRules } from "@/components/seo/score-rules";
import { attentionReasons, googleIndexed, priorityCounts } from "@/lib/seo/dashboard";

export const metadata: Metadata = { title: "Overview" };

type Totals = { clicks?: number; impressions?: number; ctr?: number | null; position?: number | null };

export default async function SeoOverview({ searchParams }: PageProps<"/seo">) {
  const sp = await searchParams;
  const { supabase, org, sites } = await requireOrg();
  const ids = sites.map((s) => s.id);
  const [audits, gsc, ga, alerts, approvals, avail, ints] = ids.length
    ? await Promise.all([
        supabase.from("seo_audits").select("id, website_id, score, summary, pages_crawled, finished_at").in("website_id", ids).eq("status", "completed").order("started_at", { ascending: false }).limit(500),
        supabase.from("seo_gsc_snapshots").select("website_id, totals, end_date, sitemaps").in("website_id", ids).order("fetched_at", { ascending: false }).limit(500),
        supabase.from("seo_ga_snapshots").select("website_id, totals").in("website_id", ids).order("fetched_at", { ascending: false }).limit(500),
        supabase.from("seo_security_alerts").select("website_id, severity").in("website_id", ids).eq("status", "open").limit(5000),
        supabase.from("seo_approvals").select("website_id").in("website_id", ids).eq("status", "pending").limit(5000),
        supabase.from("seo_automation_runs").select("website_id, status, detail, started_at").in("website_id", ids).eq("task", "availability").order("started_at", { ascending: false }).limit(500),
        supabase.from("seo_integrations").select("website_id, provider, status").in("website_id", ids).in("provider", ["gsc", "ga4", "gbp"]),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const first = <T extends { website_id: string }>(rows: T[] | null) => {
    const m = new Map<string, T>();
    for (const r of rows ?? []) if (!m.has(r.website_id)) m.set(r.website_id, r);
    return m;
  };
  const lastAudit = first(audits.data as { id: string; website_id: string; score: number; summary: { counts?: Record<string, number>; indexablePages?: number }; pages_crawled: number; finished_at: string }[]);
  const lastGsc = first(gsc.data as { website_id: string; totals: Totals; end_date: string; sitemaps: { indexed: number | null }[] | null }[]);
  const lastGa = first(ga.data as { website_id: string; totals: Record<string, number> }[]);
  const lastAvail = first(avail.data as { website_id: string; status: string; detail: string; started_at: string }[]);
  const countBy = (rows: { website_id: string }[] | null) => (rows ?? []).reduce<Record<string, number>>((m, r) => ((m[r.website_id] = (m[r.website_id] ?? 0) + 1), m), {});
  const alertCount = countBy(alerts.data as { website_id: string }[]);
  const critCount = countBy((alerts.data as { website_id: string; severity: string }[] | null)?.filter((a) => a.severity === "critical") ?? []);
  const pendingCount = countBy(approvals.data as { website_id: string }[]);
  const highCount = countBy((alerts.data as { website_id: string; severity: string }[] | null)?.filter((a) => a.severity === "high") ?? []);
  const googleError = new Set(((ints.data ?? []) as { website_id: string; status: string }[]).filter((i) => i.status === "error").map((i) => i.website_id));

  // Technical SEO issues = open technical + performance issue types from each website's latest audit.
  const auditIds = [...lastAudit.values()].map((a) => a.id);
  const { data: techRows } = auditIds.length
    ? await supabase.from("seo_issues").select("audit_id, website_id, priority, affected_count").in("audit_id", auditIds).in("agent", ["technical", "performance"]).eq("status", "open").limit(10000)
    : { data: [] };
  const tech = (techRows ?? []) as { website_id: string; priority: string; affected_count: number }[];
  const techPriority = priorityCounts(tech);
  const techUrls = tech.reduce((n, r) => n + (r.affected_count ?? 0), 0);
  const { data: critRows } = auditIds.length
    ? await supabase.from("seo_issues").select("website_id").in("audit_id", auditIds).eq("priority", "critical").eq("status", "open").limit(10000)
    : { data: [] };
  const critIssues = countBy(critRows as { website_id: string }[]);

  const scores = [...lastAudit.values()].map((a) => a.score);
  const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const g = [...lastGsc.values()].map((x) => x.totals);
  const clicks = g.reduce((n, t) => n + (t.clicks ?? 0), 0);
  const impressions = g.reduce((n, t) => n + (t.impressions ?? 0), 0);
  const posW = g.reduce((n, t) => n + (t.position ?? 0) * (t.impressions ?? 0), 0);
  const organic = [...lastGa.values()].reduce((n, x) => n + Number(x.totals.sessions ?? 0), 0);
  // Indexed pages: Google's own count (Search Console sitemaps report) where connected; crawl-indexable pages otherwise, labelled.
  let indexedGoogle = 0, indexedGoogleSites = 0, indexedCrawl = 0, indexedCrawlSites = 0;
  for (const s of sites) {
    const gi = googleIndexed(lastGsc.get(s.id)?.sitemaps);
    if (gi !== null) { indexedGoogle += gi; indexedGoogleSites++; }
    else if (lastAudit.get(s.id)) { indexedCrawl += lastAudit.get(s.id)!.summary?.indexablePages ?? 0; indexedCrawlSites++; }
  }
  const reasons = new Map(sites.map((s) => {
    const av = lastAvail.get(s.id);
    return [s.id, attentionReasons({
      verified: Boolean(s.verified_at), score: lastAudit.get(s.id)?.score ?? null,
      criticalAlerts: critCount[s.id] ?? 0, highAlerts: highCount[s.id] ?? 0,
      availability: (av?.status as "ok" | "warning" | "failed" | "skipped" | undefined) ?? null, availabilityDetail: av?.detail,
      criticalIssues: critIssues[s.id] ?? 0, googleError: googleError.has(s.id),
    })] as const;
  }));
  const attentionSites = sites.filter((s) => reasons.get(s.id)!.length);
  const online = sites.filter((s) => lastAvail.get(s.id) && lastAvail.get(s.id)!.status === "ok").length;
  const checked = sites.filter((s) => lastAvail.get(s.id)).length;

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
            <Stat label="Websites online" value={checked ? `${online} / ${checked}` : "—"} hint="Last daily availability check OK" />
            <Stat label="Require attention" value={attentionSites.length} hint="See the list below" />
            <Stat label="Avg. SEO health" value={avgScore ?? "—"} hint={`${scores.length} audited · SmartNexera score, not Google's`} />
            <Stat label="Organic sessions (28d)" value={lastGa.size ? fmtNum(organic) : "N/C"} hint={`GA4 on ${lastGa.size} of ${sites.length}`} />
            <Stat label="Clicks / impressions" value={lastGsc.size ? `${fmtNum(clicks)} / ${fmtNum(impressions)}` : "N/C"} hint={`Search Console on ${lastGsc.size} of ${sites.length}`} />
            <Stat label="Average CTR" value={impressions ? fmtPct(clicks / impressions) : "—"} />
            <Stat label="Avg. position" value={impressions ? fmtNum(posW / impressions, 1) : "—"} hint="Impression-weighted" />
            <Stat label="Indexed pages" value={indexedGoogleSites || indexedCrawlSites ? fmtNum(indexedGoogle + indexedCrawl) : "—"} hint={[indexedGoogleSites && `Google-reported (sitemaps) on ${indexedGoogleSites}`, indexedCrawlSites && `crawl-indexable on ${indexedCrawlSites}`].filter(Boolean).join(" · ") || "Run an audit or connect Search Console"} />
            <Stat label="Technical SEO issues" value={auditIds.length ? fmtNum(tech.length) : "—"} hint={auditIds.length ? `${techPriority.critical} critical · ${techPriority.high} high · ${fmtNum(techUrls)} affected URLs` : "No audits yet"} />
            <Stat label="Security alerts" value={fmtNum(Object.values(alertCount).reduce((a, b) => a + b, 0))} hint={`${Object.values(critCount).reduce((a, b) => a + b, 0)} critical open`} />
            <Stat label="Pending approvals" value={<Link href="/seo/approvals" className="hover:text-cyan">{fmtNum(Object.values(pendingCount).reduce((a, b) => a + b, 0))}</Link>} />
          </div>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Websites requiring attention</h2>
          {attentionSites.length ? (
            <ul className="space-y-2">{attentionSites.map((s) => {
              const r = reasons.get(s.id)!;
              const level = critCount[s.id] || critIssues[s.id] || lastAvail.get(s.id)?.status === "failed" ? "critical" : r.some((x) => x.startsWith("SEO health") || x.includes("high security")) ? "high" : "medium";
              return <li key={s.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm"><div className="flex items-center gap-2"><PriorityBadge p={level} /><Link href={`/seo/w/${s.id}/overview`} className="font-semibold hover:text-cyan">{s.name}</Link></div><ul className="mt-1 list-disc ps-5 text-slate-400">{r.map((x) => <li key={x}>{x}</li>)}</ul></li>;
            })}</ul>
          ) : <Empty>No website needs attention right now.</Empty>}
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
          <div className="mt-4"><ScoreRules /></div>
        </>
      )}
      {!sites.length && <Empty>Websites are kept separate: each has its own settings, keywords, Google connections, reports and history.</Empty>}
    </>
  );
}
