import Link from "next/link";
import type { Metadata } from "next";
import { isoFromNow } from "@/lib/workspace/time";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { qatarDate } from "@/components/admin/crm";
import { effectiveStatus, trialDaysLeft } from "@/lib/workspace/billing";
import { ACCESS_ROLE_LABELS, INDUSTRY_LABELS, jobRoleLabel, type AccessRole, type Industry } from "@/lib/workspace/role-packs";
import { extendTrial, setWorkspaceStatus } from "../../../workspace-actions";
import { PaymentReview, type PaymentRow } from "@/components/admin/payment-review";

export const metadata: Metadata = { title: "Assistant customer" };

export default async function WorkspaceDetailPage({ params, searchParams }: PageProps<"/admin/workspaces/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const since = isoFromNow(-30 * 24 * 60 * 60 * 1000);
  const [{ data: w }, { data: s }, { data: members }, { data: usage }, { data: audit }, { data: payments }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", id).maybeSingle(),
    supabase.from("workspace_subscriptions").select("*, saas_plans(grace_days)").eq("workspace_id", id).maybeSingle(),
    // Metadata only. Conversations, messages and tasks are not readable by platform admins (RLS).
    supabase.from("workspace_members").select("id, access_role, job_role, full_name, status, joined_at").eq("workspace_id", id).order("joined_at"),
    supabase.from("workspace_usage_records").select("input_tokens, output_tokens").eq("workspace_id", id).gte("created_at", since).limit(10000),
    supabase.from("workspace_audit_logs").select("id, action, target, actor_kind, details, created_at").eq("workspace_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("workspace_payments").select("*").eq("workspace_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  if (!w) notFound();
  const status = s
    ? effectiveStatus({ status: s.status, trialStartedAt: s.trial_started_at, trialEndsAt: s.trial_ends_at, currentPeriodEnd: s.current_period_end, graceUntil: s.grace_until }, w.status, new Date(), Number((s.saas_plans as { grace_days?: number } | null)?.grace_days ?? 7))
    : "expired";
  const tokens = (usage ?? []).reduce((a, u) => a + u.input_tokens + u.output_tokens, 0);
  const messages = (usage ?? []).length;

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/workspaces" className="text-slate-400 hover:text-white">← AI Assistant customers</Link></p>
      <PageHeader title={w.name} />
      <Flash searchParams={sp} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {([
                ["Industry", INDUSTRY_LABELS[w.industry as Industry]?.en ?? w.industry],
                ["Country · Time zone", [w.country, w.time_zone].filter(Boolean).join(" · ")],
                ["Company size", w.company_size ?? "—"],
                ["Language", w.preferred_language],
                ["Status", status.replace("_", " ")],
                ["Trial", s ? `${qatarDate(s.trial_started_at)} → ${qatarDate(s.trial_ends_at)} (${trialDaysLeft(s.trial_ends_at)} days left)` : "—"],
                ["Payment", s?.provider === "fawran" && s.current_period_end ? `Fawran · paid until ${qatarDate(s.current_period_end)}` : "No confirmed payment yet"],
                ["AI usage (30 days)", `${messages} replies · ${tokens.toLocaleString("en-US")} tokens`],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k}><dt className="text-xs uppercase tracking-wider text-slate-500">{k}</dt><dd className="mt-0.5 capitalize">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Card>
            <h2 className="mb-1 font-semibold">Members ({(members ?? []).filter((m) => m.status === "active").length} active)</h2>
            <p className="mb-3 text-xs text-slate-500">Names and roles only. Private conversations, messages and tasks are not visible to SmartNexera admins.</p>
            <ul className="divide-y divide-white/5 text-sm">
              {(members ?? []).map((m) => (
                <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{m.full_name || "—"} <span className="text-xs text-slate-500">· {ACCESS_ROLE_LABELS[m.access_role as AccessRole]?.en} · {jobRoleLabel(m.job_role, "en")}</span></span>
                  <span className={`text-xs ${m.status === "active" ? "text-emerald-300" : "text-slate-500"}`}>{m.status}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Fawran payments</h2>
            {(payments ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">No payments reported yet.</p>
            ) : (
              <div className="space-y-2">
                {(payments as unknown as PaymentRow[]).map((p) => <PaymentReview key={p.id} p={p} back={`/admin/workspaces/${w.id}`} date={qatarDate} />)}
              </div>
            )}
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Audit log</h2>
            <ul className="divide-y divide-white/5 text-sm">
              {(audit ?? []).map((a) => (
                <li key={a.id} className="py-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span><span className="font-mono text-xs text-cyan">{a.action}</span> <span className="break-all">{a.target}</span>{a.actor_kind === "platform_admin" && <span className="text-xs text-amber-300"> · platform admin</span>}</span>
                    <span className="text-xs text-slate-500">{qatarDate(a.created_at)}</span>
                  </div>
                  {(a.details as { reason?: string })?.reason && <p className="text-xs text-slate-400">Reason: {(a.details as { reason: string }).reason}</p>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 font-semibold">Extend trial</h2>
            <form action={extendTrial} className="space-y-3">
              <input type="hidden" name="id" value={w.id} />
              <Field label="Days (1-90)"><input name="days" type="number" min={1} max={90} defaultValue={7} required className={inputClass} /></Field>
              <Field label="Reason (required, audited)"><textarea name="reason" required minLength={10} maxLength={500} rows={2} className={inputClass} /></Field>
              <SubmitButton>Extend trial</SubmitButton>
            </form>
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">{w.status === "suspended" ? "Reactivate workspace" : "Suspend workspace"}</h2>
            <p className="mb-3 text-xs text-slate-500">Suspension makes the workspace read-only. No data is deleted.</p>
            <form action={setWorkspaceStatus} className="space-y-3">
              <input type="hidden" name="id" value={w.id} />
              <input type="hidden" name="status" value={w.status === "suspended" ? "active" : "suspended"} />
              <Field label="Reason (required, audited)"><textarea name="reason" required minLength={10} maxLength={500} rows={2} className={inputClass} /></Field>
              <SubmitButton variant={w.status === "suspended" ? "primary" : "danger"}>{w.status === "suspended" ? "Reactivate" : "Suspend"}</SubmitButton>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
