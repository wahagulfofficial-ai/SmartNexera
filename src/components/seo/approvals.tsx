import { decideApproval } from "@/app/seo/actions";
import { fmtDateTime } from "@/lib/seo/context";
import { Empty, PriorityBadge, inputClass } from "./ui";

export type ApprovalRow = {
  id: string; website_id: string; title: string; change_type: string; risk: string; agent: string | null; target_url: string | null;
  before_value: string | null; after_value: string | null; reason: string | null; evidence: string | null; status: string; auto_approved: boolean;
  requested_by: string | null; decided_by: string | null; decided_at: string | null; decision_note: string | null; applied_at: string | null; created_at: string;
};

/** Approval cards with before/after comparison and decision buttons. The database checks who may decide. */
export function ApprovalList({ rows, siteNames, back }: { rows: ApprovalRow[]; siteNames?: Record<string, string>; back: string }) {
  if (!rows.length) return <Empty>Nothing here.</Empty>;
  return (
    <div className="space-y-4">
      {rows.map((a) => (
        <div key={a.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold">{a.title}</p>
              <p className="text-xs text-slate-400">
                {siteNames?.[a.website_id] && <>{siteNames[a.website_id]} · </>}
                {a.change_type.replace(/_/g, " ")} · {a.agent ?? "Team"} · requested {fmtDateTime(a.created_at)}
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
          {a.decided_at && <p className="mt-2 text-xs text-slate-400">{a.auto_approved ? "Auto-approved (controlled automation)" : `Decided ${fmtDateTime(a.decided_at)}`}{a.decision_note ? ` · ${a.decision_note}` : ""}{a.applied_at ? ` · ${a.status === "rolled_back" ? "rolled back" : "applied"} ${fmtDateTime(a.applied_at)}` : ""}</p>}
          {["pending", "approved", "applied"].includes(a.status) && (
            <form action={decideApproval} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="approval" value={a.id} />
              <input type="hidden" name="back" value={back} />
              <input name="note" placeholder="Note (optional)" className={`${inputClass} max-w-xs`} />
              {a.status === "pending" && <>
                <button name="decision" value="approved" className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold hover:bg-emerald-500">Approve</button>
                <button name="decision" value="rejected" className="rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10">Reject</button>
              </>}
              {a.status === "approved" && <button name="decision" value="applied" className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold">Mark as applied on the website</button>}
              {a.status === "applied" && <button name="decision" value="rolled_back" className="rounded-lg border border-white/15 px-3 py-2 text-sm">Mark as rolled back (restored “before”)</button>}
            </form>
          )}
        </div>
      ))}
    </div>
  );
}
