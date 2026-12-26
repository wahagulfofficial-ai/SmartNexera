import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { completeness, reportedKpis, type ReportAnalysis } from "./analysis";
import { MAX_ITEMS } from "./checklist";
import { DEPARTMENTS, DOC_TYPES, OBSERVATION_STATUSES, PRIORITIES, WORK_STATUSES, isDepartment } from "./departments";
import { groupKpis, sumKpis, today } from "./kpi";
import { isUuid, kpiRows } from "./server";
import { zonedLocalToUtc } from "@/lib/workspace/time";

/**
 * Tools that let the personal assistant work with the company's facility
 * records. Every call uses the signed-in user's session, so row level security
 * limits it to their company and departments. An empty string means "any".
 */
const text = (description: string) => ({ type: "string" as const, description });
const oneOf = (values: readonly string[], description: string) => ({ type: "string" as const, enum: ["", ...values], description });
const department = oneOf(DEPARTMENTS, "Technical department, or empty string for all");

function tool(name: string, description: string, properties: Record<string, unknown>): Anthropic.Beta.BetaTool {
  return { name, description, strict: true, input_schema: { type: "object", additionalProperties: false, properties, required: Object.keys(properties) } };
}

export const FM_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool(
    "search_company_documents",
    "Keyword search in the company's facility document library (contractor reports, PPM schedules, manuals, specifications, SOPs, drawings lists, contracts). Returns passages with the file name and page or sheet. Search with the words the document would use, in the document's language, and try other words when nothing useful comes back.",
    {
      query: text("Key words, for example: chiller condenser approach temperature"),
      department,
      doc_type: oneOf(DOC_TYPES, "Document type, or empty string for all"),
      document_id: text("Search only in this document id, or empty string"),
    },
  ),
  tool("list_company_documents", "List documents in the library, newest first, with their ids. Use it to find a report by contractor, month or type.", {
    department,
    doc_type: oneOf(DOC_TYPES, "Document type, or empty string for all"),
    name_contains: text("Part of the file name, or empty string"),
    month: text("Month the document covers as YYYY-MM, or empty string"),
  }),
  tool(
    "read_company_document",
    "Read a library document in order, about 20,000 characters per call. Call again with next_position to continue. For contractor reports it also returns the saved analysis.",
    { document_id: text("Document id"), from_position: { type: "integer", description: "0 for the start, or next_position from the last call" } },
  ),
  tool(
    "maintenance_kpis",
    "Maintenance KPIs calculated from the company's own work order records for a period: PPM compliance, CM closure, response, resolution, downtime, SLA, by department and contractor, targets, and equipment with repeat failures. null means nothing was recorded, not zero.",
    { from: text("First day, YYYY-MM-DD"), to: text("Last day, YYYY-MM-DD") },
  ),
  tool("list_work_orders", "List maintenance jobs (ppm = planned preventive, cm = corrective).", {
    kind: oneOf(["ppm", "cm"], "Or empty string for both"),
    status: oneOf([...WORK_STATUSES, "overdue"], "overdue = planned before today and not completed. Empty string for all"),
    department,
    search: text("Words in the title or reference, or empty string"),
    from: text("Planned or reported on or after YYYY-MM-DD, or empty string"),
    to: text("Planned or reported on or before YYYY-MM-DD, or empty string"),
  }),
  tool("list_observations", "List site observations and corrective actions.", {
    status: oneOf([...OBSERVATION_STATUSES, "not_closed"], "Or empty string for all"),
    department,
  }),
  tool("list_equipment", "Look up the equipment register, including the approved operating limits the company entered.", {
    search: text("Part of the tag or name, or empty string"),
    department,
  }),
  tool(
    "create_checklist",
    "Save an inspection checklist in the Facility section, where the user can fill it in, print it and download it as Excel. Only call this when the user asks for a checklist to use or save. Do not state limits from memory.",
    {
      title: text("Checklist title"),
      department: oneOf(DEPARTMENTS, "Technical department, or empty string for general"),
      items: { type: "array", items: { type: "string" }, description: "10 to 30 short, observable checks in the order of a site walk" },
    },
  ),
  tool("create_observation", "Save a site observation in the Facility section. Only call this when the user asks to record it or clearly agrees.", {
    title: text("Short description of what was seen"),
    detail: text("Details, or empty string"),
    department: oneOf(DEPARTMENTS, "Technical department, or empty string for general"),
    location: text("Location, or empty string"),
    priority: { type: "string", enum: [...PRIORITIES] },
    corrective_action: text("Proposed action, or empty string"),
    responsible: text("Who is responsible, as the user said, or empty string"),
    target_date: text("YYYY-MM-DD, or empty string"),
  }),
];

const NAMES = new Set(FM_TOOLS.map((t) => t.name));
export const isFmTool = (name: string) => NAMES.has(name);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LIST = 40;
const READ_CHARS = 20_000;

type Ctx = { supabase: SupabaseClient; ws: string; userId: string; timeZone: string };
export type ToolAnswer = { content: string; isError?: boolean; link?: string };

export async function runFmTool(name: string, raw: unknown, ctx: Ctx): Promise<ToolAnswer> {
  try {
    return await run(name, (raw ?? {}) as Record<string, unknown>, ctx);
  } catch (err) {
    // A failed read must not look like "nothing found".
    console.error("[fm-tool]", name, err instanceof Error ? err.message : err);
    return { content: "The records could not be read or saved right now. Tell the user this failed; do not answer from memory.", isError: true };
  }
}

async function run(name: string, input: Record<string, unknown>, { supabase, ws, userId, timeZone }: Ctx): Promise<ToolAnswer> {
  const s = (k: string, max = 400) => String(input[k] ?? "").trim().slice(0, max);
  const day = (k: string) => (DAY.test(s(k)) ? s(k) : "");
  const dept = isDepartment(input.department) ? input.department : null;
  const like = (v: string) => v.replace(/[^\p{L}\p{N} ._/-]/gu, "").trim();
  const json = (v: unknown): ToolAnswer => ({ content: JSON.stringify(v) });
  const bad = (content: string): ToolAnswer => ({ content, isError: true });
  const rows = <T,>(r: { data: T[] | null; error: { message: string } | null }): T[] => {
    if (r.error) throw new Error(r.error.message);
    return r.data ?? [];
  };
  const list = <T,>(all: T[]) => json({ rows: all.slice(0, LIST), more_exist: all.length > LIST });

  switch (name) {
    case "search_company_documents": {
      if (!s("query")) return bad("query is required");
      const hits = rows(
        await supabase.rpc("fm_search_documents", {
          ws,
          p_query: s("query"),
          p_department: dept,
          p_doc_type: s("doc_type") || null,
          p_document: isUuid(input.document_id) ? input.document_id : null,
          p_limit: 8,
        }),
      ) as { document_id: string; file_name: string; doc_type: string; department: string | null; period_month: string | null; read_by_ai: boolean; ref: string; content: string }[];
      return json(hits.map((h) => ({ document_id: h.document_id, file: h.file_name, where: h.ref, type: h.doc_type, department: h.department, month: h.period_month?.slice(0, 7), read_from_scan_by_ai: h.read_by_ai, text: h.content })));
    }
    case "list_company_documents": {
      let q = supabase.from("fm_documents").select("id, file_name, doc_type, department, period_month, page_count, analysed_at, fm_contractors(name)").eq("workspace_id", ws);
      if (dept) q = q.eq("department", dept);
      if (s("doc_type")) q = q.eq("doc_type", s("doc_type"));
      if (like(s("name_contains"))) q = q.ilike("file_name", `%${like(s("name_contains"))}%`);
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s("month"))) q = q.eq("period_month", `${s("month")}-01`);
      return list(rows(await q.order("created_at", { ascending: false }).limit(LIST + 1)));
    }
    case "read_company_document": {
      if (!isUuid(input.document_id)) return bad("document_id is not valid. Use list_company_documents or search_company_documents to find it.");
      const [doc] = rows(await supabase.from("fm_documents").select("file_name, doc_type, department, period_month, page_count, read_by_ai, truncated, analysis").eq("id", input.document_id).eq("workspace_id", ws));
      if (!doc) return bad("No such document, or this user may not see it.");
      const from = Math.max(0, Math.floor(Number(input.from_position)) || 0);
      const chunks = rows(await supabase.from("fm_document_chunks").select("position, ref, content").eq("document_id", input.document_id).gte("position", from).order("position").limit(60));
      const parts: { where: string; text: string }[] = [];
      let size = 0;
      let next: number | null = null;
      for (const c of chunks) {
        if (parts.length && size + c.content.length > READ_CHARS) {
          next = c.position;
          break;
        }
        size += c.content.length;
        parts.push({ where: c.ref, text: c.content });
      }
      if (next === null && chunks.length === 60) next = chunks[59].position + 1;
      const { analysis, ...info } = doc;
      const a = analysis as ReportAnalysis | null;
      return json({
        ...info,
        ...(a && from === 0 ? { saved_ai_analysis: { ...a, reported_kpis_not_verified: reportedKpis(a), completeness_percent: completeness(a) } } : {}),
        parts,
        next_position: next,
        ...(parts.length || from ? {} : { note: "This file has no readable text." }),
      });
    }
    case "maintenance_kpis": {
      const [from, to] = [day("from"), day("to")];
      if (!from || !to || from > to) return bad("from and to must be dates as YYYY-MM-DD, with from first.");
      const [kpis, contractors, targets, undated, repeat] = await Promise.all([
        kpiRows(supabase, ws, { from, to }),
        supabase.from("fm_contractors").select("id, name").eq("workspace_id", ws),
        supabase.from("fm_settings").select("ppm_target, cm_target").eq("workspace_id", ws).maybeSingle(),
        supabase.rpc("fm_undated", { ws }),
        supabase.rpc("fm_repeat_failures", { ws, p_from: from, p_to: to }),
      ]);
      const names = new Map(rows(contractors).map((c) => [c.id as string, c.name as string]));
      return json({
        period: { from, to },
        source: "The company's own work order records that this user may see. Calculated by the system.",
        formulas: { ppmCompliance: "completed PPM / planned PPM x 100", cmClosureRate: "closed CM / total CM x 100" },
        targets_percent: targets.data ?? "no targets set",
        overall: sumKpis(kpis),
        by_department: [...groupKpis(kpis, "department")].map(([k, v]) => ({ department: k ?? "general", ...v })),
        by_contractor: [...groupKpis(kpis, "contractor_id")].map(([k, v]) => ({ contractor: k ? (names.get(k) ?? "unknown") : "no contractor recorded", ...v })),
        jobs_without_a_date_not_counted: rows(undated)[0] ?? null,
        equipment_with_repeat_failures: rows(repeat),
      });
    }
    case "list_work_orders": {
      let q = supabase
        .from("fm_work_orders")
        .select("reference, title, kind, department, location, priority, status, planned_date, reported_at, responded_at, completed_at, downtime_hours, sla_hours, findings, fm_equipment(tag, name), fm_contractors(name)")
        .eq("workspace_id", ws);
      const kind = s("kind");
      if (kind) q = q.eq("kind", kind);
      if (dept) q = q.eq("department", dept);
      if (s("status") === "overdue") q = q.eq("kind", "ppm").lt("planned_date", today(timeZone)).in("status", ["open", "in_progress"]);
      else if (s("status")) q = q.eq("status", s("status"));
      const search = like(s("search", 80));
      if (search) q = q.or(`title.ilike.%${search}%,reference.ilike.%${search}%`);
      // Planned work counts by its planned date, corrective work by its reported time, as in the KPIs.
      const [from, to] = [day("from"), day("to")];
      if (from || to) {
        const at = (d: string, time: string) => zonedLocalToUtc(`${d}T${time}`, timeZone)?.toISOString() ?? d;
        const ppm = ["kind.eq.ppm", from && `planned_date.gte.${from}`, to && `planned_date.lte.${to}`];
        const cm = ["kind.eq.cm", from && `reported_at.gte.${at(from, "00:00")}`, to && `reported_at.lte.${at(to, "23:59")}`];
        q = q.or([ppm, cm].map((f) => `and(${f.filter(Boolean).join(",")})`).join(","));
      }
      return list(rows(await q.order("planned_date", { ascending: false, nullsFirst: false }).order("reported_at", { ascending: false, nullsFirst: false }).limit(LIST + 1)));
    }
    case "list_observations": {
      let q = supabase
        .from("fm_observations")
        .select("title, detail, department, location, priority, corrective_action, responsible, target_date, status, created_at, fm_equipment(tag, name), fm_contractors(name)")
        .eq("workspace_id", ws);
      if (dept) q = q.eq("department", dept);
      if (s("status") === "not_closed") q = q.neq("status", "closed");
      else if (s("status")) q = q.eq("status", s("status"));
      return list(rows(await q.order("target_date", { nullsFirst: false }).limit(LIST + 1)));
    }
    case "list_equipment": {
      let q = supabase.from("fm_equipment").select("tag, name, department, location, manufacturer, model, operating_limits, status").eq("workspace_id", ws);
      if (dept) q = q.eq("department", dept);
      const search = like(s("search", 80));
      if (search) q = q.or(`tag.ilike.%${search}%,name.ilike.%${search}%`);
      return list(rows(await q.order("tag").limit(LIST + 1)));
    }
    case "create_checklist": {
      const items = (Array.isArray(input.items) ? input.items : []).map((i) => String(i).trim().slice(0, 500)).filter(Boolean).slice(0, MAX_ITEMS);
      if (!s("title") || !items.length) return bad("title and items are required");
      const { data, error } = await supabase
        .from("fm_checklists")
        .insert({ workspace_id: ws, title: s("title", 200), department: dept, items: items.map((t) => ({ text: t, result: null, remark: "" })), source: "assistant", created_by: userId })
        .select("id")
        .single();
      if (error?.code === "42501") return bad("This user may not add records for that department.");
      if (error || !data) throw new Error(error?.message ?? "not saved");
      return { ...json({ saved: true, items: items.length, where: "Facility > Checklists" }), link: `/app/fm/checklists/${data.id}` };
    }
    case "create_observation": {
      if (!s("title")) return bad("title is required");
      const { error } = await supabase
        .from("fm_observations")
        .insert({
          workspace_id: ws,
          title: s("title", 240),
          detail: s("detail", 4000) || null,
          department: dept,
          location: s("location", 200) || null,
          priority: (PRIORITIES as readonly string[]).includes(s("priority")) ? s("priority") : "normal",
          corrective_action: s("corrective_action", 2000) || null,
          responsible: s("responsible", 160) || null,
          target_date: day("target_date") || null,
          source: "assistant",
          created_by: userId,
        })
        .select("id")
        .single();
      if (error?.code === "42501") return bad("This user may not add records for that department.");
      if (error) throw new Error(error.message);
      return { ...json({ saved: true, where: "Facility > Observations" }), link: "/app/fm/observations" };
    }
    default:
      return bad("Unknown tool");
  }
}
