import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import { isGbpEnabled, isGoogleConfigured, googleAccessToken, listGa4Properties, listGbpLocations, listGscSites, type GbpLocation } from "@/lib/seo/google";
import { connectProvider, deleteWebsite, disconnectGoogle, disconnectProvider, selectGoogleProperty, updateWebsite } from "@/app/seo/actions";
import { PROVIDERS, type KeyProvider } from "@/lib/seo/providers";
import { RunButton } from "../run-button";
import { WebsiteFields } from "../website-fields";
import { Card, Field, IntegrationStatus, SectionTitle, SubmitButton, Table, Td, inputClass } from "../ui";

const KEY_PROVIDERS: KeyProvider[] = ["bing", "ahrefs", "semrush", "moz"];
const OPTION_FIELD: Partial<Record<KeyProvider, [string, string]>> = { bing: ["Site URL as verified in Bing (optional)", "https://www.example.com/"], semrush: ["Database (optional, default us)", "us, uk, ae, in…"] };

export async function SettingsTab({ ctx }: TabProps) {
  const { supabase, site, can } = ctx;
  const [{ data: ints }, { data: activity }] = await Promise.all([
    supabase.from("seo_integrations").select("*").eq("website_id", site.id),
    supabase.from("seo_activity_log").select("action, actor_id, detail, created_at").eq("website_id", site.id).order("created_at", { ascending: false }).limit(40),
  ]);
  const get = (p: string) => ints?.find((i) => i.provider === p);
  const google = get("google");
  let gscSites: { siteUrl: string; permissionLevel: string }[] = [];
  let gaProps: { property: string; displayName: string; account: string }[] = [];
  let listError: string | null = null;
  let gbpLocs: GbpLocation[] = [];
  const gbpNeeds = isGbpEnabled() && get("gbp")?.status !== "connected";
  if (google?.status === "connected" && (get("gsc")?.status !== "connected" || get("ga4")?.status !== "connected" || gbpNeeds)) {
    try {
      const token = await googleAccessToken(site.id);
      [gscSites, gaProps, gbpLocs] = await Promise.all([listGscSites(token).catch(() => []), listGa4Properties(token).catch(() => []), gbpNeeds ? listGbpLocations(token).catch(() => []) : Promise.resolve([])]);
    } catch (err) {
      listError = err instanceof Error ? err.message : "Could not list Google properties.";
    }
  }
  return (
    <div className="space-y-8">
      <section id="integrations">
        <SectionTitle>Integrations</SectionTitle>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between"><p className="font-semibold">Google (Search Console + Analytics 4)</p><IntegrationStatus status={google?.status} /></div>
            <p className="mt-1 text-sm text-slate-400">Read-only access through Google&apos;s official APIs. Tokens are encrypted and kept for this website only.{google?.account_email && <> Connected as {google.account_email}.</>}</p>
            {google?.last_error && <p className="mt-1 text-xs text-red-300">{google.last_error}</p>}
            {!isGoogleConfigured() && <p className="mt-2 text-xs text-amber-200">The server is missing GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET. See docs/SEO_MANAGER.md.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`/api/seo/google/connect?website=${site.id}`} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">{google?.status === "connected" ? "Reconnect Google" : "Connect Google"}</a>
              {google?.status === "connected" && <form action={disconnectGoogle}><input type="hidden" name="website" value={site.id} /><button className="rounded-lg border border-red-500/40 px-4 py-2 text-sm text-red-300">Disconnect</button></form>}
            </div>
            <div className="mt-4 space-y-3 text-sm">
              {(["gsc", "ga4"] as const).map((p) => {
                const i = get(p);
                const options = p === "gsc" ? gscSites.map((s) => ({ v: `${s.siteUrl}|${s.siteUrl} (${s.permissionLevel})`, l: `${s.siteUrl} (${s.permissionLevel})` })) : gaProps.map((g) => ({ v: `${g.property}|${g.displayName} (${g.account})`, l: `${g.displayName} · ${g.account} · ${g.property}` }));
                return (
                  <div key={p} className="rounded-lg border border-white/10 p-3">
                    <div className="flex items-center justify-between"><span>{p === "gsc" ? "Search Console property" : "GA4 property"}</span><IntegrationStatus status={i?.status} /></div>
                    <p className="text-xs text-slate-400">{i?.property_label ?? "None selected"}{i?.last_sync_at && ` · synced ${fmtDateTime(i.last_sync_at)}`}</p>
                    {i?.last_error && <p className="text-xs text-red-300">{i.last_error}</p>}
                    {options.length > 0 && (
                      <form action={selectGoogleProperty} className="mt-2 flex gap-2">
                        <input type="hidden" name="website" value={site.id} /><input type="hidden" name="provider" value={p} />
                        <select name="property" className={inputClass}>{options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
                        <button className="rounded-lg border border-white/15 px-3 text-sm">Use</button>
                      </form>
                    )}
                  </div>
                );
              })}
              {listError && <p className="text-xs text-red-300">{listError}</p>}
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between"><p className="font-semibold">Google PageSpeed Insights</p><IntegrationStatus status={get("psi")?.status} /></div>
            <p className="mt-1 text-sm text-slate-400">Official API; works without sign-in. Set GOOGLE_PAGESPEED_API_KEY on the server for a higher quota. Run it from the Technical SEO tab.</p>
            <div className="mt-4 flex items-center justify-between"><p className="font-semibold">Google Business Profile</p><IntegrationStatus status={get("gbp")?.status} /></div>
            {isGbpEnabled() ? (
              <>
                <p className="mt-1 text-sm text-slate-400">Read-only: views on Search and Maps, website clicks, calls, direction requests, messages, bookings and reviews, shown on the Local SEO tab. {get("gbp")?.property_label ? <>Location: {get("gbp")!.property_label}.</> : "Reconnect Google to grant Business Profile access, then pick the location."}</p>
                {get("gbp")?.last_error && <p className="text-xs text-red-300">{get("gbp")!.last_error}</p>}
                {gbpLocs.length > 0 && (
                  <form action={selectGoogleProperty} className="mt-2 flex gap-2">
                    <input type="hidden" name="website" value={site.id} /><input type="hidden" name="provider" value="gbp" />
                    <select name="property" className={inputClass}>{gbpLocs.map((l) => <option key={l.name} value={`${l.account}~${l.name}|${l.title}${l.address ? ` (${l.address})` : ""}`}>{l.title}{l.address ? ` · ${l.address}` : ""}</option>)}</select>
                    <button className="rounded-lg border border-white/15 px-3 text-sm">Use</button>
                  </form>
                )}
              </>
            ) : <p className="mt-1 text-sm text-slate-400">NOT CONNECTED. Google must first approve Business Profile API access for your Cloud project (request it in Google&apos;s Business Profile API contact form). After approval, set GOOGLE_GBP_ENABLED=true and reconnect Google. Nothing is simulated until then.</p>}
          </Card>
        </div>
        <h3 className="mb-3 mt-6 font-semibold">Other SEO data sources</h3>
        <p className="mb-3 text-sm text-slate-400">Each source uses its official API with your own account and key; none of them is free by default, and their numbers are estimates labeled with the source and date. Keys are encrypted on the server for this website only and are never sent to the browser.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {KEY_PROVIDERS.map((p) => {
            const i = get(p);
            const info = PROVIDERS[p];
            const opt = OPTION_FIELD[p];
            return (
              <Card key={p}>
                <div className="flex items-center justify-between"><p className="font-semibold">{info.name}</p><IntegrationStatus status={i?.status} /></div>
                <p className="mt-1 text-xs text-slate-400"><strong>Data:</strong> {info.data}.</p>
                <p className="mt-1 text-xs text-slate-500"><strong>Access:</strong> {info.access} <a href={info.docs} target="_blank" rel="noopener noreferrer" className="text-cyan">Docs</a></p>
                {i?.last_sync_at && <p className="mt-1 text-xs text-slate-400">Last refresh {fmtDateTime(i.last_sync_at)}{i.property_label ? ` · ${i.property_label}` : ""}</p>}
                {i?.last_error && <p className="mt-1 text-xs text-red-300">{i.last_error}</p>}
                {can.manage && (i?.status === "connected" || i?.status === "error" ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <RunButton websiteId={site.id} job="provider_sync" label="Refresh now" busyLabel="Refreshing…" variant="ghost" />
                    <form action={disconnectProvider}><input type="hidden" name="website" value={site.id} /><input type="hidden" name="provider" value={p} /><button className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300">Disconnect</button></form>
                  </div>
                ) : (
                  <form action={connectProvider} className="mt-3 space-y-2">
                    <input type="hidden" name="website" value={site.id} /><input type="hidden" name="provider" value={p} />
                    <Field label={info.keyHint}><input name="api_key" type="password" autoComplete="off" required className={inputClass} /></Field>
                    {opt && <Field label={opt[0]}><input name="option" placeholder={opt[1]} className={inputClass} /></Field>}
                    <SubmitButton>Save and test</SubmitButton>
                  </form>
                ))}
              </Card>
            );
          })}
          <Card>
            <div className="flex items-center justify-between"><p className="font-semibold">{PROVIDERS.screaming_frog.name}</p><IntegrationStatus status={get("screaming_frog")?.status} /></div>
            <p className="mt-1 text-xs text-slate-400"><strong>Data:</strong> {PROVIDERS.screaming_frog.data}.</p>
            <p className="mt-1 text-xs text-slate-500"><strong>Access:</strong> {PROVIDERS.screaming_frog.access} Upload on the Technical SEO tab.</p>
            {get("screaming_frog")?.property_label && <p className="mt-1 text-xs text-slate-400">{get("screaming_frog")!.property_label}</p>}
          </Card>
          <Card>
            <div className="flex items-center justify-between"><p className="font-semibold">CMS / website API</p><IntegrationStatus status={get("cms")?.status} /></div>
            <p className="mt-1 text-xs text-slate-400">WordPress REST, Shopify Admin API or a custom endpoint, to apply approved changes. Until one is connected, approved changes are exported for your developer to apply.</p>
          </Card>
        </div>
      </section>

      <section>
        <SectionTitle>Website details</SectionTitle>
        <form action={updateWebsite} className="space-y-4">
          <input type="hidden" name="website" value={site.id} />
          <WebsiteFields w={site} />
          <p className="text-xs text-slate-500">Detected technology: {(site.detected_technology as string[]).join(", ") || "not detected yet"}. Changing the URL requires verifying ownership again.</p>
          <SubmitButton>Save website</SubmitButton>
        </form>
      </section>

      <section>
        <SectionTitle>Change history (activity log)</SectionTitle>
        <Table head={["When", "Action", "Details"]}>
          {(activity ?? []).map((a, i) => <tr key={i}><Td className="text-xs">{fmtDateTime(a.created_at)}</Td><Td className="text-xs">{a.action.replace("seo_", "").replace(".", " · ")}{a.actor_id ? "" : " (system)"}</Td><Td className="text-xs text-slate-400">{[(a.detail as { title?: string }).title, (a.detail as { status?: string }).status, ((a.detail as { fields?: string[] }).fields ?? []).join(", ")].filter(Boolean).join(" · ")}</Td></tr>)}
        </Table>
      </section>

      {can.owner && (
        <section>
          <SectionTitle>Delete website</SectionTitle>
          <Card className="border-red-500/30">
            <p className="mb-3 text-sm text-slate-400">Deletes this website and all its audits, keywords, reports and Google tokens (Google access is revoked). This cannot be undone.</p>
            <form action={deleteWebsite} className="flex flex-wrap gap-2">
              <input type="hidden" name="website" value={site.id} />
              <Field label={`Type "${site.name}" to confirm`}><input name="confirm" className={inputClass} /></Field>
              <div className="self-end"><SubmitButton variant="danger">Delete website</SubmitButton></div>
            </form>
          </Card>
        </section>
      )}
    </div>
  );
}
