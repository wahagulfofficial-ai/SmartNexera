import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import { addBacklinks, addCompetitor, deleteCompetitor, updateBacklink } from "@/app/seo/actions";
import { RunButton } from "../run-button";
import { Card, Empty, Field, PriorityBadge, SectionTitle, Stat, SubmitButton, Table, Td, inputClass } from "../ui";

type Analysis = { observed: Record<string, unknown> | null; comparison: string; opportunities: { title: string; priority: string; why: string }[]; fetched_at: string };

export async function CompetitorsTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const { data: comps } = await supabase.from("seo_competitors").select("*").eq("website_id", site.id).order("created_at");
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <p className="text-sm text-slate-400">Competitors are analyzed separately for {site.name}. The analysis reads the competitor&apos;s public homepage and sitemap (respecting its robots.txt) and compares it with your audit. Organic traffic, keyword rankings and backlink counts of competitors need a provider such as SEMrush or Ahrefs (not connected), so they are not shown or estimated.</p>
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
                  {a.observed && <p className="text-xs text-slate-500">Observed: {Object.entries(a.observed).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k.replace(/_/g, " ")}: ${Array.isArray(v) ? v.join(", ") || "none" : String(v)}`).join(" · ")}</p>}
                  <p className="text-slate-300">{a.comparison}</p>
                  {a.opportunities?.length > 0 && <ul className="space-y-1">{a.opportunities.map((o) => <li key={o.title}><PriorityBadge p={o.priority} /> <span className="font-medium">{o.title}</span> <span className="text-slate-400">{o.why}</span></li>)}</ul>}
                  <p className="text-xs text-slate-500">Analyzed {fmtDateTime(a.fetched_at)}</p>
                </div>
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
  const { data: links } = await supabase.from("seo_backlinks").select("*").eq("website_id", site.id).order("created_at", { ascending: false }).limit(1000);
  const list = links ?? [];
  const domains = new Set(list.map((l) => { try { return new URL(l.source_url).hostname.replace(/^www\./, ""); } catch { return l.source_url; } }));
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-slate-300">
        <p className="font-semibold text-white">Backlink provider: NOT CONNECTED</p>
        <p className="mt-1 text-slate-400">Google does not offer a backlinks API. Ahrefs, SEMrush and Moz need paid API plans; they are planned as optional connections. Until then, paste or import links you know about (e.g. the &quot;Links&quot; export from Search Console or a provider export) and the platform tracks them, flags suspicious ones and lets the AI analyze them. No numbers are estimated.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Links tracked" value={list.length} /><Stat label="Referring domains" value={domains.size} />
        <Stat label="Lost" value={list.filter((l) => l.status === "lost").length} /><Stat label="Flagged suspicious" value={list.filter((l) => l.suspicious).length} />
      </div>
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
      <SectionTitle>Backlink analysis</SectionTitle>
      <p className="text-sm text-slate-400">Ask the AI Assistant: &quot;Analyze my backlinks&quot; or &quot;Find legitimate link-building and digital PR opportunities&quot;.</p>
    </div>
  );
}
