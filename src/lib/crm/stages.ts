export const SALES_STAGES = [
  { key: "new_lead", label: "New Lead", color: "bg-cyan/15 text-cyan", open: true },
  { key: "researching", label: "Researching", color: "bg-sky-500/15 text-sky-300", open: true },
  { key: "qualified", label: "Qualified", color: "bg-blue-500/15 text-blue-300", open: true },
  { key: "approval_required", label: "Approval Required", color: "bg-amber-500/15 text-amber-300", open: true },
  { key: "contacted", label: "Contacted", color: "bg-indigo-500/15 text-indigo-300", open: true },
  { key: "responded", label: "Responded", color: "bg-violet-500/15 text-violet-300", open: true },
  { key: "interested", label: "Interested", color: "bg-purple-500/15 text-purple-300", open: true },
  { key: "demo_booked", label: "Demo Booked", color: "bg-fuchsia-500/15 text-fuchsia-300", open: true },
  { key: "proposal_preparing", label: "Proposal Preparing", color: "bg-orange-500/15 text-orange-300", open: true },
  { key: "proposal_sent", label: "Proposal Sent", color: "bg-amber-500/15 text-amber-200", open: true },
  { key: "negotiation", label: "Negotiation", color: "bg-yellow-500/15 text-yellow-200", open: true },
  { key: "won", label: "Won", color: "bg-emerald-500/15 text-emerald-300", open: false },
  { key: "lost", label: "Lost", color: "bg-slate-500/15 text-slate-400", open: false },
  { key: "not_interested", label: "Not Interested", color: "bg-slate-500/15 text-slate-400", open: false },
  { key: "opted_out", label: "Opted Out", color: "bg-red-500/15 text-red-300", open: false },
] as const;

export type SalesStage = (typeof SALES_STAGES)[number]["key"];
export const STAGE_KEYS = SALES_STAGES.map((s) => s.key) as unknown as readonly [SalesStage, ...SalesStage[]];
export const stageLabel = (k: string) => SALES_STAGES.find((s) => s.key === k)?.label ?? k;
export const stageColor = (k: string) => SALES_STAGES.find((s) => s.key === k)?.color ?? "";
export const isStage = (k: unknown): k is SalesStage => typeof k === "string" && SALES_STAGES.some((s) => s.key === k);

/** Stages counted as "qualified or further" for the overview, excluding closed-negative ones. */
export const QUALIFIED_STAGES: SalesStage[] = [
  "qualified", "approval_required", "contacted", "responded", "interested", "demo_booked",
  "proposal_preparing", "proposal_sent", "negotiation", "won",
];
export const CONTACTED_STAGES: SalesStage[] = [
  "contacted", "responded", "interested", "demo_booked", "proposal_preparing", "proposal_sent", "negotiation", "won",
];
export const INTERESTED_STAGES: SalesStage[] = ["interested", "demo_booked", "proposal_preparing", "proposal_sent", "negotiation"];

export const CONSENT_STATUSES = [
  { key: "unknown", label: "Unknown (no marketing contact)" },
  { key: "inbound_enquiry", label: "Inbound enquiry" },
  { key: "opted_in", label: "Opted in" },
  { key: "existing_customer", label: "Existing customer" },
  { key: "public_business_contact", label: "Public business contact (needs approval)" },
  { key: "opted_out", label: "Opted out" },
] as const;
export const CONSENT_KEYS = ["unknown", "inbound_enquiry", "opted_in", "existing_customer", "public_business_contact", "opted_out"] as const;
export type ConsentKey = (typeof CONSENT_KEYS)[number];

export const BILLING_STATUSES = [
  { key: "none", label: "None" },
  { key: "agreed", label: "Billing agreed" },
  { key: "invoiced", label: "Invoiced" },
  { key: "partially_paid", label: "Partially paid" },
  { key: "paid", label: "Paid" },
] as const;
export const BILLING_KEYS = ["none", "agreed", "invoiced", "partially_paid", "paid"] as const;

export type ScoreBand = "hot" | "warm" | "cold";
export function scoreBand(score: number | null | undefined): ScoreBand | null {
  if (score === null || score === undefined || Number.isNaN(score)) return null;
  if (score >= 75) return "hot";
  if (score >= 45) return "warm";
  return "cold";
}
export const SCORE_BAND_STYLE: Record<ScoreBand, string> = {
  hot: "bg-red-500/15 text-red-300",
  warm: "bg-amber-500/15 text-amber-300",
  cold: "bg-sky-500/15 text-sky-300",
};

export const CURRENCIES = ["QAR", "AED", "SAR", "KWD", "BHD", "OMR", "USD", "EUR", "GBP"] as const;
export const COUNTRIES = ["Qatar", "United Arab Emirates", "Saudi Arabia", "Kuwait", "Bahrain", "Oman", "Other"] as const;
