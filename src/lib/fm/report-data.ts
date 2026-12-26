import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getFmDictionary } from "./i18n";
import { SECTION_KEYS, reportTables, type ReportMetrics, type ReportTable, type Section, type SectionKey } from "./report";

export type ReportRow = {
  id: string;
  workspace_id: string;
  title: string;
  report_no: string | null;
  revision: string;
  period_from: string;
  period_to: string;
  site_name: string | null;
  project_name: string | null;
  client_name: string | null;
  prepared_by: string | null;
  language: "en" | "ar";
  metrics: ReportMetrics;
  sections: Section[];
  status: "draft" | "submitted" | "approved";
  submitted_name: string | null;
  submitted_at: string | null;
  approved_name: string | null;
  approved_at: string | null;
  review_note: string | null;
};
export type FullReport = {
  row: ReportRow;
  logos: { company: string | null; client: string | null };
  sections: { key: SectionKey; title: string; body: string; table: ReportTable | null }[];
  /** Label and value pairs for the cover page. */
  cover: [string, string][];
  signatures: { label: string; name: string; date: string }[];
  notes: string[];
};

/** A saved report in the form that the page, print view and exports share. */
export async function loadReport(supabase: SupabaseClient, id: string, timeZone: string): Promise<FullReport | null> {
  const { data } = await supabase.from("fm_reports").select("*").eq("id", id).maybeSingle();
  if (!data) return null;
  const row = data as ReportRow;
  const { data: settings } = await supabase.from("fm_settings").select("company_logo, client_logo").eq("workspace_id", row.workspace_id).maybeSingle();
  const f = getFmDictionary(row.language);
  const r = f.reports;
  const tables = new Map(reportTables(row.metrics, f, row.language).map((t) => [t.key, t]));
  const bodies = new Map(row.sections.map((s) => [s.key, s.body]));
  const date = (v: string | null) =>
    v ? new Intl.DateTimeFormat(row.language === "ar" ? "ar-QA-u-nu-latn" : "en-GB", { dateStyle: "medium", timeZone }).format(new Date(v)) : "";
  const { ppm, cm } = row.metrics.undated;

  return {
    row,
    logos: { company: settings?.company_logo ?? null, client: settings?.client_logo ?? null },
    sections: SECTION_KEYS.map((key) => ({
      key,
      title: r.sections[key],
      body: bodies.get(key) ?? "",
      table: tables.get(key) ?? null,
    })),
    cover: (
      [
        [r.client, row.client_name],
        [r.project, row.project_name],
        [r.site, row.site_name],
        [r.period, `${row.period_from} – ${row.period_to}`],
        [r.reportNo, row.report_no],
        [r.revision, row.revision],
      ] as [string, string | null][]
    ).filter((x): x is [string, string] => !!x[1]),
    // Names appear only when that person really prepared, submitted or approved it.
    signatures: [
      { label: r.prepared, name: row.prepared_by ?? "", date: "" },
      { label: r.reviewed, name: row.submitted_name ?? "", date: date(row.submitted_at) },
      { label: r.approved, name: row.approved_name ?? "", date: date(row.approved_at) },
    ],
    notes: [r.basis, ...(ppm + cm > 0 ? [f.overview.undated(ppm, cm)] : [])],
  };
}
