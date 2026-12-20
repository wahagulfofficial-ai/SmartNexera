import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import { remediationPlan, SECURITY_CHECKLIST, type Component } from "@/lib/seo/security";
import type { RepoSummary } from "@/lib/seo/repo-security";
import { connectRepo, disconnectRepo, saveChecklist, updateAlert } from "@/app/seo/actions";
import { RunButton } from "../run-button";
import { Card, Empty, Field, IntegrationStatus, PriorityBadge, SectionTitle, Source, Stat, SubmitButton, Table, Td, inputClass } from "../ui";

/** The platform's own protection rules (section 7) and how each one is enforced. */
const PROTECTION_RULES: [string, string][] = [
  ["No passwords or API keys in frontend code", "Keys and tokens are only read on the server; the browser never receives them. The auditor also flags keys found in your website's public code."],
  ["Encrypted secret storage", "Google tokens and provider/GitHub keys are encrypted with AES-256-GCM (SEO_ENCRYPTION_KEY) in a table browsers cannot read."],
  ["Environment variables for sensitive configuration", "All platform secrets come from server environment variables; only NEXT_PUBLIC_ values reach the browser."],
  ["Least-privilege access", "Read-only Google scopes by default; GitHub tokens only need read access to alerts; roles limit what each person can do."],
  ["Credentials isolated per website", "Every token and key is stored for one website only and deleted with it."],
  ["Secure authentication", "Supabase Auth sessions with secure cookies; every action re-checks the user's permission in the database."],
  ["MFA where possible", "Authenticator-app MFA for every account (Account page)."],
  ["Role-based access control", "Owner, SEO Manager, SEO Executive, Content Editor and Client roles, enforced by Row Level Security per website."],
  ["Audit logs", "Every change is logged with who and when; approvals keep the full decision record."],
  ["Encryption in transit and at rest", "HTTPS everywhere; database encryption at rest by the hosting provider, plus application-level encryption for credentials."],
  ["Regular backup recommendations", "The owner checklist tracks tested backups; critical findings always start the remediation plan with a backup."],
  ["Safe dependency management", "Repository Dependabot alerts and front-end library checks (OSV.dev) are monitored; updates are recommended for staging first, never applied automatically."],
];

export async function SecurityTab({ ctx, sp }: TabProps) {
  const { supabase, site, can } = ctx;
  const show = sp.show === "all" ? "all" : "open";
  let q = supabase.from("seo_security_alerts").select("*").eq("website_id", site.id).order("created_at", { ascending: false }).limit(300);
  if (show === "open") q = q.eq("status", "open");
  const [{ data: alerts }, { data: audits }, { data: settings }, { data: repoInt }, { data: repoSnap }, { data: members }, { data: access }] = await Promise.all([
    q,
    supabase.from("seo_security_audits").select("*").eq("website_id", site.id).order("started_at", { ascending: false }).limit(15),
    supabase.from("seo_website_settings").select("security_checklist").eq("website_id", site.id).single(),
    supabase.from("seo_integrations").select("status, property_id, last_sync_at, last_error").eq("website_id", site.id).eq("provider", "github").maybeSingle(),
    supabase.from("seo_provider_snapshots").select("data, fetched_at").eq("website_id", site.id).eq("provider", "github").order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("seo_members").select("id, role, status, full_name, email").eq("org_id", site.org_id),
    supabase.from("seo_website_access").select("member_id").eq("website_id", site.id),
  ]);
  const withAccess = (members ?? []).filter((m) => m.status === "active" && (m.role === "owner" || (access ?? []).some((a) => a.member_id === m.id)));
  const admins = withAccess.filter((m) => m.role === "owner" || m.role === "seo_manager");
  const repo = repoSnap?.data as RepoSummary | undefined;
  const openAlerts = (alerts ?? []).filter((a) => a.status === "open");
  const plan = remediationPlan(openAlerts.filter((a) => a.severity === "critical" || a.severity === "high"));
  const latest = audits?.find((a) => a.status === "completed");
  const summary = (latest?.summary ?? {}) as { tls?: { validTo: string | null; daysLeft: number | null; issuer: string | null; protocol: string | null }; thirdPartyScripts?: string[]; generator?: string | null; counts?: Record<string, number>; components?: Component[] };
  const order = ["critical", "high", "medium", "low"];
  const sorted = [...(alerts ?? [])].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const checklist = (settings?.security_checklist ?? {}) as Record<string, string>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-400">The Website Security Auditor is passive and non-destructive: it checks HTTPS and the certificate, security headers, cookies, public code for exposed keys, credentials and secret-looking variables, outdated CMS, plugins and vulnerable libraries, suspicious scripts and redirects, public database tools, signs of weak login protection, and files that must never be public. It only sends the same read-only requests a browser would: no login attempts, no attack payloads, no exploits, and only on this verified website. It never changes anything on the website.</p>
        {can.manage && site.verified_at && <RunButton websiteId={site.id} job="security_audit" label="Run security audit" busyLabel="Checking…" />}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Security score" value={latest ? `${latest.score}/100` : "—"} hint={latest ? fmtDateTime(latest.finished_at) : "Not run yet"} />
        <Stat label="Open alerts" value={(alerts ?? []).filter((a) => a.status === "open").length} hint={summary.counts ? `critical ${summary.counts.critical ?? 0} · high ${summary.counts.high ?? 0}` : undefined} />
        <Stat label="TLS certificate" value={summary.tls?.daysLeft !== undefined && summary.tls?.daysLeft !== null ? `${summary.tls.daysLeft} days` : "—"} hint={summary.tls?.validTo ? `Expires ${summary.tls.validTo.slice(0, 10)} · ${summary.tls.issuer ?? ""}` : undefined} />
        <Stat label="Third-party script hosts" value={summary.thirdPartyScripts?.length ?? "—"} hint={summary.thirdPartyScripts?.slice(0, 3).join(", ")} />
      </div>
      {plan.length > 0 && (
        <Card className="border-red-500/30">
          <p className="mb-2 font-semibold">Safe remediation plan (critical and high first)</p>
          <ol className="space-y-1 text-sm text-slate-300">{plan.map((p) => <li key={p}>{p}</li>)}</ol>
          <p className="mt-2 text-xs text-slate-500">Nothing is changed automatically. Apply each step on staging first where possible, then production, and mark the alert resolved; the next audit confirms it.</p>
        </Card>
      )}
      <SectionTitle action={<a href={`?show=${show === "open" ? "all" : "open"}`} className="text-sm text-cyan">{show === "open" ? "Show resolved too" : "Open only"}</a>}>Alerts and remediation</SectionTitle>
      {!sorted.length ? <Empty>{latest ? "No open alerts." : "Run the first security audit."}</Empty> : (
        <div className="space-y-2">
          {sorted.map((a) => (
            <details key={a.id} className={`rounded-xl border p-3 text-sm ${a.severity === "critical" && a.status === "open" ? "border-red-500/40 bg-red-500/5" : "border-white/10 bg-white/[0.03]"}`} open={a.severity === "critical" && a.status === "open"}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-2"><PriorityBadge p={a.severity} /><span className="font-medium">{a.title}</span><span className="text-xs text-slate-500">{a.component} · {a.status} · {fmtDateTime(a.created_at)}</span></summary>
              <div className="mt-2 space-y-1 text-slate-300">
                <p><span className="text-slate-500">Evidence: </span>{a.evidence}</p>
                <p><span className="text-slate-500">Safe remediation: </span>{a.remediation}</p>
                {can.manage && (
                  <form action={updateAlert} className="flex gap-2 pt-1">
                    <input type="hidden" name="website" value={site.id} /><input type="hidden" name="alert" value={a.id} />
                    {a.status === "open" ? <><button name="status" value="resolved" className="rounded border border-emerald-500/40 px-2 py-1 text-xs text-emerald-300">Mark resolved</button><button name="status" value="accepted" className="rounded border border-white/15 px-2 py-1 text-xs">Accept risk</button></> : <button name="status" value="open" className="rounded border border-white/15 px-2 py-1 text-xs">Reopen</button>}
                  </form>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      <SectionTitle>Detected components</SectionTitle>
      {summary.components?.length ? (
        <Table head={["Component", "Version", "Type", "Seen in"]}>{summary.components.map((c) => <tr key={`${c.ecosystem}${c.name}`}><Td>{c.name}</Td><Td>{c.version}</Td><Td className="text-xs">{c.ecosystem.replace("-", " ")}</Td><Td className="text-xs text-slate-400">{c.source}</Td></tr>)}</Table>
      ) : <Empty>No CMS, plugin or library versions are visible in the public homepage (that is good practice).</Empty>}
      <p className="text-xs text-slate-500">Versions are checked against WordPress.org and the OSV.dev vulnerability database during full audits.</p>

      <SectionTitle>Code repository (secrets and dependency alerts)</SectionTitle>
      <Card>
        <div className="flex items-center justify-between"><p className="font-semibold">GitHub repository{repoInt?.property_id ? `: ${repoInt.property_id}` : ""}</p><IntegrationStatus status={repoInt?.status} /></div>
        {repoInt?.last_error && <p className="mt-1 text-xs text-red-300">{repoInt.last_error}</p>}
        {repo ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2 text-sm">
            <div><p className="text-slate-400">Secret scanning</p><p className="text-lg font-semibold">{repo.secrets ? `${repo.secrets.open} open alert(s)` : "Not available"}</p>{repo.secrets?.types.length ? <p className="text-xs text-red-300">{repo.secrets.types.join(", ")}</p> : null}{!repo.secrets && <p className="text-xs text-slate-500">Enable secret scanning in the repository settings, or give the token the &quot;Secret scanning alerts: read&quot; permission.</p>}</div>
            <div><p className="text-slate-400">Dependabot</p><p className="text-lg font-semibold">{repo.dependencies ? `${repo.dependencies.open} open alert(s)` : "Not available"}</p>{repo.dependencies && <p className="text-xs text-slate-400">critical {repo.dependencies.bySeverity.critical} · high {repo.dependencies.bySeverity.high} · medium {repo.dependencies.bySeverity.medium} · low {repo.dependencies.bySeverity.low}</p>}{!repo.dependencies && <p className="text-xs text-slate-500">Enable Dependabot alerts, or give the token the &quot;Dependabot alerts: read&quot; permission.</p>}</div>
            <div className="md:col-span-2"><Source>GitHub REST API · checked daily · {fmtDateTime(repoSnap!.fetched_at)}</Source></div>
          </div>
        ) : null}
        {can.manage && (repoInt?.status === "connected" || repoInt?.status === "error" ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <RunButton websiteId={site.id} job="repo_security" label="Check now" busyLabel="Checking…" variant="ghost" />
            <form action={disconnectRepo}><input type="hidden" name="website" value={site.id} /><button className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300">Disconnect</button></form>
          </div>
        ) : (
          <form action={connectRepo} className="mt-3 grid gap-3 md:grid-cols-3">
            <input type="hidden" name="website" value={site.id} />
            <Field label="Repository (owner/name)"><input name="repo" required placeholder="acme/website" className={inputClass} /></Field>
            <Field label="Fine-grained token (read-only)" hint="Permissions: Metadata, Secret scanning alerts, Dependabot alerts (read)"><input name="token" type="password" autoComplete="off" required className={inputClass} /></Field>
            <div className="self-end"><SubmitButton>Connect repository</SubmitButton></div>
          </form>
        ))}
        <p className="mt-2 text-xs text-slate-500">Only connect a repository you own or are authorized to manage. The token is encrypted for this website only; the platform reads alerts and never changes the repository.</p>
      </Card>

      <SectionTitle>Monitoring coverage</SectionTitle>
      <Table head={["What is monitored", "How", "Status"]}>
        {[
          ["Website availability", "Daily request to the homepage; email for critical alerts", "Active"],
          ["Unexpected changes", "Daily: new third-party script sources, removed security headers, changed form destinations, CMS version, robots.txt, own script files", latest ? "Active" : "After the first audit"],
          ["SSL expiry", "Daily certificate check (alerts at 30 and 14 days)", site.url.startsWith("https") ? "Active" : "No HTTPS"],
          ["Exposed secrets in the repository", "GitHub secret scanning alerts, daily", repoInt?.status === "connected" ? "Active" : "NOT CONNECTED"],
          ["Dependency vulnerability alerts", "GitHub Dependabot alerts daily; front-end libraries against OSV.dev monthly", repoInt?.status === "connected" ? "Active" : "Front-end libraries only"],
          ["Unexpected file changes", "Public files only (scripts, robots.txt, forms). Server file integrity needs hosting or CMS access", "Partial"],
          ["Suspicious login activity", "Needs login logs from your CMS or hosting (not available to an external auditor)", "NOT CONNECTED"],
          ["Security misconfiguration", "Headers, cookies, TLS, public files, directory listing, database tools", latest ? "Active" : "After the first audit"],
        ].map(([a, b, c]) => <tr key={a}><Td className="font-medium">{a}</Td><Td className="text-xs text-slate-400">{b}</Td><Td className={`text-xs ${c === "Active" ? "text-emerald-300" : c === "NOT CONNECTED" ? "text-slate-400" : "text-amber-200"}`}>{c}</Td></tr>)}
      </Table>

      <SectionTitle>Access review (this platform)</SectionTitle>
      <Card>
        <p className="text-sm">{withAccess.length} people can see {site.name}; {admins.length} can change settings and approve changes.</p>
        <ul className="mt-2 space-y-0.5 text-xs text-slate-400">{withAccess.map((m) => <li key={m.id}>{m.full_name || m.email} · {m.role.replace("_", " ")}</li>)}</ul>
        {admins.length > 3 && <p className="mt-2 text-xs text-amber-200">{admins.length} people have manager-level rights. Apply least privilege: give SEO Executive or Content Editor roles where full control is not needed.</p>}
        <p className="mt-2 text-xs text-slate-500">Review user permissions on your CMS and hosting too (owner checklist below).</p>
      </Card>

      <SectionTitle>Owner checklist (things no external scan can see)</SectionTitle>
      <Card>
        <form action={saveChecklist} className="space-y-2">
          <input type="hidden" name="website" value={site.id} />
          {SECURITY_CHECKLIST.map((c) => (
            <div key={c.key} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 py-1.5 text-sm">
              <div><p>{c.label}</p><p className="text-xs text-slate-500">{c.help}</p></div>
              <select name={c.key} defaultValue={checklist[c.key] ?? "unknown"} disabled={!can.manage} className="rounded border border-white/10 bg-navy px-2 py-1 text-xs">
                <option value="unknown">Not checked</option><option value="done">Done</option><option value="partial">Partly</option><option value="not_done">Not done</option>
              </select>
            </div>
          ))}
          {can.manage && <SubmitButton>Save checklist</SubmitButton>}
        </form>
      </Card>
      <SectionTitle>Monitoring history</SectionTitle>
      <Table head={["Date", "Type", "Status", "Score", "Findings"]}>
        {(audits ?? []).map((a) => <tr key={a.id}><Td>{fmtDateTime(a.started_at)}</Td><Td>{a.trigger}{(a.summary as { quick?: boolean })?.quick ? " (quick)" : ""}</Td><Td className={a.status === "failed" ? "text-red-300" : ""}>{a.status}{a.error ? `: ${a.error}` : ""}</Td><Td>{a.score ?? "—"}</Td><Td>{(a.summary as { findings?: number })?.findings ?? "—"}</Td></tr>)}
      </Table>
      <SectionTitle>Protection rules applied by the platform</SectionTitle>
      <Table head={["Rule", "How it is enforced"]}>{PROTECTION_RULES.map(([r, h], i) => <tr key={r}><Td className="font-medium">{i + 1}. {r}</Td><Td className="text-xs text-slate-400">{h}</Td></tr>)}</Table>
    </div>
  );
}
