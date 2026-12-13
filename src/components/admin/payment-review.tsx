import { confirmPayment, rejectPayment } from "@/app/admin/workspace-actions";
import { inputClass } from "./ui";

export type PaymentRow = {
  id: string;
  created_at: string;
  months: number;
  seats: number;
  amount_cents: number;
  currency: string;
  local_amount: number | string;
  local_currency: string;
  payer_reference: string;
  payer_name: string | null;
  note: string | null;
  status: string;
  review_note: string | null;
  period_end: string | null;
};

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

/** One Fawran payment with confirm / reject controls while pending. */
export function PaymentReview({ p, back, company, date }: { p: PaymentRow; back: string; company?: string; date: (d: string) => string }) {
  return (
    <div className="rounded-xl border border-white/10 p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          {company && <span className="font-medium">{company} · </span>}
          <span className="font-semibold text-cyan">{Number(p.local_amount).toFixed(2)} {p.local_currency}</span>
          <span className="text-slate-400"> ({money(p.amount_cents, p.currency)}) · {p.months} mo · {p.seats} seat(s)</span>
        </span>
        <span className={`text-xs ${p.status === "confirmed" ? "text-emerald-300" : p.status === "rejected" ? "text-red-300" : "text-amber-200"}`}>{p.status}</span>
      </div>
      <p className="mt-1 text-xs text-slate-400">
        Ref <span className="font-mono text-slate-200">{p.payer_reference}</span>
        {p.payer_name && <> · from {p.payer_name}</>} · submitted {date(p.created_at)}
        {p.period_end && <> · paid until {date(p.period_end)}</>}
      </p>
      {p.note && <p className="mt-1 text-xs text-slate-400">Customer note: {p.note}</p>}
      {p.review_note && <p className="mt-1 text-xs text-slate-400">Review note: {p.review_note}</p>}
      {p.status === "pending" && (
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          <form action={confirmPayment} className="flex gap-2">
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="back" value={back} />
            <input name="note" placeholder="Note (optional)" maxLength={500} className={inputClass} />
            <button type="submit" className="shrink-0 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold hover:bg-emerald-500">Confirm received</button>
          </form>
          <form action={rejectPayment} className="flex gap-2">
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="back" value={back} />
            <input name="reason" required minLength={5} placeholder="Reason (required)" maxLength={500} className={inputClass} />
            <button type="submit" className="shrink-0 rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10">Reject</button>
          </form>
        </div>
      )}
    </div>
  );
}
