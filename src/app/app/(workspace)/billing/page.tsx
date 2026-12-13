import type { Metadata } from "next";
import { requireWorkspaceAdmin } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { estimateCents, formatMoney, priceLabel, trialDaysLeft, billableSeats } from "@/lib/workspace/billing";
import { Card } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingPage() {
  const { supabase, workspace, plan, subscription, status, locale } = await requireWorkspaceAdmin();
  const t = getWorkspaceDictionary(locale).app.billing;

  const [{ count: active }, { count: invited }] = await Promise.all([
    supabase.from("workspace_members").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("status", "active"),
    supabase
      .from("workspace_invitations")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString()),
  ]);
  const activeSeats = active ?? 0;
  const estimate = estimateCents(plan, activeSeats);
  const price = priceLabel(plan, locale);
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "long", timeZone: workspace.timeZone });
  const nextBilling = status === "active" && subscription.currentPeriodEnd ? fmt.format(new Date(subscription.currentPeriodEnd)) : "—";

  const rows: [string, string][] = [
    [t.plan, plan.name],
    [t.status, t.statuses[status]],
    [t.price, price ?? t.contactNoPrice],
    [t.trialStart, fmt.format(new Date(subscription.trialStartedAt))],
    [t.trialEnd, fmt.format(new Date(subscription.trialEndsAt))],
    [t.daysLeft, String(trialDaysLeft(subscription.trialEndsAt))],
    [t.activeSeats, String(billableSeats(plan, activeSeats))],
    [t.invitedSeats, String(invited ?? 0)],
    [t.estimate, estimate == null ? t.contactNoPrice : `${formatMoney(estimate, plan.currency, locale)} / ${plan.billingInterval} (${t.beforeTax})`],
    [t.nextBilling, nextBilling],
    [t.paymentMethod, t.paymentMethodNone],
  ];

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{t.title}</h1>
      <Card className="mb-6">
        <dl className="divide-y divide-white/5">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-2 gap-4 py-2.5 text-sm">
              <dt className="text-slate-400">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {plan.taxNote && <p className="mt-4 text-xs text-slate-500">{plan.taxNote}</p>}
      </Card>
      <Card className="mb-6 border-cyan/20 bg-cyan/5">
        <p className="text-sm text-slate-200">{t.checkoutSoon}</p>
      </Card>
      <Card className="mb-6">
        <h2 className="mb-2 font-semibold">{t.invoices}</h2>
        <p className="text-sm text-slate-400">{t.noInvoices}</p>
      </Card>
      <p className="text-sm text-slate-400">{t.cancelTerms}</p>
    </div>
  );
}
