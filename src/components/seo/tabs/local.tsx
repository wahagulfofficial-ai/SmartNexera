import type { TabProps } from "@/lib/seo/tabs";
import { AGENT_LABELS } from "@/lib/seo/types";
import { Card, Empty, Field, PriorityBadge, SectionTitle, SubmitButton, Table, Td, inputClass } from "../ui";
import { RunButton } from "../run-button";
import { saveCitation, saveLocation } from "@/app/seo/actions";
import { compareNap, localTerms } from "@/lib/seo/local";
import { isObserved, type Observed } from "@/lib/seo/competitors";
import { fmtNum } from "@/lib/seo/context";

async function issuesFor(ctx: TabProps["ctx"], agent: string) {
  const { data: audit } = await ctx.supabase.from("seo_audits").select("id").eq("website_id", ctx.site.id).eq("status", "completed").order("started_at", { ascending: false }).limit(1).maybeSingle();
  if (!audit) return { audit: null, issues: [] };
  const { data } = await ctx.supabase.from("seo_issues").select("*").eq("audit_id", audit.id).eq("agent", agent).order("priority");
  return { audit, issues: data ?? [] };
}

function Issues({ issues }: { issues: { id: number; title: string; priority: string; evidence: string | null; recommendation: string | null; affected_count: number }[] }) {
  if (!issues.length) return <Empty>No issues found by the latest audit.</Empty>;
  return <ul className="space-y-2">{issues.map((i) => <li key={i.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm"><PriorityBadge p={i.priority} /> <span className="font-medium">{i.title}</span> <span className="text-xs text-slate-500">{i.affected_count} URL(s)</span><p className="mt-1 text-slate-400">{i.evidence}</p><p className="text-slate-300">{i.recommendation}</p></li>)}</ul>;
}

export async function LocalTab({ ctx }: TabProps) {
  const { site, supabase, can } = ctx;
  if (!site.is_local_business) return <Empty>Local SEO is off for this website. Turn on &quot;Serves customers at a physical location&quot; in Settings to enable Local SEO checks.</Empty>;
  const [{ audit, issues }, { data: gbp }, { data: locations }, { data: citations }, { data: kws }, { data: gsc }, { data: comps }] = await Promise.all([
    issuesFor(ctx, "local"),
    supabase.from("seo_integrations").select("status").eq("website_id", site.id).eq("provider", "gbp").maybeSingle(),
    supabase.from("seo_locations").select("*").eq("website_id", site.id).order("created_at"),
    supabase.from("seo_citations").select("*").eq("website_id", site.id).order("directory"),
    supabase.from("seo_keywords").select("keyword, position, impressions, target_url").eq("website_id", site.id).limit(1000),
    supabase.from("seo_gsc_snapshots").select("by_query, start_date, end_date").eq("website_id", site.id).order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_competitors").select("name, url, analysis").eq("website_id", site.id),
  ]);
  const locs = locations ?? [];
  const places = [...new Set([site.country, ...(site.target_locations ?? []), ...locs.flatMap((l) => [l.city, l.region, l.country, ...(l.service_areas ?? [])])].filter((x): x is string => Boolean(x)))];
  const localKw = localTerms((kws ?? []).map((k) => k.keyword), places);
  const localQueries = gsc ? ((gsc.by_query ?? []) as { keys: string[]; clicks: number; impressions: number; position: number }[]).filter((q) => localTerms([q.keys[0]], places).length).slice(0, 25) : [];
  const localComps = (comps ?? []).map((c) => ({ name: c.name, o: (c.analysis as { observed?: unknown } | null)?.observed })).filter((c) => isObserved(c.o)) as { name: string; o: Observed }[];
  const nameFor = (locId: string | null) => locs.find((l) => l.id === locId) ?? null;
  const loc = (l: (typeof locs)[number] | null) => ({ name: l?.name ?? site.business_name ?? site.name, address: l?.address ?? site.address, phone: l?.phone ?? site.contact_phone });
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Main business details (NAP)</h2>
          <dl className="space-y-1 text-sm"><div><dt className="inline text-slate-500">Name: </dt><dd className="inline">{site.business_name ?? "—"}</dd></div><div><dt className="inline text-slate-500">Address: </dt><dd className="inline">{site.address ?? "—"}</dd></div><div><dt className="inline text-slate-500">Phone: </dt><dd className="inline">{site.contact_phone ?? "—"}</dd></div><div><dt className="inline text-slate-500">Target areas: </dt><dd className="inline">{[site.country, ...(site.target_locations ?? [])].filter(Boolean).join(", ") || "—"}</dd></div></dl>
          <p className="mt-2 text-xs text-slate-500">Use exactly the same name, address and phone on the website, Google Business Profile and directories. The audit checks the website and its structured data against these details and every location below.</p>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Google Business Profile and reviews: {gbp?.status === "connected" ? "Connected" : "NOT CONNECTED"}</h2>
          <p className="text-sm text-slate-400">Profile insights and review monitoring need Google&apos;s approval of the Business Profile APIs for your Google Cloud project. Until then, nothing here is simulated. Optimization checklist: correct primary category, complete hours and attributes, services, photos, regular posts, and replies to every review. Never create or buy fake reviews; ask real customers.</p>
          {site.gbp_profile_url ? <p className="mt-2 text-sm">Profile: <a href={site.gbp_profile_url} target="_blank" rel="noopener noreferrer" className="text-cyan underline">{site.gbp_profile_url}</a></p> : <p className="mt-2 text-xs text-slate-500">Add your profile link in Settings.</p>}
        </Card>
      </div>

      <SectionTitle>Locations and service areas ({locs.length})</SectionTitle>
      {locs.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {locs.map((l) => (
            <Card key={l.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{l.name}</p>
                  <p className="text-sm text-slate-400">{[l.address, l.city, l.region, l.country].filter(Boolean).join(", ") || "No address (service-area business)"}</p>
                  <p className="text-sm text-slate-400">{l.phone ?? "No phone"}{l.service_areas?.length ? ` · Serves ${l.service_areas.join(", ")}` : ""}</p>
                  <p className="text-xs">{l.landing_page_url ? <>Landing page: <span className="text-slate-300">{l.landing_page_url}</span></> : <span className="text-amber-200/80">No landing page yet</span>}{l.gbp_url && <> · <a href={l.gbp_url} target="_blank" rel="noopener noreferrer" className="text-cyan">Business Profile</a></>}</p>
                </div>
                {can.content && <RunButton websiteId={site.id} job="content_brief" params={{ contentType: "location_page", topic: `Location page for ${l.name}${l.city ? `, ${l.city}` : ""}`, notes: `Real details to use: address ${l.address ?? "n/a"}, phone ${l.phone ?? "n/a"}, service areas ${(l.service_areas ?? []).join(", ") || "n/a"}. Only include facts given here or on the website.`, language: site.primary_language }} label="Draft page" busyLabel="Writing…" variant="ghost" />}
              </div>
              {can.analyst && (
                <details className="mt-2 text-sm"><summary className="cursor-pointer text-xs text-slate-400">Edit</summary><LocationForm site={site} l={l} /></details>
              )}
            </Card>
          ))}
        </div>
      ) : <Empty>Add each branch, office or service area. The audit then checks each location&apos;s landing page and phone, and directory listings are compared with the right location.</Empty>}
      {can.analyst && <details className="text-sm"><summary className="cursor-pointer text-cyan">+ Add location</summary><div className="mt-2 max-w-2xl"><LocationForm site={site} l={null} /></div></details>}

      <SectionTitle>Directory listings (citations)</SectionTitle>
      {citations?.length ? (
        <Table head={["Directory", "Location", "Status", "Name", "Address", "Phone", "Checked", ""]}>
          {citations.map((c) => {
            const exp = loc(nameFor(c.location_id));
            const nap = c.status === "listed" ? compareNap(exp, { name: c.listed_name, address: c.listed_address, phone: c.listed_phone }) : [];
            const cell = (f: string) => { const st = nap.find((n) => n.field === f)?.state; return st === "match" ? <span className="text-emerald-300">✓</span> : st === "different" ? <span className="text-rose-300">Different</span> : st === "missing" ? <span className="text-slate-500">Not entered</span> : "—"; };
            return (
              <tr key={c.id}>
                <Td className="text-xs">{c.listing_url ? <a href={c.listing_url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-cyan">{c.directory}</a> : c.directory}</Td>
                <Td className="text-xs">{nameFor(c.location_id)?.name ?? "Main"}</Td><Td className="text-xs">{c.status.replace("_", " ")}</Td>
                <Td className="text-xs">{cell("name")}</Td><Td className="text-xs">{cell("address")}</Td><Td className="text-xs">{cell("phone")}</Td><Td className="text-xs text-slate-500">{c.checked_at ?? "—"}</Td>
                <Td>{can.analyst && <form action={saveCitation}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="citation" value={c.id} /><button name="delete" value="1" className="text-xs text-red-300">✕</button></form>}</Td>
              </tr>
            );
          })}
        </Table>
      ) : <Empty>No directory listings recorded. Add the listings you have (e.g. Google Business Profile, Apple Business Connect, Bing Places, industry and city directories) with the name, address and phone exactly as they appear there; mismatches are highlighted.</Empty>}
      {can.analyst && (
        <details className="text-sm"><summary className="cursor-pointer text-cyan">+ Add directory listing</summary>
          <form action={saveCitation} className="mt-2 grid max-w-3xl gap-2 sm:grid-cols-3">
            <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} />
            <Field label="Directory"><input name="directory" required className={inputClass} placeholder="Bing Places" /></Field>
            <Field label="Listing URL"><input name="listing_url" className={inputClass} /></Field>
            <Field label="Location"><select name="location_id" className={inputClass}><option value="">Main business</option>{locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
            <Field label="Name as listed"><input name="listed_name" className={inputClass} /></Field>
            <Field label="Address as listed"><input name="listed_address" className={inputClass} /></Field>
            <Field label="Phone as listed"><input name="listed_phone" className={inputClass} /></Field>
            <Field label="Status"><select name="status" className={inputClass}><option value="listed">Listed</option><option value="not_listed">Not listed yet</option><option value="planned">Planned</option></select></Field>
            <div className="sm:col-span-3"><SubmitButton>Save listing</SubmitButton></div>
          </form>
        </details>
      )}
      <p className="text-xs text-slate-500">For relevant directories to add, use &quot;Find opportunities&quot; in Backlinks (it suggests directories for your country and industry). Listing details are entered by your team; directories are not scraped.</p>

      <SectionTitle>Local keywords</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <p className="mb-2 font-semibold">In your keyword list ({localKw.length})</p>
          {localKw.length ? <ul className="space-y-1 text-sm">{localKw.slice(0, 20).map((k) => <li key={k}>{k}</li>)}</ul> : <p className="text-sm text-slate-500">No keywords mention your places yet. Use &quot;AI keyword ideas&quot; in Keywords; it uses your target locations.</p>}
        </Card>
        <Card>
          <p className="mb-2 font-semibold">Local searches you appear for (Search Console)</p>
          {!gsc ? <p className="text-sm text-slate-500">Connect Search Console to see real local queries.</p> : localQueries.length ? (
            <ul className="space-y-1 text-sm">{localQueries.map((q) => <li key={q.keys[0]} className="flex justify-between gap-2"><span>{q.keys[0]}</span><span className="text-slate-400">pos {q.position.toFixed(1)} · {fmtNum(q.impressions)} impr.</span></li>)}</ul>
          ) : <p className="text-sm text-slate-500">No queries mentioning your places or &quot;near me&quot; in the last 28 days.</p>}
        </Card>
      </div>

      <SectionTitle>Local competitors</SectionTitle>
      {localComps.length ? (
        <Table head={["Competitor", "LocalBusiness schema", "Phone on homepage", "Sections"]}>
          {localComps.map((c) => <tr key={c.name}><Td>{c.name}</Td><Td>{c.o.local_business_schema ? "Yes" : "No"}</Td><Td>{c.o.phone_on_page ? "Yes" : "No"}</Td><Td className="text-xs">{c.o.sections.slice(0, 4).map((x) => x.path).join(", ")}</Td></tr>)}
        </Table>
      ) : <Empty>Analyze local competitors in the Competitors tab to compare their local signals here. Map-pack rankings need a rank-tracking provider and are not guessed.</Empty>}

      <SectionTitle>{AGENT_LABELS.local} findings</SectionTitle>
      {audit ? <Issues issues={issues} /> : <Empty>Run an SEO audit to check local schema, NAP and location pages on the website.</Empty>}
    </div>
  );
}

function LocationForm({ site, l }: { site: TabProps["ctx"]["site"]; l: Record<string, unknown> | null }) {
  const v = (k: string) => (Array.isArray(l?.[k]) ? (l![k] as string[]).join(", ") : ((l?.[k] as string | null) ?? ""));
  return (
    <form action={saveLocation} className="mt-2 grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="website" value={site.id} /><input type="hidden" name="org" value={site.org_id} />
      {l && <input type="hidden" name="location" value={String(l.id)} />}
      <Field label="Name"><input name="name" required defaultValue={v("name")} className={inputClass} placeholder="Doha branch" /></Field>
      <Field label="Phone"><input name="phone" defaultValue={v("phone")} className={inputClass} /></Field>
      <Field label="Street address"><input name="address" defaultValue={v("address")} className={inputClass} /></Field>
      <Field label="City"><input name="city" defaultValue={v("city")} className={inputClass} /></Field>
      <Field label="Region"><input name="region" defaultValue={v("region")} className={inputClass} /></Field>
      <Field label="Country"><input name="country" defaultValue={v("country") || (site.country ?? "")} className={inputClass} /></Field>
      <Field label="Service areas" hint="Comma separated"><input name="service_areas" defaultValue={v("service_areas")} className={inputClass} /></Field>
      <Field label="Landing page" hint="URL or path"><input name="landing_page_url" defaultValue={v("landing_page_url")} className={inputClass} placeholder="/locations/doha" /></Field>
      <Field label="Business Profile link"><input name="gbp_url" defaultValue={v("gbp_url")} className={inputClass} placeholder="https://maps.app.goo.gl/…" /></Field>
      <div className="flex gap-2 sm:col-span-2"><SubmitButton>Save location</SubmitButton>{l && <button name="delete" value="1" className="text-sm text-red-300">Delete</button>}</div>
    </form>
  );
}

export async function InternationalTab({ ctx }: TabProps) {
  const { site, supabase } = ctx;
  const { audit, issues } = await issuesFor(ctx, "international");
  const { data: pages } = audit ? await supabase.from("seo_pages").select("url, data").eq("audit_id", audit.id).limit(200) : { data: [] };
  const withHreflang = (pages ?? []).filter((p) => ((p.data as { hreflang?: unknown[] }).hreflang ?? []).length);
  const langs = (pages ?? []).reduce<Record<string, number>>((m, p) => { const l = (p.data as { lang?: string }).lang ?? "(none)"; m[l] = (m[l] ?? 0) + 1; return m; }, {});
  return (
    <div className="space-y-6">
      <Card>
        <p className="text-sm">Languages: <strong>{[site.primary_language, ...(site.secondary_languages ?? [])].join(", ")}</strong> · Target: {[site.country, ...(site.target_locations ?? [])].filter(Boolean).join(", ") || "—"}</p>
        {audit && <p className="mt-1 text-sm text-slate-400">html lang on crawled pages: {Object.entries(langs).map(([l, n]) => `${l} (${n})`).join(", ")} · pages with hreflang: {withHreflang.length}</p>}
      </Card>
      <SectionTitle>hreflang audit</SectionTitle>
      {audit ? <Issues issues={issues} /> : <Empty>Run an SEO audit first.</Empty>}
      {withHreflang.length > 0 && (
        <Table head={["Page", "hreflang alternates"]}>
          {withHreflang.slice(0, 50).map((p) => <tr key={p.url}><Td className="max-w-xs break-all text-xs">{p.url}</Td><Td className="text-xs">{((p.data as { hreflang: { lang: string; href: string }[] }).hreflang).map((h) => `${h.lang} → ${h.href}`).join(" · ")}</Td></tr>)}
        </Table>
      )}
      <p className="text-sm text-slate-400">For language-specific keyword research and localized metadata, use Keywords (choose the language) or ask the AI Assistant in that language. English, Arabic, Urdu, Hindi and others are supported.</p>
    </div>
  );
}
