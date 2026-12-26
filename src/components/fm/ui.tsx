import Link from "next/link";
import type { ReactNode } from "react";
import { Card, Field, inputClass } from "@/components/admin/ui";
import { PRIORITIES, departmentLabel, type Department } from "@/lib/fm/departments";
import type { FmDictionary } from "@/lib/fm/i18n";
import { shiftMonth, type Kpis } from "@/lib/fm/kpi";
import type { Option } from "@/lib/fm/server";

type Lang = "en" | "ar";
export const ghostButton = "inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm text-slate-200 hover:border-white/35 hover:text-white disabled:opacity-50";
export const primaryButton = "inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60";

export function FmHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 max-w-3xl">
        <h1 className="break-words text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2 print:hidden">{children}</div>}
    </div>
  );
}

const TONES = {
  good: "bg-emerald-500/15 text-emerald-300",
  warn: "bg-amber-500/15 text-amber-200",
  bad: "bg-red-500/15 text-red-300",
  info: "bg-cyan/15 text-cyan",
  plain: "bg-white/10 text-slate-300",
} as const;
export function Pill({ tone = "plain", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
export const priorityTone = (p: string) => (p === "critical" ? "bad" : p === "high" ? "warn" : "plain") as keyof typeof TONES;
export const statusTone = (s: string) =>
  (s === "completed" || s === "closed" || s === "approved" ? "good" : s === "in_progress" || s === "submitted" ? "info" : "plain") as keyof typeof TONES;

export function Tile({ label, value, detail, tone }: { label: string; value: string | null; detail?: ReactNode; tone?: "good" | "warn" }) {
  return (
    <Card className="!p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${value === null ? "!text-base text-slate-500" : tone === "good" ? "text-emerald-300" : tone === "warn" ? "text-amber-200" : ""}`}>{value ?? "—"}</p>
      {detail && <div className="mt-1 space-y-0.5 text-xs text-slate-400">{detail}</div>}
    </Card>
  );
}

const pct = (v: number | null) => (v === null ? null : `${v}%`);

/** The KPI tiles. A figure with nothing to measure says "No data". */
export function KpiTiles({ k, last, targets, f }: { k: Kpis; last?: Kpis; targets?: { ppm: number | null; cm: number | null }; f: FmDictionary }) {
  const change = (a: number | null, b: number | null | undefined) =>
    a !== null && b !== null && b !== undefined ? <p>{f.kpi.vsLast(Math.round((a - b) * 10) / 10)}</p> : null;
  const against = (v: number | null, t: number | null | undefined) => (v === null || t === null || t === undefined ? undefined : v >= t ? "good" : "warn");
  const none = <p>{f.common.noData}</p>;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile
        label={f.kpi.ppmCompliance}
        value={pct(k.ppmCompliance)}
        tone={against(k.ppmCompliance, targets?.ppm)}
        detail={k.ppmPlanned ? <><p>{f.kpi.of(k.ppmCompleted, k.ppmPlanned)}</p>{targets?.ppm != null && <p>{f.kpi.target(targets.ppm)}</p>}{change(k.ppmCompliance, last?.ppmCompliance)}</> : none}
      />
      <Tile
        label={f.kpi.cmClosure}
        value={pct(k.cmClosureRate)}
        tone={against(k.cmClosureRate, targets?.cm)}
        detail={k.cmTotal ? <><p>{f.kpi.of(k.cmClosed, k.cmTotal)}</p>{targets?.cm != null && <p>{f.kpi.target(targets.cm)}</p>}{change(k.cmClosureRate, last?.cmClosureRate)}</> : none}
      />
      <Tile label={f.kpi.overdue} value={k.ppmPlanned ? String(k.ppmOverdue) : null} tone={k.ppmOverdue ? "warn" : undefined} detail={k.ppmPlanned ? undefined : none} />
      <Tile label={f.kpi.openCm} value={k.cmTotal ? String(k.cmOpen) : null} detail={k.cmTotal ? undefined : none} />
      <Tile label={f.kpi.sla} value={pct(k.slaCompliance)} detail={k.slaMeasured ? f.kpi.jobs(k.slaMeasured) : none} />
      <Tile label={f.kpi.response} value={k.avgResponseHours === null ? null : f.kpi.hours(k.avgResponseHours)} detail={k.avgResponseHours === null ? none : undefined} />
      <Tile label={f.kpi.resolution} value={k.avgResolutionHours === null ? null : f.kpi.hours(k.avgResolutionHours)} detail={k.avgResolutionHours === null ? none : undefined} />
      <Tile label={f.kpi.downtime} value={k.downtimeHours === null ? null : f.kpi.hours(k.downtimeHours)} detail={k.downtimeHours === null ? none : f.kpi.jobs(k.downtimeRecorded)} />
    </div>
  );
}

/** Previous month, this month, next month. `href` builds the address for a month. */
export function MonthNav({ month, max, href, f }: { month: string; max: string; href: (m: string) => string; f: FmDictionary }) {
  return (
    <div className="flex items-center gap-1 text-sm">
      <Link href={href(shiftMonth(month, -1))} className={ghostButton} aria-label={f.common.previous}><span className="rtl:-scale-x-100">‹</span></Link>
      <span className="min-w-[5.5rem] text-center font-semibold" dir="ltr">{month}</span>
      {month < max ? <Link href={href(shiftMonth(month, 1))} className={ghostButton} aria-label={f.common.next}><span className="rtl:-scale-x-100">›</span></Link> : <span className="w-9" />}
    </div>
  );
}

export function DepartmentField({ departments, value, locale, f }: { departments: Department[]; value?: string | null; locale: Lang; f: FmDictionary }) {
  return (
    <Field label={f.common.department}>
      <select name="department" defaultValue={value ?? (value === undefined && departments.length === 1 ? departments[0] : "")} className={inputClass}>
        <option value="">{f.common.general}</option>
        {departments.map((d) => <option key={d} value={d}>{departmentLabel(d, locale)}</option>)}
      </select>
    </Field>
  );
}

export function OptionField({ name, label, options, value, none }: { name: string; label: string; options: Option[]; value?: string | null; none: string }) {
  return (
    <Field label={label}>
      <select name={name} defaultValue={value ?? ""} className={inputClass}>
        <option value="">{none}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </Field>
  );
}

export function PriorityField({ value, f }: { value?: string; f: FmDictionary }) {
  return (
    <Field label={f.common.priority}>
      <select name="priority" defaultValue={value ?? "normal"} className={inputClass}>
        {PRIORITIES.map((p) => <option key={p} value={p}>{f.priorities[p]}</option>)}
      </select>
    </Field>
  );
}

/** A form that stays closed until it is needed, so lists come first on a phone. */
export function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group mb-4 rounded-2xl border border-white/10 bg-white/[0.03]">
      <summary className="cursor-pointer list-none px-5 py-3.5 font-semibold marker:hidden">
        <span className="me-2 inline-block text-cyan group-open:hidden">+</span>
        <span className="me-2 hidden text-cyan group-open:inline-block">−</span>
        {title}
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-slate-400">{children}</p>;
}

/** Filter chips as links, so a filtered list has its own address. */
export function Chips({ items }: { items: { href: string; label: string; on: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.on ? "true" : undefined} className={`rounded-full border px-3 py-1 text-xs ${i.on ? "border-cyan/50 bg-cyan/10 text-cyan" : "border-white/10 text-slate-300 hover:border-white/30"}`}>
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function Pager({ page, more, href, f }: { page: number; more: boolean; href: (p: number) => string; f: FmDictionary }) {
  if (page === 1 && !more) return null;
  return (
    <div className="mt-4 flex justify-between gap-2">
      {page > 1 ? <Link href={href(page - 1)} className={ghostButton}>{f.common.previous}</Link> : <span />}
      {more && <Link href={href(page + 1)} className={ghostButton}>{f.common.next}</Link>}
    </div>
  );
}

/** An address with only the parameters that are set. */
export function withQuery(path: string, params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "" && !(k === "page" && Number(v) <= 1)) q.set(k, String(v));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
export const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
export const pageOf = (v: string | string[] | undefined) => Math.min(1000, Math.max(1, Math.floor(Number(one(v))) || 1));
