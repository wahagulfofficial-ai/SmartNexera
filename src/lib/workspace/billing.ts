/**
 * Pure trial and billing calculations shared by the app, the platform admin
 * and tests. The database (ws_effective_status) is the source of truth for
 * access; these helpers only shape what is shown.
 */

export type Plan = {
  key: string;
  name: string;
  priceCents: number | null;
  currency: string;
  billingUnit: "per_active_user" | "per_workspace";
  billingInterval: "month" | "year";
  trialDays: number;
  graceDays: number;
  readOnlyDays: number;
  taxNote: string | null;
  checkoutEnabled: boolean;
  paymentMethod: "fawran" | "none";
  paymentAccount: string | null;
  paymentAccountName: string | null;
  paymentInstructions: string | null;
  localCurrency: string;
  localRate: number;
};

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "expired" | "suspended";

export type Subscription = {
  status: "trialing" | "active" | "past_due" | "canceled" | "expired";
  trialStartedAt: string;
  trialEndsAt: string;
  currentPeriodEnd: string | null;
  graceUntil: string | null;
};

const DAY = 24 * 60 * 60 * 1000;

/** Same rules as ws_effective_status() in the database. */
export function effectiveStatus(
  sub: Subscription,
  workspaceStatus: "active" | "suspended",
  now = new Date(),
  graceDays = 7,
): SubscriptionStatus {
  if (workspaceStatus === "suspended") return "suspended";
  if (sub.status === "trialing" && now.getTime() >= new Date(sub.trialEndsAt).getTime()) return "expired";
  if (sub.status === "active" && sub.currentPeriodEnd && now.getTime() >= new Date(sub.currentPeriodEnd).getTime()) {
    return now.getTime() < new Date(sub.currentPeriodEnd).getTime() + graceDays * DAY ? "past_due" : "expired";
  }
  if (sub.status === "past_due" && sub.graceUntil && now.getTime() >= new Date(sub.graceUntil).getTime()) return "expired";
  return sub.status;
}

export function canUseAssistant(status: SubscriptionStatus) {
  return status === "trialing" || status === "active" || status === "past_due";
}

/** Whole days left in the trial, rounded up; 0 once it has ended. */
export function trialDaysLeft(trialEndsAt: string, now = new Date()) {
  const ms = new Date(trialEndsAt).getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / DAY);
}

/** Billable seats: active members only. Invited and deactivated users are not billed. */
export function billableSeats(plan: Pick<Plan, "billingUnit">, activeMembers: number) {
  return plan.billingUnit === "per_workspace" ? 1 : Math.max(0, activeMembers);
}

/** Amount for several months, or null when no price is configured. */
export function periodCents(plan: Pick<Plan, "billingUnit" | "priceCents">, activeMembers: number, months: number): number | null {
  const monthly = estimateCents(plan, Math.max(1, activeMembers));
  return monthly == null ? null : monthly * months;
}

/** Converts a USD (plan currency) amount to the local transfer currency, rounded to 2 decimals. */
export function toLocal(cents: number, rate: number): number {
  return Math.round(cents * rate) / 100;
}

/** Estimated amount per billing interval before tax, or null when no price is configured. */
export function estimateCents(plan: Pick<Plan, "billingUnit" | "priceCents">, activeMembers: number): number | null {
  if (plan.priceCents == null) return null;
  return plan.priceCents * billableSeats(plan, activeMembers);
}

export function formatMoney(cents: number, currency: string, locale = "en") {
  return new Intl.NumberFormat(locale === "ar" ? "ar-QA" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** e.g. "USD 5 per active user / month", or null when no price is set. */
export function priceLabel(plan: Plan, locale: "en" | "ar" = "en"): string | null {
  if (plan.priceCents == null) return null;
  const money = formatMoney(plan.priceCents, plan.currency, locale);
  if (locale === "ar") {
    const unit = plan.billingUnit === "per_active_user" ? "لكل مستخدم نشط" : "لكل شركة";
    const interval = plan.billingInterval === "month" ? "شهرياً" : "سنوياً";
    return `${money} ${unit} ${interval}`;
  }
  const unit = plan.billingUnit === "per_active_user" ? "per active user" : "per company";
  return `${money} ${unit} / ${plan.billingInterval}`;
}

/** Maps a saas_plans row to Plan. */
export function planFromRow(row: Record<string, unknown>): Plan {
  return {
    key: String(row.key),
    name: String(row.name),
    priceCents: row.price_cents == null ? null : Number(row.price_cents),
    currency: String(row.currency ?? "USD"),
    billingUnit: row.billing_unit === "per_workspace" ? "per_workspace" : "per_active_user",
    billingInterval: row.billing_interval === "year" ? "year" : "month",
    trialDays: Number(row.trial_days ?? 30),
    graceDays: Number(row.grace_days ?? 7),
    readOnlyDays: Number(row.read_only_days ?? 30),
    taxNote: (row.tax_note as string | null) ?? null,
    checkoutEnabled: Boolean(row.checkout_enabled),
    paymentMethod: row.payment_method === "none" ? "none" : "fawran",
    paymentAccount: (row.payment_account as string | null) ?? null,
    paymentAccountName: (row.payment_account_name as string | null) ?? null,
    paymentInstructions: (row.payment_instructions as string | null) ?? null,
    localCurrency: String(row.local_currency ?? "QAR"),
    localRate: Number(row.local_rate ?? 3.64),
  };
}

/**
 * The launch offer from the owner's brief, used on the public page only when
 * the database is not reachable. The live value always comes from saas_plans.
 */
export const DEFAULT_PLAN: Plan = {
  key: "assistant_standard",
  name: "SmartNexera AI Assistant",
  priceCents: 500,
  currency: "USD",
  billingUnit: "per_active_user",
  billingInterval: "month",
  trialDays: 30,
  graceDays: 7,
  readOnlyDays: 30,
  taxNote: "Prices exclude any taxes that apply in your country. Taxes, if any, are shown before checkout.",
  checkoutEnabled: false,
  paymentMethod: "fawran",
  paymentAccount: "+974 5006 3073",
  paymentAccountName: "Fawran 214896",
  paymentInstructions: null,
  localCurrency: "QAR",
  localRate: 3.64,
};
