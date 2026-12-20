import type { SupabaseClient } from "@supabase/supabase-js";
import { decideApproval, sitemapApproval } from "@/app/seo/actions";
import { fmtDateTime } from "@/lib/seo/context";
import { isSitemapSubmitEnabled } from "@/lib/seo/google";
import { Empty, PriorityBadge, Table, Td, inputClass } from "./ui";

export type ApprovalRow = {
  id: string; website_id: string; title: string; change_type: string; risk: string; agent: string | null; target_url: string | null;
  before_value: string | null; after_value: string | null; reason: string | null; evidence: string | null; status: string; auto_approved: boolean;
  requested_by: string | null; decided_by: string | null; decided_at: string | null; decision_note: string | null;
  applied_by: string | null; applied_at: string | null; applied_via: string | null;
  rolled_back_by: string | null; rolled_back_at: string | null; rollback_note: string | null; created_at: string;
};

export type People = Record<string, string>;

/** Names of the organization's members (and former members) by user id, for approval records. */
export async function loadPeople(supabase: SupabaseClient, orgIds: string[]): Promise<People> {
  if (!orgIds.length) return {};
  const { data } = await supabase.from("seo_members").select("user_id, full_name, email").in("org_id", orgIds);
  return Object.fromEntries((data ?? []).map((m) => [m.user_id, m.full_name || m.email || "Team member"]));
}

const who = (people: People, id: string | null, fallback: string) => (id ? people[id] ?? "Former member" : fallback);

/** Requested → decided → applied → rolled back, each with the person and time. */
function Trail({ a, people }: { a: ApprovalRow; people: People }) {
  const steps: string[] = [`Requested by ${who(people, a.requested_by, a.agent ? `AI (${a.agent})` : "the platform")} · ${fmtDateTime(a.created_at)}`];
  if (a.decided_at) steps.push(a.auto_approved ? `Auto-approved (controlled automation, low-risk type allowed by the owner) · ${fmtDateTime(a.decided_at)}` : `${a.status === "rejected" ? "Rejected" : "Approved"} by ${who(people, a.decided_by, "—")} · ${fmtDateTime(a.decided_at)}${a.decision_note ? ` · “${a.decision_note}”` : ""}`);
  if (a.applied_at) steps.push(`Applied ${a.applied_via === "search_console" ? "to Google Search Console by the platform, confirmed" : "on the website, recorded"} by ${who(people, a.applied_by, "—")} · ${fmtDateTime(a.applied_at)}`);
  if (a.rolled_back_at) steps.push(`Rolled back by ${who(people, a.rolled_back_by, "—")} · ${fmtDateTime(a.rolled_back_at)}${a.rollback_note ? ` · “${a.rollback_note}”` : ""}`);
  return <ol className="mt-3 space-y-0.5 border-s border-white/10 ps-3 text-xs text-slate-400">{steps.map((s) => <li key={s}>{s}</li>)}</ol>;
}

/** Approval cards with before/after comparison, the approval record and decision buttons. The database checks who may decide. */
export function ApprovalList({ rows, siteNames, back, people = {} }: { rows: ApprovalRow[]; siteNames?: Record<string, string>; back: string; people?: People }) {
  if (!rows.length) return <Empty>Nothing here.</Empty>;
  const canSubmitSitemaps = isSitemapSubmitEnabled();
  return (
    <div className="space-y-4">
      {rows.map((a) => (
        <div key={a.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold">{a.title}</p>
              <p className="text-xs text-slate-400">
                {siteNames?.[a.website_id] && <>{siteNames[a.website_id]} · </>}
                {a.change_type.replace(/_/g, " ")} · {a.agent ?? "Team"}
                {a.target_url && <> · <span className="break-all">{a.target_url}</span></>}
              </p>
            </div>
            <span className="flex items-center gap-2"><PriorityBadge p={a.risk === "high" ? "high" : "low"} /><span className="text-xs text-slate-400">risk · {a.status.replace("_", " ")}</span></span>
          </div>
          {(a.before_value || a.after_value) && (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div><p className="mb-1 text-xs uppercase text-slate-500">Before</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-red-500/5 p-2 text-xs text-red-100">{a.before_value || "—"}</pre></div>
              <div><p className="mb-1 text-xs uppercase text-slate-500">After</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-emerald-500/5 p-2 text-xs text-emerald-100">{a.after_value || "—"}</pre></div>
            </div>
          )}
          {a.reason && <p className="mt-3 text-sm text-slate-300"><span className="text-slate-500">Why: </span>{a.reason}</p>}
          {a.evidence && <p className="mt-1 text-xs text-slate-500">Evidence: {a.evidence}</p>}
          {a.risk === "high" && a.status === "pending" && <p className="mt-2 text-xs text-amber-200">High-impact change: it can only be approved by a named person with manager rights, never automatically.</p>}
          <Trail a={a} people={people} />
          {["pending", "approved", "applied"].includes(a.status) && (
            <form action={decideApproval} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="approval" value={a.id} />
              <input type="hidden" name="back" value={back} />
              <input name="note" placeholder={a.status === "applied" ? "Reason for rollback" : "Note (optional)"} className={`${inputClass} max-w-xs`} />
              {a.status === "pending" && <>
                <button name="decision" value="approved" className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold hover:bg-emerald-500">Approve</button>
                <button name="decision" value="rejected" className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10">Reject</button>
              </>}
              {a.status === "approved" && <button name="decision" value="applied" className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold">Mark as applied on the website</button>}
              {a.status === "applied" && (a.applied_via !== "search_console" || !canSubmitSitemaps) && <button name="decision" value="rolled_back" className="rounded-lg border border-white/15 px-3 py-2 text-sm">Roll back (the “before” value was restored)</button>}
            </form>
          )}
          {a.change_type === "sitemap" && canSubmitSitemaps && (a.status === "approved" || (a.status === "applied" && a.applied_via === "search_console")) && (
            <form action={sitemapApproval} className="mt-2">
              <input type="hidden" name="approval" value={a.id} /><input type="hidden" name="back" value={back} />
              {a.status === "approved"
                ? <button name="action" value="submit" className="rounded-lg border border-cyan/40 px-3 py-2 text-sm text-cyan">Submit this sitemap to Google Search Console</button>
                : <button name="action" value="remove" className="rounded-lg border border-white/15 px-3 py-2 text-sm">Roll back: remove the sitemap from Search Console</button>}
            </form>
          )}
          {a.status === "applied" && a.applied_via !== "search_console" && <p className="mt-2 text-xs text-slate-500">Rollback: restore the “before” value shown above on the website (or in your CMS), then record it here.</p>}
        </div>
      ))}
    </div>
  );
}

/** Compact change history: every proposal with its outcome, people and times. */
export function ChangeHistory({ rows, people, siteNames }: { rows: ApprovalRow[]; people: People; siteNames?: Record<string, string> }) {
  if (!rows.length) return <Empty>No changes recorded yet.</Empty>;
  return (
    <Table head={["Requested", ...(siteNames ? ["Website"] : []), "Change", "Risk", "Status", "Decision", "Applied", "Rolled back"]}>
      {rows.map((a) => (
        <tr key={a.id}>
          <Td className="text-xs">{fmtDateTime(a.created_at)}<br /><span className="text-slate-500">{who(people, a.requested_by, a.agent ? "AI" : "platform")}</span></Td>
          {siteNames && <Td className="text-xs">{siteNames[a.website_id]}</Td>}
          <Td className="text-xs"><span className="font-medium">{a.title}</span><br /><span className="text-slate-500">{a.change_type.replace(/_/g, " ")}{a.target_url ? ` · ${a.target_url}` : ""}</span></Td>
          <Td className="text-xs">{a.risk}</Td>
          <Td className="text-xs capitalize">{a.status.replace("_", " ")}</Td>
          <Td className="text-xs">{a.decided_at ? <>{a.auto_approved ? "Auto (controlled mode)" : who(people, a.decided_by, "—")}<br /><span className="text-slate-500">{fmtDateTime(a.decided_at)}</span></> : "—"}</Td>
          <Td className="text-xs">{a.applied_at ? <>{who(people, a.applied_by, "—")}{a.applied_via === "search_console" ? " (Search Console)" : ""}<br /><span className="text-slate-500">{fmtDateTime(a.applied_at)}</span></> : "—"}</Td>
          <Td className="text-xs">{a.rolled_back_at ? <>{who(people, a.rolled_back_by, "—")}<br /><span className="text-slate-500">{fmtDateTime(a.rolled_back_at)}</span></> : "—"}</Td>
        </tr>
      ))}
    </Table>
  );
}
