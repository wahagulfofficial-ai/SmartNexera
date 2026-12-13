"use client";

import { useState } from "react";
import { inputClass } from "@/components/admin/ui";

type Amount = { months: number; label: string; usd: string; local: string };

/** Month picker that shows the exact amount to send. The server recomputes it on submit. */
export function FawranAmount({ amounts, labels, seatsNote }: { amounts: Amount[]; labels: { months: string; amountToPay: string }; seatsNote: string }) {
  const [months, setMonths] = useState(amounts[0]?.months ?? 1);
  const current = amounts.find((a) => a.months === months) ?? amounts[0];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400">{labels.months}</span>
        <select name="months" value={months} onChange={(e) => setMonths(Number(e.target.value))} className={inputClass}>
          {amounts.map((a) => <option key={a.months} value={a.months}>{a.label}</option>)}
        </select>
      </label>
      <div className="rounded-lg border border-cyan/30 bg-cyan/5 px-3 py-2">
        <p className="text-xs uppercase tracking-wider text-slate-400">{labels.amountToPay}</p>
        <p className="text-xl font-bold text-cyan" dir="ltr">{current?.local}</p>
        <p className="text-xs text-slate-400">{current?.usd} · {seatsNote}</p>
      </div>
    </div>
  );
}
