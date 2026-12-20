import Link from "next/link";
import type { ReactNode } from "react";
import { healthStatus, type Priority } from "@/lib/seo/types";

export { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";

const PRIORITY_STYLE: Record<Priority, string> = {
  critical: "border-red-500/40 bg-red-500/10 text-red-300",
  high: "border-orange-500/40 bg-orange-500/10 text-orange-300",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  low: "border-slate-500/40 bg-slate-500/10 text-slate-300",
};

export function PriorityBadge({ p }: { p: string }) {
  const key = (["critical", "high", "medium", "low"].includes(p) ? p : "low") as Priority;
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold capitalize ${PRIORITY_STYLE[key]}`}>{p}</span>;
}

export function HealthBadge({ score }: { score: number | null | undefined }) {
  const s = healthStatus(score);
  if (!s) return <span className="text-sm text-slate-500">No audit yet</span>;
  const style = s === "Excellent" ? "text-emerald-300 border-emerald-500/40 bg-emerald-500/10" : s === "Good" ? "text-cyan border-cyan/40 bg-cyan/10" : s === "Needs Improvement" ? "text-amber-200 border-amber-500/40 bg-amber-500/10" : "text-red-300 border-red-500/40 bg-red-500/10";
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}>{score}/100 · {s}</span>;
}

export function IntegrationStatus({ status }: { status: string | null | undefined }) {
  const s = status ?? "not_connected";
  const map: Record<string, [string, string]> = {
    connected: ["Connected", "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"],
    error: ["Error", "border-red-500/40 bg-red-500/10 text-red-300"],
    needs_property: ["Choose property", "border-amber-500/40 bg-amber-500/10 text-amber-200"],
    not_connected: ["NOT CONNECTED", "border-slate-500/40 bg-slate-500/10 text-slate-300"],
  };
  const [label, style] = map[s] ?? map.not_connected;
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${style}`}>{label}</span>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-xs uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 truncate text-2xl font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function NotConnected({ what, websiteId, canManage, children }: { what: string; websiteId: string; canManage: boolean; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-6 text-sm text-slate-300">
      <p className="mb-1 font-semibold text-white">{what}: NOT CONNECTED</p>
      <p className="text-slate-400">{children ?? "No data is shown until the official API is connected. Nothing here is simulated."}</p>
      {canManage && <Link href={`/seo/w/${websiteId}/settings#integrations`} className="mt-3 inline-block font-semibold text-cyan hover:underline">Set up integrations →</Link>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm text-slate-400">{children}</p>;
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-white/[0.04] text-xs uppercase tracking-wider text-slate-400">
          <tr>{head.map((h, i) => <th key={i} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-white/5">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className = "", colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={`px-3 py-2 align-top ${className}`}>{children}</td>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-2 first:mt-0">
      <h2 className="text-lg font-semibold">{children}</h2>
      {action}
    </div>
  );
}

export function Source({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-xs text-slate-500">Source: {children}</p>;
}
