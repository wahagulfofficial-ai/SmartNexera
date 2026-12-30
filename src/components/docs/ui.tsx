import Link from "next/link";
import type { ReactNode } from "react";
import { FileImage, FileSpreadsheet, FileText, Presentation, FileArchive } from "lucide-react";
import { family } from "@/lib/docmaster/formats";
import type { DmDictionary } from "@/lib/docmaster/i18n";

/** Title, tabs and notices shared by the DocMaster pages. */
export function DocsHeader({ t, at, title, subtitle, canWrite, connected }: { t: DmDictionary; at: "home" | "all" | "templates" | "compare" | "brand" | "plan"; title: string; subtitle?: string; canWrite: boolean; connected: boolean }) {
  const tabs = [["home", "/app/docs"], ["all", "/app/docs/all"], ["templates", "/app/docs/new"], ["compare", "/app/docs/compare"], ["brand", "/app/docs/brand"], ["plan", "/app/docs/plan"]] as const;
  return (
    <>
      <h1 className="text-2xl font-bold">{title}</h1>
      {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate-400">{subtitle}</p>}
      <nav className="my-5 flex gap-1 overflow-x-auto border-b border-white/10">
        {tabs.map(([k, href]) => <Link key={k} href={href} aria-current={k === at ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-sm ${k === at ? "border-cyan font-semibold text-white" : "border-transparent text-slate-400 hover:text-white"}`}>{t.tabs[k]}</Link>)}
      </nav>
      {!canWrite ? <Notice>{t.readOnly}</Notice> : !connected && <Notice>{t.notConnected}</Notice>}
    </>
  );
}
export const Notice = ({ children }: { children: ReactNode }) => <p className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{children}</p>;

const LOOK: Record<string, [typeof FileText, string]> = { docx: [FileText, "text-sky-300"], xlsx: [FileSpreadsheet, "text-emerald-300"], pptx: [Presentation, "text-orange-300"], pdf: [FileText, "text-rose-300"], image: [FileImage, "text-violet-300"], zip: [FileArchive, "text-slate-300"] };
export function FileIcon({ ext }: { ext: string }) {
  const [Icon, color] = LOOK[family(ext)] ?? LOOK.docx;
  return <Icon className={`h-5 w-5 shrink-0 ${color}`} aria-hidden />;
}

export type Listed = { id: string; title: string; ext: string; doc_type: string | null; visibility: string; current_version: number; updated_at: string };
export function DocRow({ d, t, when, children }: { d: Listed; t: DmDictionary; when: Intl.DateTimeFormat; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2 hover:bg-white/[0.04]">
      <Link href={`/app/docs/${d.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
        <FileIcon ext={d.ext} />
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-sm font-medium rtl:text-right">{d.title}</span>
          <span className="block truncate text-xs text-slate-500">{[d.current_version ? d.ext.toUpperCase() : t.list.draft, t.types[d.doc_type ?? ""] ?? null, d.current_version > 1 ? t.doc.version(d.current_version) : null, d.visibility === "team" ? t.list.shared : null, when.format(new Date(d.updated_at))].filter(Boolean).join(" · ")}</span>
        </span>
      </Link>
      {children}
    </li>
  );
}
export const dates = (locale: string, timeZone: string) => new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone });
export const LIST = "id, title, ext, doc_type, visibility, current_version, updated_at";

/** One figure with a limit. The bar says how full it is; words say when it is nearly used up. */
export function Meter({ label, value, share, warn }: { label: string; value: string; share: number | null; warn: string }) {
  const near = share !== null && share >= 0.9;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-1 text-sm font-semibold">{value}</p>
      {share !== null && <div className="mt-2 h-1.5 overflow-hidden rounded bg-brand/25" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, share) * 100)} aria-label={label}><div className={`h-full rounded ${near ? "bg-amber-400" : "bg-brand"}`} style={{ width: `${Math.min(100, share * 100)}%` }} /></div>}
      {near && <p className="mt-1.5 text-xs text-amber-200">{warn}</p>}
    </div>
  );
}
export function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-sm text-slate-400">{label}</p><p className="mt-1 text-2xl font-semibold">{value.toLocaleString("en-US")}</p></div>;
}
