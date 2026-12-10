"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { moveLeadStage } from "@/app/admin/crm-actions";
import { SALES_STAGES } from "@/lib/crm/stages";
import { ScoreBadge, isOverdue, qatarDate } from "@/components/admin/crm";

export type BoardLead = {
  id: string; title: string; subtitle: string | null; stage: string; score: number | null;
  next_follow_up_at: string | null; country: string | null;
};

export function PipelineBoard({ leads, canWrite, showClosed }: { leads: BoardLead[]; canWrite: boolean; showClosed: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [optimistic, moveOptimistic] = useOptimistic(leads, (state, m: { id: string; stage: string }) =>
    state.map((l) => (l.id === m.id ? { ...l, stage: m.stage } : l)),
  );
  const columns = SALES_STAGES.filter((s) => showClosed || s.open || s.key === "won");

  function move(id: string, stage: string) {
    const lead = optimistic.find((l) => l.id === id);
    if (!lead || lead.stage === stage) return;
    setError(null);
    startTransition(async () => {
      moveOptimistic({ id, stage });
      const res = await moveLeadStage(id, stage);
      if (!res.ok) setError(res.error ?? "Could not move the lead");
    });
  }

  return (
    <>
      {error && (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {columns.map((col) => {
          const items = optimistic.filter((l) => l.stage === col.key);
          return (
            <section
              key={col.key}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!canWrite) return;
                e.preventDefault();
                setDragOver(col.key);
              }}
              onDragLeave={() => setDragOver((v) => (v === col.key ? null : v))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(null);
                move(e.dataTransfer.getData("text/plain"), col.key);
              }}
              className={`flex w-64 shrink-0 flex-col rounded-2xl border bg-white/[0.02] ${dragOver === col.key ? "border-cyan/60" : "border-white/10"}`}
            >
              <header className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${col.color}`}>{col.label}</span>
                <span className="text-xs text-slate-500">{items.length}</span>
              </header>
              <ul className="flex min-h-24 flex-1 flex-col gap-2 p-2">
                {items.map((l) => (
                  <li
                    key={l.id}
                    draggable={canWrite}
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", l.id)}
                    className="rounded-xl border border-white/10 bg-navy p-3 text-sm shadow-sm"
                  >
                    <Link href={`/admin/leads/${l.id}`} className="block font-medium hover:text-cyan">{l.title}</Link>
                    {l.subtitle && <p className="truncate text-xs text-slate-500">{l.subtitle}</p>}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <ScoreBadge score={l.score} />
                      {l.next_follow_up_at && (
                        <span className={`text-[11px] ${isOverdue(l.next_follow_up_at) ? "text-red-300" : "text-slate-500"}`}>
                          {qatarDate(l.next_follow_up_at)}
                        </span>
                      )}
                    </div>
                    {canWrite && (
                      <select
                        aria-label="Move to stage"
                        value={l.stage}
                        onChange={(e) => move(l.id, e.target.value)}
                        className="mt-2 w-full rounded-md border border-white/10 bg-navy-800 px-2 py-1 text-xs text-slate-300"
                      >
                        {SALES_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
