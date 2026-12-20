import Link from "next/link";
import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime, fmtNum, fmtPct } from "@/lib/seo/context";
import type { Strategy } from "@/lib/seo/ai";
import { approveMonitoring, verifyOwnership } from "@/app/seo/actions";
import { onboardingComplete, onboardingSteps } from "@/lib/seo/onboarding";
import { roadmapLabel } from "@/lib/seo/roadmap";
import { RunButton } from "../run-button";
import { ScoreRules } from "../score-rules";
import { Card, HealthBadge, PriorityBadge, SectionTitle, Stat, SubmitButton, Empty } from "../ui";

export async function OverviewTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const id = site.id as string;
  const [audit, sec, gsc, ga, ints, strat, pending, settings] = await Promise.all([
    supabase.from("seo_audits").select("id, score, score_breakdown, pages_crawled, finished_at, summary").eq("website_id", id).eq("status", "completed").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_security_audits").select("score, finished_at").eq("website_id", id).eq("status", "completed").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_gsc_snapshots").select("totals, start_date, end_date").eq("website_id", id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_ga_snapshots").select("totals, start_date, end_date").eq("website_id", id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_integrations").select("provider, status").eq("website_id", id),
    supabase.from("seo_strategies").select("plan, created_at, model").eq("website_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_approvals").select("id", { count: "exact", head: true }).eq("website_id", id).eq("status", "pending"),
    supabase.from("seo_website_settings").select("monitoring_approved_at").eq("website_id", id).maybeSingle(),
  ]);
  const { data: issues } = audit.data
    ? await supabase.from("seo_issues").select("title, priority, affected_count, recommendation, agent").eq("audit_id", audit.data.id).eq("status", "open").order("priority").limit(6)
    : { data: [] };
  const intStatus = (p: string) => ints.data?.find((i) => i.provider === p)?.status;
  const t = (gsc.data?.totals ?? {}) as Record<string, number | null>;
  const g = (ga.data?.totals ?? {}) as Record<string, number>;
  const plan = strat.data?.plan as Strategy | undefined;
  const steps = onboardingSteps({
    url: site.url, businessName: site.business_name, productsServices: site.products_services, industry: site.industry, country: site.country,
    primaryLanguage: site.primary_language, gsc: intStatus("gsc"), ga4: intStatus("ga4"),
    cmsConnected: intStatus("github") === "connected" || intStatus("cms") === "connected",
    technology: [site.technology, ...((site.detected_technology as string[]) ?? [])].filter(Boolean) as string[],
    verified: Boolean(site.verified_at), seoAudit: Boolean(audit.data), securityAudit: Boolean(sec.data), strategy: Boolean(plan),
    monitoringApproved: Boolean(settings.data?.monitoring_approved_at),
  });
  const setupDone = onboardingComplete(steps);
  const ICON = { done: "✓", todo: "○", optional: "–", waiting: "…" } as const;

  return (
    <div className="space-y-8">
      {!setupDone && (
        <Card>
          <h2 className="mb-3 font-semibold">Website setup: {steps.filter((x) => x.status === "done").length} of 11 steps</h2>
          <ol className="mb-4 grid gap-1 text-sm md:grid-cols-2">{steps.map((x) => (
            <li key={x.n} className={x.status === "done" ? "text-emerald-300" : x.status === "optional" ? "text-slate-400" : x.status === "waiting" ? "text-slate-500" : "text-slate-200"}>
              {ICON[x.status]} {x.n}. {x.label}{x.status === "optional" ? " (optional)" : ""}
              {x.hint && x.status !== "done" && <span className="block ps-5 text-xs text-slate-500">{x.hint}</span>}
            </li>
          ))}</ol>
          {!site.verified_at && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
              <p className="mb-2 font-semibold text-amber-100">Step 1: prove you manage this website</p>
              <p className="mb-2 text-slate-300">Audits and security scans only run on websites you are authorized to manage. Use one of these, then press Verify:</p>
              <ul className="mb-3 list-disc space-y-2 ps-5 text-slate-300">
                <li>Add this tag inside <code>&lt;head&gt;</code> of the homepage:<pre className="mt-1 overflow-x-auto rounded bg-navy p-2 text-xs">{`<meta name="smartnexera-site-verification" content="${site.verification_token}" />`}</pre></li>
                <li>Or add a DNS TXT record on <code>{new URL(site.url).hostname.replace(/^www\./, "")}</code>:<pre className="mt-1 overflow-x-auto rounded bg-navy p-2 text-xs">{`smartnexera-site-verification=${site.verification_token}`}</pre></li>
                <li>Or connect Google Search Console (Settings): owner-level access to the property also verifies the website.</li>
              </ul>
              {can.manage ? <form action={verifyOwnership}><input type="hidden" name="website" value={id} /><SubmitButton>Verify ownership</SubmitButton></form> : <p className="text-xs text-slate-400">Ask the owner or SEO manager to verify.</p>}
            </div>
          )}
          {can.manage && (intStatus("gsc") !== "connected" || intStatus("ga4") !== "connected") && (
            <p className="mb-3"><Link href={`/seo/w/${id}/settings#integrations`} className="inline-block rounded-lg border border-white/15 px-4 py-2 text-sm">Connect Google Search Console and Analytics</Link></p>
          )}
          {site.verified_at && can.manage && (
            <div className="flex flex-wrap gap-3">
              {!audit.data && <RunButton websiteId={id} job="seo_audit" params={{ trigger: "onboarding" }} label="Run first SEO audit" busyLabel="Crawling politely… (up to 4 min)" />}
              {!sec.data && <RunButton websiteId={id} job="security_audit" label="Run security audit" busyLabel="Checking…" variant="ghost" />}
              {!plan && audit.data && <RunButton websiteId={id} job="strategy" label="Generate 90-day strategy" busyLabel="The AI SEO Manager is planning…" variant="ghost" />}
            </div>
          )}
          {can.manage && !settings.data?.monitoring_approved_at && (
            <form action={approveMonitoring} className="mt-4 rounded-xl border border-cyan/20 bg-cyan/5 p-4 text-sm">
              <input type="hidden" name="website" value={id} />
              <p className="mb-2 text-slate-300">Step 11: approve scheduled monitoring and automation for {site.name}. Daily, weekly and monthly checks and reports then run on the schedule in the Automation tab, where every task can be switched off. Website changes still always go through Approvals.</p>
              <SubmitButton>Approve and start monitoring</SubmitButton>
            </form>
          )}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="SEO health" value={<HealthBadge score={audit.data?.score} />} hint={audit.data ? `Audit ${fmtDateTime(audit.data.finished_at)}` : "Run an audit"} />
        <Stat label="Security score" value={sec.data ? `${sec.data.score}/100` : "—"} hint={sec.data ? fmtDateTime(sec.data.finished_at) : can.analyst ? "Not run yet" : "Not visible for your role"} />
        <Stat label="Clicks (28d)" value={gsc.data ? fmtNum(t.clicks) : "N/C"} hint={gsc.data ? `${gsc.data.start_date} → ${gsc.data.end_date}` : "Search Console not connected"} />
        <Stat label="Impressions / CTR" value={gsc.data ? `${fmtNum(t.impressions)} · ${fmtPct(t.ctr)}` : "N/C"} />
        <Stat label="Avg. position" value={gsc.data ? fmtNum(t.position, 1) : "N/C"} />
        <Stat label="Organic sessions" value={ga.data ? fmtNum(g.sessions) : "N/C"} hint={ga.data ? `Conversions: ${fmtNum(g.keyEvents)}` : "GA4 not connected"} />
      </div>

      <ScoreRules />

      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <SectionTitle action={<Link href={`/seo/w/${id}/audit`} className="text-sm text-cyan">All issues →</Link>}>Top priorities</SectionTitle>
          {issues?.length ? (
            <ul className="space-y-2">{issues.map((i) => <li key={i.title} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm"><div className="flex items-center gap-2"><PriorityBadge p={i.priority} /><span className="font-medium">{i.title}</span><span className="text-xs text-slate-500">{i.affected_count} page(s)</span></div><p className="mt-1 text-slate-400">{i.recommendation}</p></li>)}</ul>
          ) : <Empty>{audit.data ? "No open issues. Nice." : "No audit yet."}</Empty>}
          <p className="mt-3 text-sm"><Link href={`/seo/w/${id}/approvals`} className="text-cyan">{pending.count ?? 0} change(s) waiting for approval →</Link></p>
        </div>
        <div>
          <SectionTitle action={can.manage && audit.data ? <RunButton websiteId={id} job="strategy" label={plan ? "Regenerate" : "Generate"} busyLabel="Planning…" variant="ghost" /> : undefined}>90-day SEO strategy</SectionTitle>
          {plan ? (
            <Card>
              <p className="text-sm text-slate-300">{plan.summary}</p>
              {plan.months?.map((m) => (
                <div key={m.month} className="mt-4">
                  <p className="text-sm font-semibold text-cyan">Month {m.month}: {m.theme}</p>
                  <ul className="mt-1 space-y-1.5 text-sm">{m.tasks.map((tk) => <li key={tk.title}><PriorityBadge p={tk.priority} /> <span className="font-medium">{tk.title}</span>{tk.template_item && tk.template_item !== "additional" ? <span className="text-xs text-cyan/80"> · {roadmapLabel(tk.template_item)}</span> : null} <span className="text-xs text-slate-500">· {tk.specialist} · {tk.effort}</span><p className="text-xs text-slate-400">{tk.why} {tk.evidence && <em>Evidence: {tk.evidence}</em>}</p></li>)}</ul>
                </div>
              ))}
              {plan.kpis?.length ? <div className="mt-4 text-xs text-slate-400"><p className="font-semibold text-slate-300">KPIs (baselines from measured data)</p>{plan.kpis.map((k) => <p key={k.metric}>{k.metric}: {k.baseline} <span className="text-slate-500">({k.source})</span></p>)}</div> : null}
              {plan.industry_notes ? <p className="mt-4 text-xs text-slate-300"><span className="font-semibold">Industry: </span>{plan.industry_notes}</p> : null}
              {plan.adjustments?.length ? <div className="mt-3 text-xs text-slate-400"><p className="font-semibold text-slate-300">Adjusted to this website</p>{plan.adjustments.map((a) => <p key={a.template_item}>{roadmapLabel(a.template_item)}: <em>{a.decision.replace("_", " ")}</em>, {a.reason}</p>)}</div> : null}
              {plan.uncovered?.length ? <p className="mt-3 text-xs text-amber-200/80">Not covered by this plan: {plan.uncovered.map(roadmapLabel).join(", ")}. Regenerate or add these to your own plan.</p> : null}
              {plan.data_limitations?.length ? <p className="mt-3 text-xs text-amber-200/80">Limitations: {plan.data_limitations.join(" ")}</p> : null}
              <p className="mt-3 text-xs text-slate-500">Generated {fmtDateTime(strat.data!.created_at)} by the AI SEO Manager. No ranking guarantees.</p>
            </Card>
          ) : <Empty>{audit.data ? "Generate a tailored roadmap from this website's audit, keywords, competitors and Google data." : "Run the first SEO audit, then generate the 90-day strategy."}</Empty>}
        </div>
      </div>
    </div>
  );
}
