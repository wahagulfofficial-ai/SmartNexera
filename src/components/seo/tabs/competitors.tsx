import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime, fmtNum } from "@/lib/seo/context";
import { addBacklinks, addCompetitor, deleteCompetitor, requestOutreach, saveCompetitorDomains, updateBacklink, updateCompetitorMetrics, updateLinkOpportunity } from "@/app/seo/actions";
import { hostOf, linkIntersect, profileAnalysis, withinDays } from "@/lib/seo/backlinks";
import { brandTerms } from "@/lib/seo/keywords";
import { COMPETITOR_METRICS, isObserved, type Observed } from "@/lib/seo/competitors";
import { RunButton } from "../run-button";
import { ProviderMetricsSection } from "./sources";
import { Card, Empty, Field, PriorityBadge, SectionTitle, Stat, SubmitButton, Table, Td, inputClass } from "../ui";

type Analysis = { observed: Record<string, unknown> | null; observed_self?: unknown; comparison: string; opportunities: { title: string; priority: string; why: string }[]; fetched_at: string };

export async function CompetitorsTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: comps }, { data: compKws }] = await Promise.all([
    supabase.from("seo_competitors").select("*").eq("website_id", site.id).order("created_at"),
    supabase.from("seo_competitor_keywords").select("competitor_id, keyword, intent, priority, evidence, in_our_keywords, source, is_estimate, found_at").eq("website_id", site.id).order("found_at", { ascending: false }).limit(300),
  ]);
  const compName = new Map((comps ?? []).map((c) => [c.id as string, c.name as string]));
  // Comparison dashboard: the client's homepage (from the latest analysis) next to every analyzed competitor.
  const analyzed = (comps ?? []).filter((c) => isObserved((c.analysis as Analysis | null)?.observed));
  const self = analyzed.map((c) => (c.analysis as Analysis).observed_self).find(isObserved) ?? null;
  const cols: { name: string; o: Observed | null; metrics: Record<string, number> | null; source: string | null }[] = [
    { name: `${site.name} (you)`, o: self, metrics: null, source: null },
    ...analyzed.map((c) => ({ name: c.name as string, o: (c.analysis as Analysis).observed as unknown as Observed, metrics: c.metrics as Record<string, number> | null, source: c.metrics_source as string | null })),
  ];
  const yes = (b: boolean | undefined) => (b === undefined ? "—" : b ? "Yes" : "No");
  const ROWS: [string, (o: Observed) => React.ReactNode][] = [
    ["Words on homepage", (o) => fmtNum(o.word_count)],
    ["H2 sections", (o) => o.h2_count],
    ["Title length", (o) => o.title_length],
    ["Meta description", (o) => yes(Boolean(o.meta_description))],
    ["Structured data", (o) => o.schema.join(", ") || "None"],
    ["LocalBusiness schema", (o) => yes(o.local_business_schema)],
    ["Phone on homepage", (o) => yes(o.phone_on_page)],
    ["FAQ schema", (o) => yes(o.faq_schema)],
    ["Languages (hreflang)", (o) => o.hreflang.join(", ") || "None"],
    ["Pages in sitemap", (o) => (o.sitemap_entries === null ? "No sitemap" : fmtNum(o.sitemap_entries))],
    ["Main sections", (o) => o.sections.slice(0, 4).map((x) => `${x.path} (${x.pages})`).join(", ") || "—"],
    ["Internal links on homepage", (o) => o.internal_links],
    ["HTTPS", (o) => yes(o.https)],
    ["Mobile viewport", (o) => yes(o.viewport)],
    ["Canonical tag", (o) => yes(o.canonical)],
    ["Open Graph", (o) => yes(o.open_graph)],
    ["Images without alt", (o) => `${o.images_without_alt} of ${o.images}`],
    ["Security headers (of 5)", (o) => o.security_headers],
    ["Homepage response", (o) => (o.response_ms !== null ? `${fmtNum(o.response_ms)} ms` : "—")],
  ];
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <SectionTitle>Competitor comparison</SectionTitle>
        {analyzed.length ? (
          <>
            <Table head={["", ...cols.map((c) => c.name)]}>
              {ROWS.map(([label, fn]) => (
                <tr key={label}><Td className="text-xs text-slate-400">{label}</Td>{cols.map((c) => <Td key={c.name} className="text-xs">{c.o ? fn(c.o) : "Not measured"}</Td>)}</tr>
              ))}
              {COMPETITOR_METRICS.map(([k, label]) => (
                <tr key={k}><Td className="text-xs text-slate-400">{label}</Td>{cols.map((c, i) => <Td key={c.name} className="text-xs">{i === 0 ? <span className="text-slate-500">See Backlinks / Search Console</span> : c.metrics?.[k] !== undefined ? <>{fmtNum(c.metrics[k])} <span className="text-amber-200/80">est.</span></> : <span className="text-slate-500">Not available</span>}</Td>)}</tr>
              ))}
            </Table>
            <p className="text-xs text-slate-500">Rows above the line are measured from each public homepage, robots.txt and sitemap at the same time, in the same way. Authority, backlink, keyword and traffic rows are third-party estimates entered by your team with their source (marked &quot;est.&quot;); without them they show &quot;Not available&quot;. Competitor rankings and SERP features need a rank-tracking provider and are not shown or guessed.</p>
          </>
        ) : <Empty>Analyze a competitor below to build the side-by-side comparison.</Empty>}
        <ProviderMetricsSection ctx={ctx} />
        <SectionTitle>Competitor keywords</SectionTitle>
        {compKws?.length ? (
          <Table head={["Keyword", "Competitor", "Intent", "Priority", "Evidence", "In your keywords"]}>
            {compKws.map((k) => (
              <tr key={`${k.competitor_id}-${k.keyword}`}><Td className="font-medium">{k.keyword}</Td><Td className="text-xs">{compName.get(k.competitor_id) ?? "—"}</Td><Td className="text-xs capitalize">{k.intent ?? "—"}</Td><Td>{k.priority ? <PriorityBadge p={k.priority} /> : "—"}</Td><Td className="max-w-xs text-xs text-slate-400">{k.evidence ?? "—"}{k.is_estimate && <span className="text-amber-200/80"> est.</span>}</Td><Td className="text-xs">{k.in_our_keywords ? "Yes" : <span className="text-amber-200">Gap</span>}</Td></tr>
            ))}
          </Table>
        ) : <Empty>Keyword gaps appear here after a competitor analysis. They come from the competitor&apos;s public titles, headings and sitemap paths, never with invented volumes.</Empty>}
        <SectionTitle>Competitors</SectionTitle>
        <p className="text-sm text-slate-400">Competitors are analyzed separately for {site.name}. The analysis reads the competitor&apos;s public homepage and sitemap (respecting its robots.txt) and compares it with your audit. Organic traffic, rankings, authority and backlink counts come from Ahrefs, SEMrush or Moz when you connect one with your own API key in Settings (refreshed weekly), or from numbers you record per competitor. They are always labeled as estimates with their source.</p>
        {!comps?.length ? <Empty>No competitors yet.</Empty> : comps.map((c) => {
          const a = c.analysis as Analysis | null;
          return (
            <Card key={c.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="font-semibold">{c.name}</p><a href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-slate-400 hover:text-cyan">{c.url}</a></div>
                <div className="flex gap-2">
                  {can.analyst && <RunButton websiteId={site.id} job="competitor" params={{ competitorId: c.id }} label={a ? "Re-analyze" : "Analyze"} busyLabel="Analyzing…" variant="ghost" />}
                  {can.analyst && <form action={deleteCompetitor}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="competitor" value={c.id} /><button className="rounded-lg px-2 py-2 text-xs text-red-300">Remove</button></form>}
                </div>
              </div>
              {c.notes && <p className="mt-2 text-sm text-slate-400">{c.notes}</p>}
              {a && (
                <div className="mt-3 space-y-2 text-sm">
                  {a.observed && <p className="text-xs text-slate-500">Observed: {Object.entries(a.observed).filter(([k, v]) => v !== null && v !== undefined && !["sitemap_paths", "sections", "meta_description"].includes(k)).map(([k, v]) => `${k.replace(/_/g, " ")}: ${Array.isArray(v) ? v.join(", ") || "none" : String(v)}`).join(" · ")}</p>}
                  <p className="text-slate-300">{a.comparison}</p>
                  {a.opportunities?.length > 0 && <ul className="space-y-1">{a.opportunities.map((o) => <li key={o.title}><PriorityBadge p={o.priority} /> <span className="font-medium">{o.title}</span> <span className="text-slate-400">{o.why}</span></li>)}</ul>}
                  <p className="text-xs text-slate-500">Analyzed {fmtDateTime(a.fetched_at)}</p>
                </div>
              )}
              {can.analyst && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer text-xs text-slate-400">Provider metrics (estimates){c.metrics_source ? ` · ${c.metrics_source}` : ""}</summary>
                  <form action={updateCompetitorMetrics} className="mt-2 grid gap-2 sm:grid-cols-3">
                    <input type="hidden" name="website" value={site.id} /><input type="hidden" name="competitor" value={c.id} />
                    {COMPETITOR_METRICS.map(([k, label]) => <Field key={k} label={label}><input name={k} inputMode="numeric" defaultValue={(c.metrics as Record<string, number> | null)?.[k] ?? ""} className={inputClass} /></Field>)}
                    <Field label="Source and date"><input name="metrics_source" defaultValue={c.metrics_source ?? ""} placeholder="Ahrefs, Dec 2026" className={inputClass} /></Field>
                    <div className="sm:col-span-3"><SubmitButton>Save metrics</SubmitButton></div>
                  </form>
                </details>
              )}
            </Card>
          );
        })}
      </div>
      {can.analyst && (
        <Card>
          <h2 className="mb-3 font-semibold">Add competitor</h2>
          <form action={addCompetitor} className="space-y-3">
            <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} />
            <Field label="Website"><input name="url" required className={inputClass} placeholder="competitor.com" /></Field>
            <Field label="Name"><input name="name" className={inputClass} /></Field>
            <Field label="Notes"><textarea name="notes" rows={2} className={inputClass} /></Field>
            <SubmitButton>Add</SubmitButton>
          </form>
        </Card>
      )}
    </div>
  );
}

export async function BacklinksTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: links }, { data: opps }, { data: comps }, { data: kws }, audit] = await Promise.all([
    supabase.from("seo_backlinks").select("*").eq("website_id", site.id).order("created_at", { ascending: false }).limit(2000),
    supabase.from("seo_link_opportunities").select("*").eq("website_id", site.id).neq("status", "dismissed").order("created_at", { ascending: false }).limit(100),
    supabase.from("seo_competitors").select("id, name, referring_domains").eq("website_id", site.id),
    supabase.from("seo_keywords").select("keyword").eq("website_id", site.id).limit(500),
    supabase.from("seo_audits").select("id").eq("website_id", site.id).eq("status", "completed").order("finished_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const list = links ?? [];
  const domains = new Set(list.map((l) => hostOf(l.source_url) || l.source_url));
  const profile = profileAnalysis(list, brandTerms(site), (kws ?? []).map((k) => k.keyword));
  // Link reclaim: backlinks pointing at pages of ours that are broken in the latest audit.
  const { data: brokenPages } = audit.data ? await supabase.from("seo_pages").select("url, status_code").eq("audit_id", audit.data.id).gte("status_code", 400).limit(500) : { data: [] as { url: string; status_code: number }[] };
  const brokenSet = new Set((brokenPages ?? []).map((p) => p.url.replace(/\/$/, "")));
  const reclaim = list.filter((l) => l.status === "active" && brokenSet.has(l.target_url.replace(/\/$/, "")));
  const intersect = linkIntersect((comps ?? []).map((c) => ({ name: c.name, domains: c.referring_domains ?? [] })), [...domains]).slice(0, 50);
  const recent = list.filter((l) => withinDays(l.first_seen, 30));
  const lost = list.filter((l) => l.status === "lost").sort((a, b) => String(b.lost_at ?? "").localeCompare(String(a.lost_at ?? ""))).slice(0, 20);
  const KIND: Record<string, string> = { industry_site: "Industry site", broken_link: "Broken-link", digital_pr: "Digital PR", directory: "Directory", unlinked_mention: "Unlinked mention", resource_page: "Resource page", link_reclaim: "Link reclaim", competitor_intersect: "Competitor intersect", other: "Other" };
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-slate-300">
        <p className="font-semibold text-white">Backlink provider: NOT CONNECTED</p>
        <p className="mt-1 text-slate-400">Google does not offer a backlinks API. Ahrefs, SEMrush and Moz need paid API plans; they are planned as optional connections. Until then, paste or import links you know about (e.g. the &quot;Links&quot; export from Search Console or a provider export) and the platform tracks them, flags suspicious ones and lets the AI analyze them. No numbers are estimated.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Links tracked" value={list.length} /><Stat label="Referring domains" value={domains.size} />
        <Stat label="Lost" value={list.filter((l) => l.status === "lost").length} hint={`${profile.lostLinks} in the last 30 days`} /><Stat label="Flagged suspicious" value={list.filter((l) => l.suspicious).length} />
      </div>
      {can.analyst && list.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <RunButton websiteId={site.id} job="backlink_check" label="Check links now" busyLabel="Visiting linking pages politely…" variant="ghost" />
          <span className="text-xs text-slate-500">Visits each linking page once (respecting its robots.txt) to confirm the link, its anchor and rel. Runs weekly when automation is on.</span>
        </div>
      )}
      {list.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <p className="mb-2 font-semibold">Anchor text</p>
            <ul className="space-y-1 text-sm">{Object.entries(profile.anchors).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span className="capitalize text-slate-400">{k.replace("_", " ")}</span><span>{v}</span></li>)}</ul>
          </Card>
          <Card>
            <p className="mb-2 font-semibold">Link attributes</p>
            <ul className="space-y-1 text-sm">{Object.entries(profile.rel).map(([k, v]) => <li key={k} className="flex justify-between"><span className="text-slate-400">{k}</span><span>{v}</span></li>)}</ul>
            <p className="mt-2 text-xs text-slate-500">From the last live check; unchecked links count as follow.</p>
          </Card>
          <Card>
            <p className="mb-2 font-semibold">Top referring domains</p>
            <ul className="space-y-1 text-sm">{profile.topDomains.map((d) => <li key={d.domain} className="flex justify-between gap-2"><span className="truncate text-slate-400">{d.domain}</span><span>{d.links}</span></li>)}</ul>
          </Card>
        </div>
      )}
      {profile.flags.length > 0 && (
        <Card>
          <p className="mb-2 font-semibold">Patterns to review</p>
          <ul className="space-y-2 text-sm">{profile.flags.map((f) => <li key={f.pattern}><PriorityBadge p={f.priority} /> <span className="font-medium">{f.pattern}</span> <span className="text-slate-400">{f.detail}</span></li>)}</ul>
        </Card>
      )}
      {(recent.length > 0 || lost.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card><p className="mb-2 font-semibold">New in the last 30 days ({recent.length})</p><ul className="space-y-1 text-xs">{recent.slice(0, 15).map((l) => <li key={l.id} className="break-all text-slate-400">{l.source_url}</li>)}</ul></Card>
          <Card><p className="mb-2 font-semibold">Lost links</p>{lost.length ? <ul className="space-y-1 text-xs">{lost.map((l) => <li key={l.id} className="break-all text-slate-400">{l.source_url} {l.check_detail && <span className="text-amber-200/80">· {l.check_detail}</span>}</li>)}</ul> : <p className="text-sm text-slate-500">None.</p>}</Card>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div>
          {!list.length ? <Empty>No backlinks recorded.</Empty> : (
            <Table head={["Linking page", "Target", "Anchor", "First seen", "Status / flag"]}>
              {list.slice(0, 300).map((l) => (
                <tr key={l.id}>
                  <Td className="max-w-xs break-all text-xs">{l.source_url}</Td><Td className="max-w-[12rem] break-all text-xs">{l.target_url}</Td><Td className="text-xs">{l.anchor ?? "—"}</Td><Td className="text-xs">{l.first_seen}</Td>
                  <Td>
                    {can.analyst ? (
                      <form action={updateBacklink} className="flex items-center gap-1 text-xs">
                        <input type="hidden" name="website" value={site.id} /><input type="hidden" name="link" value={l.id} />
                        <select name="status" defaultValue={l.status} className="rounded border border-white/10 bg-navy px-1 py-0.5"><option value="active">active</option><option value="lost">lost</option></select>
                        <label className="flex items-center gap-1"><input type="checkbox" name="suspicious" defaultChecked={l.suspicious} /> suspicious</label>
                        <button className="rounded border border-white/15 px-1.5">Save</button><button name="delete" value="1" className="px-1 text-red-300">✕</button>
                      </form>
                    ) : <span className="text-xs">{l.status}{l.suspicious ? " · suspicious" : ""}</span>}
                    {l.suspicious_reason && <p className="text-xs text-amber-200/80">{l.suspicious_reason}</p>}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-2 text-xs text-slate-500">Link building stays white-hat: no bought links, private blog networks or link schemes. Outreach ideas from the AI go to Approvals before anyone contacts a website.</p>
        </div>
        {can.analyst && (
          <Card>
            <h2 className="mb-2 font-semibold">Add or import links</h2>
            <form action={addBacklinks} className="space-y-3">
              <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} />
              <Field label="One link per line" hint="linking page URL, target URL, anchor text (comma or tab separated). Up to 2,000 lines."><textarea name="links" rows={8} required className={`${inputClass} font-mono text-xs`} placeholder="https://news.example/article, https://yoursite.com/, Your Brand" /></Field>
              <Field label="Source"><select name="mode" className={inputClass}><option value="manual">Entered manually</option><option value="import">Imported from an export</option></select></Field>
              <SubmitButton>Save links</SubmitButton>
            </form>
          </Card>
        )}
      </div>
      <SectionTitle action={can.analyst ? <RunButton websiteId={site.id} job="link_opportunities" label="Find opportunities" busyLabel="Researching…" variant="ghost" /> : undefined}>Link-building opportunities</SectionTitle>
      {reclaim.length > 0 && (
        <Card>
          <p className="mb-2 font-semibold">Reclaim links to broken pages ({reclaim.length})</p>
          <p className="mb-2 text-sm text-slate-400">These websites link to pages of yours that returned an error in the latest audit. A 301 redirect to the right page (needs approval) or asking the site to update the link recovers them.</p>
          <ul className="space-y-1 text-xs">{reclaim.slice(0, 20).map((l) => <li key={l.id} className="break-all"><span className="text-slate-400">{l.source_url}</span> → <span className="text-rose-300">{l.target_url}</span></li>)}</ul>
        </Card>
      )}
      {intersect.length > 0 && (
        <Card>
          <p className="mb-2 font-semibold">Sites linking to competitors but not to you</p>
          <Table head={["Domain", "Links to", ""]}>
            {intersect.slice(0, 25).map((d) => (
              <tr key={d.domain}><Td className="text-xs">{d.domain}</Td><Td className="text-xs">{d.competitors.join(", ")}</Td>
                <Td>{can.analyst && <form action={requestOutreach}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} /><input type="hidden" name="title" value={`Approach ${d.domain}`} /><input type="hidden" name="target" value={`https://${d.domain}/`} /><input type="hidden" name="why" value={`Links to ${d.competitors.join(", ")} but not to us (from competitor backlink exports).`} /><input type="hidden" name="approach" value="Review the site first. If relevant, offer a genuinely useful resource or information; no payment or link exchange." /><button className="text-xs text-cyan hover:underline">Request outreach</button></form>}</Td></tr>
            ))}
          </Table>
        </Card>
      )}
      {opps?.length ? (
        <Table head={["Opportunity", "Type", "Target", "Why / approach", "Priority", ""]}>
          {opps.map((o) => (
            <tr key={o.id}>
              <Td className="font-medium">{o.title}</Td><Td className="text-xs">{KIND[o.kind] ?? o.kind}</Td><Td className="max-w-[12rem] break-all text-xs">{o.target}</Td>
              <Td className="max-w-md text-xs text-slate-400">{o.why}<div className="mt-1 text-slate-500">{o.approach}</div></Td><Td><PriorityBadge p={o.priority} /></Td>
              <Td className="text-xs">
                {o.status === "outreach_requested" ? <span className="text-cyan">Awaiting approval</span> : o.status === "won" ? <span className="text-emerald-300">Won</span> : can.analyst && (
                  <div className="flex flex-col gap-1">
                    <form action={requestOutreach}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="opportunity" value={o.id} /><button className="text-cyan hover:underline">Request outreach</button></form>
                    <form action={updateLinkOpportunity}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="opportunity" value={o.id} /><button name="status" value="won" className="text-emerald-300 hover:underline">Mark won</button> <button name="status" value="dismissed" className="text-slate-500 hover:underline">Dismiss</button></form>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      ) : <Empty>No opportunities yet. &quot;Find opportunities&quot; asks the Off-Page specialist for relevant industry sites, directories, digital PR angles, broken-link and resource-page ideas. Every outreach goes to Approvals first; nothing is sent automatically.</Empty>}
      {can.analyst && (comps ?? []).length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-400">Competitor backlinks: paste referring domains from a provider export</summary>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {(comps ?? []).map((c) => (
              <form key={c.id} action={saveCompetitorDomains} className="space-y-2">
                <input type="hidden" name="website" value={site.id} /><input type="hidden" name="competitor" value={c.id} />
                <Field label={`${c.name} (${(c.referring_domains ?? []).length} domains saved)`}><textarea name="domains" rows={4} defaultValue={(c.referring_domains ?? []).join("\n")} className={`${inputClass} font-mono text-xs`} placeholder="one domain per line" /></Field>
                <SubmitButton>Save domains</SubmitButton>
              </form>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
