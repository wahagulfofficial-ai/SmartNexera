import type { Metadata } from "next";
import { requireWorkspaceAdmin } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { billableSeats, estimateCents, formatMoney, periodCents, priceLabel, toLocal, trialDaysLeft } from "@/lib/workspace/billing";
import { AppFlash } from "@/components/workspace/flash";
import { FawranAmount } from "@/components/workspace/fawran-amount";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { submitPayment } from "../../actions";

export const metadata: Metadata = { title: "Billing" };

const MONTH_OPTIONS = [1, 3, 6, 12];

export default async function BillingPage({ searchParams }: PageProps<"/app/billing">) {
  const sp = await searchParams;
  const { supabase, workspace, plan, subscription, status, locale } = await requireWorkspaceAdmin();
  const dict = getWorkspaceDictionary(locale);
  const t = dict.app.billing;

  const [{ count: active }, { count: invited }, { data: payments }] = await Promise.all([
    supabase.from("workspace_members").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("status", "active"),
    supabase
      .from("workspace_invitations")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspace.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString()),
    supabase
      .from("workspace_payments")
      .select("id, created_at, months, seats, amount_cents, currency, local_amount, local_currency, payer_reference, status, period_end, review_note")
      .eq("workspace_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const activeSeats = active ?? 0;
  const seats = billableSeats(plan, Math.max(1, activeSeats));
  const estimate = estimateCents(plan, activeSeats);
  const price = priceLabel(plan, locale);
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "long", timeZone: workspace.timeZone });
  const fmtShort = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "medium", timeZone: workspace.timeZone });
  const paidUntil = subscription.status === "active" && subscription.currentPeriodEnd ? fmt.format(new Date(subscription.currentPeriodEnd)) : null;
  const canPay = plan.paymentMethod === "fawran" && plan.priceCents != null && !!plan.paymentAccount && status !== "suspended";

  const rows: [string, string][] = [
    [t.plan, plan.name],
    [t.status, t.statuses[status]],
    [t.price, price ?? t.contactNoPrice],
    ...(paidUntil ? ([[t.paidUntil, paidUntil]] as [string, string][]) : []),
    [t.trialStart, fmt.format(new Date(subscription.trialStartedAt))],
    [t.trialEnd, fmt.format(new Date(subscription.trialEndsAt))],
    ...(subscription.status === "trialing" ? ([[t.daysLeft, String(trialDaysLeft(subscription.trialEndsAt))]] as [string, string][]) : []),
    [t.activeSeats, String(billableSeats(plan, activeSeats))],
    [t.invitedSeats, String(invited ?? 0)],
    [t.estimate, estimate == null ? t.contactNoPrice : `${formatMoney(estimate, plan.currency, locale)} / ${plan.billingInterval} (${t.beforeTax})`],
    [t.paymentMethod, t.paymentMethodNone],
  ];

  const amounts = MONTH_OPTIONS.map((m) => {
    const cents = periodCents(plan, activeSeats, m) ?? 0;
    return { months: m, label: t.monthsOption(m), usd: formatMoney(cents, plan.currency, locale), local: `${toLocal(cents, plan.localRate).toFixed(2)} ${plan.localCurrency}` };
  });

  return (
    <div className="max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{t.title}</h1>
      <AppFlash searchParams={sp} t={dict.app} locale={locale} />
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

      <Card className="mb-6 border-cyan/20">
        <h2 className="mb-2 font-semibold">{t.payTitle}</h2>
        <p className="mb-4 text-sm text-slate-300">{t.checkoutSoon}</p>
        {!canPay ? (
          <p className="text-sm text-amber-200">{t.notConfigured}</p>
        ) : (
          <>
            <p className="mb-4 text-sm text-slate-400">{t.payIntro}</p>
            <dl className="mb-4 grid gap-3 rounded-xl border border-white/10 bg-navy/60 p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wider text-slate-500">{t.payAccount}</dt>
                <dd className="mt-0.5 font-mono text-lg font-semibold" dir="ltr">{plan.paymentAccount}</dd>
              </div>
              {plan.paymentAccountName && (
                <div>
                  <dt className="text-xs uppercase tracking-wider text-slate-500">{t.payAccountName}</dt>
                  <dd className="mt-0.5 font-medium">{plan.paymentAccountName}</dd>
                </div>
              )}
            </dl>
            {plan.paymentInstructions && <p className="mb-4 whitespace-pre-wrap text-sm text-slate-300">{plan.paymentInstructions}</p>}
            <ol className="mb-4 list-decimal space-y-1 ps-5 text-sm text-slate-300">
              {t.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
            <form action={submitPayment} className="space-y-3">
              <FawranAmount
                amounts={amounts}
                labels={{ months: t.months, amountToPay: t.amountToPay }}
                seatsNote={t.seatsNote(seats, plan.priceCents != null ? formatMoney(plan.priceCents, plan.currency, locale) : "")}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t.reference}><input name="reference" required minLength={3} maxLength={120} dir="ltr" className={inputClass} /></Field>
                <Field label={t.payerName}><input name="payerName" maxLength={120} className={inputClass} /></Field>
              </div>
              <Field label={t.note}><input name="note" maxLength={500} className={inputClass} /></Field>
              <SubmitButton>{t.submit}</SubmitButton>
            </form>
          </>
        )}
      </Card>

      <Card className="mb-6">
        <h2 className="mb-3 font-semibold">{t.invoices}</h2>
        {(payments ?? []).length === 0 ? (
          <p className="text-sm text-slate-400">{t.noInvoices}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-start text-sm">
              <thead className="text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2 text-start">{t.historyDate}</th>
                  <th className="py-2 text-start">{t.historyPeriod}</th>
                  <th className="py-2 text-start">{t.historyAmount}</th>
                  <th className="py-2 text-start">{t.historyReference}</th>
                  <th className="py-2 text-start">{t.historyStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {payments!.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2">{fmtShort.format(new Date(p.created_at))}</td>
                    <td className="py-2">{t.monthsOption(p.months)}{p.period_end && <span className="block text-xs text-slate-500">→ {fmtShort.format(new Date(p.period_end))}</span>}</td>
                    <td className="py-2">{Number(p.local_amount).toFixed(2)} {p.local_currency}<span className="block text-xs text-slate-500">{formatMoney(p.amount_cents, p.currency, locale)}</span></td>
                    <td className="py-2 font-mono text-xs" dir="ltr">{p.payer_reference}</td>
                    <td className={`py-2 ${p.status === "confirmed" ? "text-emerald-300" : p.status === "rejected" ? "text-red-300" : "text-amber-200"}`}>
                      {t.paymentStatuses[p.status as "pending"]}
                      {p.status === "rejected" && p.review_note && <span className="block text-xs text-slate-400">{p.review_note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-sm text-slate-400">{t.cancelTerms}</p>
    </div>
  );
}
