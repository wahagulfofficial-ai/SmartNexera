import Link from "next/link";
import type { Metadata } from "next";
import { isoFromNow } from "@/lib/workspace/time";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { qatarDate } from "@/components/admin/crm";
import { effectiveStatus, planFromRow, priceLabel, trialDaysLeft, type Subscription } from "@/lib/workspace/billing";
import { INDUSTRY_LABELS, type Industry } from "@/lib/workspace/role-packs";
import { savePlan } from "../../workspace-actions";

export const metadata: Metadata = { title: "Assistant customers" };

type Row = {
  id: string;
  name: string;
  industry: string;
  country: string | null;
  status: "active" | "suspended";
  created_at: string;
  workspace_subscriptions: { status: Subscription["status"]; trial_started_at: string; trial_ends_at: string; current_period_end: string | null; grace_until: string | null } | null;
  workspace_members: { status: string }[];
};

export default async function WorkspacesPage({ searchParams }: PageProps<"/admin/workspaces">) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const since = isoFromNow(-30 * 24 * 60 * 60 * 1000);
  const [{ data, error }, { data: planRow }, { data: usage }] = await Promise.all([
    supabase
      .from("workspaces")
      .select("id, name, industry, country, status, created_at, workspace_subscriptions(status, trial_started_at, trial_ends_at, current_period_end, grace_until), workspace_members(status)")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("saas_plans").select("*").eq("key", "assistant_standard").maybeSingle(),
    supabase.from("workspace_usage_records").select("workspace_id, input_tokens, output_tokens").gte("created_at", since).limit(10000),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const plan = planRow ? planFromRow(planRow) : null;
  const now = new Date();

  const withStatus = rows.map((w) => {
    const s = w.workspace_subscriptions;
    const status = s
      ? effectiveStatus({ status: s.status, trialStartedAt: s.trial_started_at, trialEndsAt: s.trial_ends_at, currentPeriodEnd: s.current_period_end, graceUntil: s.grace_until }, w.status, now)
      : "expired";
    const seats = w.workspace_members.filter((m) => m.status === "active").length;
    return { ...w, effective: status, seats };
  });
  const count = (st: string) => withStatus.filter((w) => w.effective === st).length;
  const expiringSoon = withStatus.filter((w) => w.effective === "trialing" && w.workspace_subscriptions && trialDaysLeft(w.workspace_subscriptions.trial_ends_at, now) <= 7).length;
  const tokens = new Map<string, number>();
  for (const u of usage ?? []) tokens.set(u.workspace_id, (tokens.get(u.workspace_id) ?? 0) + u.input_tokens + u.output_tokens);
  const totalTokens = [...tokens.values()].reduce((a, b) => a + b, 0);

  const metrics: [string, string | number, string?][] = [
    ["Registered companies", rows.length],
    ["Active users", withStatus.reduce((a, w) => a + w.seats, 0)],
    ["Active trials", count("trialing")],
    ["Trials ending in 7 days", expiringSoon],
    ["Expired trials", count("expired")],
    ["Paid subscriptions", count("active")],
    ["Payment due", count("past_due")],
    ["Suspended", count("suspended")],
    ["MRR / ARR", "—", "Computed only from verified billing records. Checkout is not enabled yet, so there are none."],
    ["AI tokens (30 days)", totalTokens.toLocaleString("en-US")],
  ];

  return (
    <>
      <PageHeader title="AI Assistant customers" />
      <Flash searchParams={sp} />
      {error && <p className="mb-4 text-sm text-red-400">Could not load workspaces. Has the assistant SaaS migration been applied?</p>}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {metrics.map(([label, value, hint]) => (
          <Card key={label} className="p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">{label}</p>
            <p className="mt-1 text-2xl font-bold">{value}</p>
            {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
          </Card>
        ))}
      </div>

      <div className="mb-8 overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Company</th>
              <th className="px-4 py-3">Industry · Country</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Trial ends</th>
              <th className="px-4 py-3">Active seats</th>
              <th className="px-4 py-3">AI tokens (30d)</th>
              <th className="px-4 py-3">Registered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {withStatus.map((w) => (
              <tr key={w.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3"><Link href={`/admin/workspaces/${w.id}`} className="font-medium hover:text-cyan">{w.name}</Link></td>
                <td className="px-4 py-3 text-xs text-slate-300">{[INDUSTRY_LABELS[w.industry as Industry]?.en ?? w.industry, w.country].filter(Boolean).join(" · ")}</td>
                <td className="px-4 py-3 capitalize">{w.effective.replace("_", " ")}</td>
                <td className="px-4 py-3 text-xs text-slate-300">{w.workspace_subscriptions ? qatarDate(w.workspace_subscriptions.trial_ends_at) : "—"}</td>
                <td className="px-4 py-3">{w.seats}</td>
                <td className="px-4 py-3">{(tokens.get(w.id) ?? 0).toLocaleString("en-US")}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{qatarDate(w.created_at)}</td>
              </tr>
            ))}
            {!withStatus.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No companies have registered yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {plan && (
        <Card className="max-w-2xl">
          <h2 className="mb-1 font-semibold">Plan and pricing</h2>
          <p className="mb-4 text-sm text-slate-400">
            Shown on the public AI Assistant page and in each customer&apos;s billing page. Current: {priceLabel(plan) ?? "Contact for Pricing"}, {plan.trialDays}-day trial.
            Online checkout stays off until a payment provider is set up and tested.
          </p>
          <form action={savePlan} className="grid gap-3 sm:grid-cols-2">
            <Field label="Plan name"><input name="name" defaultValue={plan.name} required className={inputClass} /></Field>
            <Field label="Price per unit" hint="Leave empty to show Contact for Pricing"><input name="price" defaultValue={plan.priceCents == null ? "" : String(plan.priceCents / 100)} inputMode="decimal" className={inputClass} /></Field>
            <Field label="Currency"><input name="currency" defaultValue={plan.currency} maxLength={3} required className={inputClass} /></Field>
            <Field label="Billing unit" hint="Confirm before launch: per user or per company">
              <select name="billingUnit" defaultValue={plan.billingUnit} className={inputClass}>
                <option value="per_active_user">Per active user / month</option>
                <option value="per_workspace">Per company / month</option>
              </select>
            </Field>
            <Field label="Trial days" hint="Applies to new workspaces"><input name="trialDays" type="number" min={0} max={90} defaultValue={plan.trialDays} className={inputClass} /></Field>
            <Field label="Payment grace days"><input name="graceDays" type="number" min={0} max={60} defaultValue={plan.graceDays} className={inputClass} /></Field>
            <Field label="Read-only days after expiry" hint="Retention period to publish before launch"><input name="readOnlyDays" type="number" min={0} max={365} defaultValue={plan.readOnlyDays} className={inputClass} /></Field>
            <Field label="Tax note"><input name="taxNote" defaultValue={plan.taxNote ?? ""} maxLength={300} className={inputClass} /></Field>
            <div className="sm:col-span-2"><SubmitButton>Save plan</SubmitButton></div>
          </form>
        </Card>
      )}
    </>
  );
}
