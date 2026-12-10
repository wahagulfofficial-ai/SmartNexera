import Link from "next/link";
import type { ReactNode } from "react";
import { locales, allLocales } from "@/lib/i18n/config";

export const inputClass =
  "w-full rounded-lg border border-white/10 bg-navy px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none";

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      {action}
    </div>
  );
}

export function PrimaryLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600">
      {children}
    </Link>
  );
}

export function SubmitButton({ children, variant = "primary" }: { children: ReactNode; variant?: "primary" | "danger" }) {
  return (
    <button
      type="submit"
      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold ${
        variant === "danger" ? "border border-red-500/40 text-red-400 hover:bg-red-500/10" : "bg-brand hover:bg-brand-600"
      }`}
    >
      {children}
    </button>
  );
}

export function Flash({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const error = typeof searchParams.error === "string" ? searchParams.error : null;
  if (error) return <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</p>;
  if (searchParams.saved) return <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">Saved.</p>;
  if (searchParams.deleted) return <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">Deleted.</p>;
  return null;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-5 ${className}`}>{children}</div>;
}

type FieldDef = { name: string; label: string; type?: "text" | "textarea" | "list"; rows?: number };

/** Renders one column of inputs per locale. Values: { en: { field: value }, ar: {...} } */
export function LocalizedFields({ fields, values }: { fields: FieldDef[]; values?: Record<string, Record<string, unknown> | undefined> | null }) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {locales.map((l) => (
        <Card key={l}>
          <p className="mb-4 text-sm font-semibold text-cyan">{allLocales[l].label} {l === "en" ? "(required)" : "(optional)"}</p>
          <div className="space-y-4" dir={allLocales[l].dir}>
            {fields.map((f) => {
              const raw = values?.[l]?.[f.name];
              const value = Array.isArray(raw) ? raw.join("\n") : typeof raw === "string" ? raw : "";
              const name = `${l}.${f.name}`;
              return (
                <Field key={f.name} label={f.label} hint={f.type === "list" ? "One item per line" : undefined}>
                  {f.type === "textarea" || f.type === "list" ? (
                    <textarea name={name} defaultValue={value} rows={f.rows ?? 4} className={inputClass} />
                  ) : (
                    <input name={name} defaultValue={value} className={inputClass} />
                  )}
                </Field>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}

export const statusLabels: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  interested: "Interested",
  quotation_sent: "Quotation Sent",
  converted: "Converted",
  lost: "Lost",
};

export const statusColors: Record<string, string> = {
  new: "bg-cyan/15 text-cyan",
  contacted: "bg-blue-500/15 text-blue-300",
  interested: "bg-violet-500/15 text-violet-300",
  quotation_sent: "bg-amber-500/15 text-amber-300",
  converted: "bg-emerald-500/15 text-emerald-300",
  lost: "bg-slate-500/15 text-slate-400",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[status] ?? ""}`}>{statusLabels[status] ?? status}</span>;
}
