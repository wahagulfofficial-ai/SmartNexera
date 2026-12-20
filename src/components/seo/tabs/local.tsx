import type { TabProps } from "@/lib/seo/tabs";
import { AGENT_LABELS } from "@/lib/seo/types";
import { Card, Empty, PriorityBadge, SectionTitle, Table, Td } from "../ui";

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
  const { site, supabase } = ctx;
  const { audit, issues } = await issuesFor(ctx, "local");
  const { data: gbp } = await supabase.from("seo_integrations").select("status").eq("website_id", site.id).eq("provider", "gbp").maybeSingle();
  if (!site.is_local_business) return <Empty>Local SEO is off for this website. Turn on &quot;Serves customers at a physical location&quot; in Settings to enable Local SEO checks.</Empty>;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Business details (NAP)</h2>
          <dl className="space-y-1 text-sm"><div><dt className="inline text-slate-500">Name: </dt><dd className="inline">{site.business_name ?? "—"}</dd></div><div><dt className="inline text-slate-500">Address: </dt><dd className="inline">{site.address ?? "—"}</dd></div><div><dt className="inline text-slate-500">Phone: </dt><dd className="inline">{site.contact_phone ?? "—"}</dd></div><div><dt className="inline text-slate-500">Service areas: </dt><dd className="inline">{[site.country, ...(site.target_locations ?? [])].filter(Boolean).join(", ") || "—"}</dd></div></dl>
          <p className="mt-2 text-xs text-slate-500">Use exactly the same name, address and phone on the website, Google Business Profile and directories.</p>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Google Business Profile: {gbp?.status === "connected" ? "Connected" : "NOT CONNECTED"}</h2>
          <p className="text-sm text-slate-400">The Business Profile APIs need Google&apos;s approval for each project (application form in Google Cloud). Once approved, profile performance, reviews trends and posts can be connected. Until then, nothing here is simulated. Never create fake reviews.</p>
          {site.gbp_profile_url ? (
            <p className="mt-2 text-sm">Profile link: <a href={site.gbp_profile_url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">{site.gbp_profile_url}</a></p>
          ) : (
            <p className="mt-2 text-xs text-slate-500">Add your profile link in Settings so the team can find it.</p>
          )}
        </Card>
      </div>
      <SectionTitle>{AGENT_LABELS.local} findings</SectionTitle>
      {audit ? <Issues issues={issues} /> : <Empty>Run an SEO audit to check local schema and NAP on the website.</Empty>}
      <p className="text-sm text-slate-400">Ask the AI Assistant for local keyword ideas, location page plans and directory recommendations for {[site.country, ...(site.target_locations ?? [])].filter(Boolean).join(", ") || "your area"}.</p>
    </div>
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
