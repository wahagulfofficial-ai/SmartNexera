import { NextResponse } from "next/server";
import { z } from "zod";
import { AiError } from "@/lib/fm/ai";
import { fmApi } from "@/lib/fm/server";
import { SECTION_KEYS, hasRecords, reportMetrics, type Section } from "@/lib/fm/report";
import { writeSections } from "@/lib/fm/report-ai";
import { getFmDictionary } from "@/lib/fm/i18n";
import { zonedLocalToUtc } from "@/lib/workspace/time";

export const maxDuration = 300;

const day = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v));
const bodySchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    from: day,
    to: day,
    language: z.enum(["en", "ar"]),
    reportNo: z.string().trim().max(60).default(""),
    revision: z.string().trim().max(20).default(""),
    siteName: z.string().trim().max(160).default(""),
    projectName: z.string().trim().max(160).default(""),
    clientName: z.string().trim().max(160).default(""),
  })
  .refine((v) => v.from <= v.to && Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000);

/** Calculates the figures, lets the AI write the text, and saves a draft for a manager to review. */
export async function POST(request: Request) {
  const api = await fmApi({ write: true, limit: { key: "report", max: 15, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { supabase, ws, userId } = api;
  if (!api.isManager) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 422 });
  const v = parsed.data;
  const period = { from: v.from, to: v.to };

  try {
    const metrics = await reportMetrics(supabase, ws, period, zonedLocalToUtc(`${v.to}T23:59`, api.timeZone)!.toISOString());
    let sections: Section[] = SECTION_KEYS.map((key) => ({ key, body: "" }));
    let written = false;
    if (hasRecords(metrics) || metrics.observations.length) {
      try {
        sections = await writeSections({ metrics, period, language: v.language, companyName: api.companyName, owner: { workspaceId: ws, userId } });
        written = true;
      } catch (err) {
        // The figures are still correct and useful, so the draft is saved without text.
        if (!(err instanceof AiError)) throw err;
      }
    } else {
      sections = sections.map((s) => ({ ...s, body: getFmDictionary(v.language).reports.noRecords }));
      written = true;
    }
    const { data, error } = await supabase
      .from("fm_reports")
      .insert({
        workspace_id: ws,
        title: v.title,
        report_no: v.reportNo || null,
        revision: v.revision || "0",
        period_from: v.from,
        period_to: v.to,
        site_name: v.siteName || null,
        project_name: v.projectName || null,
        client_name: v.clientName || null,
        prepared_by: api.fullName,
        language: v.language,
        metrics,
        sections,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "not saved");
    return NextResponse.json({ id: data.id, written });
  } catch (err) {
    console.error("[fm-reports]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
}
