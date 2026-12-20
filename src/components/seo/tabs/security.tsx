import type { TabProps } from "@/lib/seo/tabs";
import { fmtDateTime } from "@/lib/seo/context";
import { SECURITY_CHECKLIST } from "@/lib/seo/security";
import { saveChecklist, updateAlert } from "@/app/seo/actions";
import { RunButton } from "../run-button";
import { Card, Empty, PriorityBadge, SectionTitle, Stat, SubmitButton, Table, Td } from "../ui";

export async function SecurityTab({ ctx, sp }: TabProps) {
  const { supabase, site, can } = ctx;
  const show = sp.show === "all" ? "all" : "open";
  let q = supabase.from("seo_security_alerts").select("*").eq("website_id", site.id).order("created_at", { ascending: false }).limit(300);
  if (show === "open") q = q.eq("status", "open");
  const [{ data: alerts }, { data: audits }, { data: settings }] = await Promise.all([
    q,
    supabase.from("seo_security_audits").select("*").eq("website_id", site.id).order("started_at", { ascending: false }).limit(15),
    supabase.from("seo_website_settings").select("security_checklist").eq("website_id", site.id).single(),
  ]);
  const latest = audits?.find((a) => a.status === "completed");
  const summary = (latest?.summary ?? {}) as { tls?: { validTo: string | null; daysLeft: number | null; issuer: string | null; protocol: string | null }; thirdPartyScripts?: string[]; generator?: string | null; counts?: Record<string, number> };
  const order = ["critical", "high", "medium", "low"];
  const sorted = [...(alerts ?? [])].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const checklist = (settings?.security_checklist ?? {}) as Record<string, string>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-400">The Website Security Auditor is passive and non-destructive: it checks HTTPS and the certificate, security headers, cookies, public code for exposed keys, and a short list of files that must never be public. No login attempts, no attack payloads, and only on this verified website.</p>
        {can.manage && site.verified_at && <RunButton websiteId={site.id} job="security_audit" label="Run security audit" busyLabel="Checking…" />}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Security score" value={latest ? `${latest.score}/100` : "—"} hint={latest ? fmtDateTime(latest.finished_at) : "Not run yet"} />
        <Stat label="Open alerts" value={(alerts ?? []).filter((a) => a.status === "open").length} hint={summary.counts ? `critical ${summary.counts.critical ?? 0} · high ${summary.counts.high ?? 0}` : undefined} />
        <Stat label="TLS certificate" value={summary.tls?.daysLeft !== undefined && summary.tls?.daysLeft !== null ? `${summary.tls.daysLeft} days` : "—"} hint={summary.tls?.validTo ? `Expires ${summary.tls.validTo.slice(0, 10)} · ${summary.tls.issuer ?? ""}` : undefined} />
        <Stat label="Third-party script hosts" value={summary.thirdPartyScripts?.length ?? "—"} hint={summary.thirdPartyScripts?.slice(0, 3).join(", ")} />
      </div>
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
      <p className="text-xs text-slate-500">Planned: dependency and secret scanning of authorized GitHub repositories, login-activity monitoring from CMS logs, file-change monitoring. Not available in this version.</p>
    </div>
  );
}
