"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DOC_TYPES, OBSERVATION_STATUSES, PRIORITIES, WORK_STATUSES, isDepartment } from "@/lib/fm/departments";
import { MAX_ITEMS, itemsFromForm, itemsFromText, type ChecklistItem } from "@/lib/fm/checklist";
import { SECTION_KEYS } from "@/lib/fm/report";
import { FM_BUCKET, isUuid, requireFm } from "@/lib/fm/server";
import { zonedLocalToUtc } from "@/lib/workspace/time";

const str = (fd: FormData, k: string, max = 4000) => String(fd.get(k) ?? "").trim().slice(0, max);
const text = (fd: FormData, k: string, max: number) => str(fd, k, max) || null;
const id = (fd: FormData, k: string) => (isUuid(fd.get(k)) ? String(fd.get(k)) : null);
const department = (fd: FormData) => (isDepartment(fd.get("department")) ? String(fd.get("department")) : null);
const day = (fd: FormData, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(fd, k)) ? str(fd, k) : null);
/** Undefined means "not a valid number", so the form can say so. */
const number = (fd: FormData, k: string) => {
  const v = str(fd, k, 20);
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const pickOne = <T extends string>(list: readonly T[], v: string, fallback: T) => ((list as readonly string[]).includes(v) ? (v as T) : fallback);

/** Goes back to the page with a message. Existing filters in the address are kept. */
function back(path: string, params: Record<string, string>): never {
  const url = new URL(path, "http://app.local");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  redirect(`${url.pathname}${url.search}`);
}

type DbError = { message?: string; code?: string } | null;
function code(err: DbError): string {
  const m = err?.message ?? "";
  if (err?.code === "23505") return "duplicate_record";
  if (/_check/.test(m) && /completed_at|responded_at|fm_work_orders_check/.test(m)) return "dates_order";
  if (/invalid_status/.test(m)) return "invalid_status";
  if (err?.code === "42501" || /forbidden|row-level security/.test(m)) return "forbidden";
  return "error";
}

/** An update that RLS filters out changes no row and gives no error, so check that a row came back. */
function finish(path: string, r: { data: unknown[] | null; error: DbError }): never {
  if (r.error) back(path, { error: code(r.error) });
  if (!r.data?.length) back(path, { error: "forbidden" });
  revalidatePath("/app/fm", "layout");
  back(path, { saved: "1" });
}

/* ----------------------------- Maintenance ----------------------------- */

export async function saveJob(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const jobId = id(fd, "id");
  const path = jobId ? `/app/fm/maintenance/${jobId}` : "/app/fm/maintenance";
  const title = str(fd, "title", 240);
  const downtime = number(fd, "downtime");
  const sla = number(fd, "sla");
  if (!title || downtime === undefined || sla === undefined || sla === 0) back(path, { error: "validation" });
  const at = (k: string) => (str(fd, k) ? zonedLocalToUtc(str(fd, k), workspace.timeZone)?.toISOString() ?? null : null);
  const status = pickOne(WORK_STATUSES, str(fd, "status"), "open");
  const values = {
    kind: pickOne(["ppm", "cm"] as const, str(fd, "kind"), "ppm"),
    reference: text(fd, "reference", 80),
    title,
    department: department(fd),
    equipment_id: id(fd, "equipment"),
    contractor_id: id(fd, "contractor"),
    location: text(fd, "location", 200),
    priority: pickOne(PRIORITIES, str(fd, "priority"), "normal"),
    status,
    planned_date: day(fd, "planned"),
    reported_at: at("reported"),
    responded_at: at("responded"),
    completed_at: at("completed"),
    downtime_hours: downtime,
    sla_hours: sla,
    findings: text(fd, "findings", 4000),
    assigned_to: id(fd, "assignee"),
  };
  finish(
    path,
    jobId
      ? await supabase.from("fm_work_orders").update(values).eq("id", jobId).select("id")
      : await supabase.from("fm_work_orders").insert({ ...values, workspace_id: workspace.id }).select("id"),
  );
}

/* ----------------------------- Observations ---------------------------- */

export async function saveObservation(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const rowId = id(fd, "id");
  const path = "/app/fm/observations";
  const title = str(fd, "title", 240);
  if (!title) back(path, { error: "validation" });
  const status = pickOne(OBSERVATION_STATUSES, str(fd, "status"), "open");
  const values = {
    title,
    detail: text(fd, "detail", 4000),
    department: department(fd),
    equipment_id: id(fd, "equipment"),
    contractor_id: id(fd, "contractor"),
    location: text(fd, "location", 200),
    priority: pickOne(PRIORITIES, str(fd, "priority"), "normal"),
    corrective_action: text(fd, "action", 2000),
    responsible: text(fd, "responsible", 160),
    target_date: day(fd, "target"),
    status,
    closed_at: status === "closed" ? new Date().toISOString() : null,
  };
  finish(
    path,
    rowId
      ? await supabase.from("fm_observations").update(values).eq("id", rowId).select("id")
      : await supabase.from("fm_observations").insert({ ...values, workspace_id: workspace.id }).select("id"),
  );
}

/* ------------------------ Equipment, contractors ------------------------ */

export async function saveEquipment(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const rowId = id(fd, "id");
  const path = "/app/fm/equipment";
  const tag = str(fd, "tag", 80);
  const name = str(fd, "name", 160);
  if (!tag || !name) back(path, { error: "validation" });
  const values = {
    tag,
    name,
    department: department(fd),
    location: text(fd, "location", 200),
    manufacturer: text(fd, "manufacturer", 120),
    model: text(fd, "model", 120),
    operating_limits: text(fd, "limits", 2000),
    status: pickOne(["in_service", "standby", "out_of_service"] as const, str(fd, "status"), "in_service"),
  };
  finish(
    path,
    rowId
      ? await supabase.from("fm_equipment").update(values).eq("id", rowId).select("id")
      : await supabase.from("fm_equipment").insert({ ...values, workspace_id: workspace.id }).select("id"),
  );
}

export async function saveContractor(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const rowId = id(fd, "id");
  const path = "/app/fm/contractors";
  const name = str(fd, "name", 160);
  if (name.length < 2) back(path, { error: "validation" });
  const values = {
    name,
    department: department(fd),
    contact: text(fd, "contact", 300),
    notes: text(fd, "notes", 2000),
    is_active: str(fd, "active") !== "0",
  };
  finish(
    path,
    rowId
      ? await supabase.from("fm_contractors").update(values).eq("id", rowId).select("id")
      : await supabase.from("fm_contractors").insert({ ...values, workspace_id: workspace.id }).select("id"),
  );
}

/** Deletes one record. The database allows this for managers only. */
export async function deleteRecord(fd: FormData) {
  const { supabase } = await requireFm();
  const kinds = {
    job: ["fm_work_orders", "/app/fm/maintenance"],
    observation: ["fm_observations", "/app/fm/observations"],
    equipment: ["fm_equipment", "/app/fm/equipment"],
    contractor: ["fm_contractors", "/app/fm/contractors"],
    checklist: ["fm_checklists", "/app/fm/checklists"],
    report: ["fm_reports", "/app/fm/reports"],
  } as const;
  const kind = str(fd, "kind") as keyof typeof kinds;
  const rowId = id(fd, "id");
  if (!Object.hasOwn(kinds, kind) || !rowId) back("/app/fm", { error: "validation" });
  const [table, path] = kinds[kind];
  finish(path, await supabase.from(table).delete().eq("id", rowId).select("id"));
}

/* ------------------------------ Documents ------------------------------ */

export async function saveDocument(fd: FormData) {
  const { supabase } = await requireFm();
  const rowId = id(fd, "id");
  if (!rowId) back("/app/fm/documents", { error: "validation" });
  const month = str(fd, "month", 7);
  finish(
    `/app/fm/documents/${rowId}`,
    await supabase
      .from("fm_documents")
      .update({
        doc_type: pickOne(DOC_TYPES, str(fd, "docType"), "other"),
        department: department(fd),
        contractor_id: id(fd, "contractor"),
        period_month: /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) ? `${month}-01` : null,
        // A person has now checked these fields.
        classified_by_ai: false,
      })
      .eq("id", rowId)
      .select("id"),
  );
}

export async function deleteDocument(fd: FormData) {
  const { supabase, user, isManager, canWrite } = await requireFm();
  const rowId = id(fd, "id");
  const { data: doc } = rowId ? await supabase.from("fm_documents").select("storage_path, uploaded_by").eq("id", rowId).maybeSingle() : { data: null };
  if (!rowId || !doc || !canWrite || !(isManager || doc.uploaded_by === user.id)) back("/app/fm/documents", { error: "forbidden" });
  // The file first: storage access follows the row.
  const { error } = await supabase.storage.from(FM_BUCKET).remove([doc.storage_path]);
  if (error) back(`/app/fm/documents/${rowId}`, { error: "error" });
  finish("/app/fm/documents", await supabase.from("fm_documents").delete().eq("id", rowId).select("id"));
}

/* ------------------------------ Checklists ----------------------------- */

export async function createChecklist(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const title = str(fd, "title", 200);
  const items = itemsFromText(str(fd, "items", 40_000));
  if (!title || !items.length) back("/app/fm/checklists", { error: "validation" });
  const { data, error } = await supabase
    .from("fm_checklists")
    .insert({ workspace_id: workspace.id, title, items, department: department(fd), equipment_id: id(fd, "equipment") })
    .select("id")
    .single();
  if (error || !data) back("/app/fm/checklists", { error: code(error) });
  revalidatePath("/app/fm/checklists");
  redirect(`/app/fm/checklists/${data.id}`);
}

export async function saveChecklist(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const rowId = id(fd, "id");
  const { data: row } = rowId ? await supabase.from("fm_checklists").select("*").eq("id", rowId).maybeSingle() : { data: null };
  if (!rowId || !row) back("/app/fm/checklists", { error: "forbidden" });
  const path = `/app/fm/checklists/${rowId}`;
  const action = str(fd, "action");
  if (action === "reopen") finish(path, await supabase.from("fm_checklists").update({ status: "open" }).eq("id", rowId).select("id"));
  if (row.status === "completed" && action !== "observations") back(path, { error: "validation" });

  if (action === "observations") {
    const failed = (row.items as ChecklistItem[]).filter((i) => i.result === "not_ok");
    if (!failed.length) back(path, { error: "validation" });
    // Pressing the button twice must not create the same observation twice.
    const { data: existing } = await supabase.from("fm_observations").select("title").eq("workspace_id", workspace.id).eq("source", "checklist").like("detail", `%[${rowId}]%`);
    const known = new Set((existing ?? []).map((o) => o.title as string));
    const fresh = failed.filter((i) => !known.has(i.text.slice(0, 240)));
    if (fresh.length) {
      const { error } = await supabase.from("fm_observations").insert(
        fresh.map((i) => ({
          workspace_id: workspace.id,
          title: i.text.slice(0, 240),
          detail: `${i.remark ? `${i.remark}\n` : ""}${row.title} [${rowId}]`,
          department: row.department,
          equipment_id: row.equipment_id,
          location: row.location,
          source: "checklist",
        })),
      );
      if (error) back(path, { error: code(error) });
    }
    revalidatePath("/app/fm", "layout");
    back("/app/fm/observations", { saved: "1" });
  }

  const items = [
    ...itemsFromForm(row.items as ChecklistItem[], (k) => str(fd, k, 500)).filter((_, i) => fd.get(`remove-${i}`) !== "1"),
    ...itemsFromText(str(fd, "newItems", 20_000)),
  ].slice(0, MAX_ITEMS);
  finish(
    path,
    await supabase
      .from("fm_checklists")
      .update({
        title: str(fd, "title", 200) || row.title,
        items,
        location: text(fd, "location", 200),
        inspection_date: day(fd, "date"),
        inspector: text(fd, "inspector", 120),
        status: action === "complete" ? "completed" : "open",
      })
      .eq("id", rowId)
      .select("id"),
  );
}

/* ------------------------------- Reports ------------------------------- */

export async function saveReport(fd: FormData) {
  const { supabase } = await requireFm();
  const rowId = id(fd, "id");
  if (!rowId) back("/app/fm/reports", { error: "validation" });
  const path = `/app/fm/reports/${rowId}`;
  const title = str(fd, "title", 200);
  if (!title) back(path, { error: "validation" });
  const sections = SECTION_KEYS.map((key) => ({ key, body: str(fd, `section-${key}`, 12_000) }));
  const r = await supabase
    .from("fm_reports")
    .update({
      title,
      report_no: text(fd, "reportNo", 60),
      revision: str(fd, "revision", 20) || "0",
      site_name: text(fd, "siteName", 160),
      project_name: text(fd, "projectName", 160),
      client_name: text(fd, "clientName", 160),
      prepared_by: text(fd, "preparedBy", 120),
      sections,
    })
    .eq("id", rowId)
    .eq("status", "draft")
    .select("id");
  if (r.error || !r.data?.length || str(fd, "action") !== "submit") finish(path, r);
  const { error } = await supabase.rpc("fm_review_report", { p_report: rowId, p_action: "submit" });
  if (error) back(path, { error: code(error) });
  revalidatePath("/app/fm", "layout");
  back(path, { saved: "1" });
}

export async function reviewReport(fd: FormData) {
  const { supabase } = await requireFm();
  const rowId = id(fd, "id");
  const action = str(fd, "action");
  if (!rowId || !["approve", "return"].includes(action)) back("/app/fm/reports", { error: "validation" });
  const { error } = await supabase.rpc("fm_review_report", { p_report: rowId, p_action: action, p_note: str(fd, "note", 1000) });
  if (error) back(`/app/fm/reports/${rowId}`, { error: code(error) });
  revalidatePath("/app/fm", "layout");
  back(`/app/fm/reports/${rowId}`, { saved: "1" });
}

/* ------------------------------- Settings ------------------------------ */

export async function saveFmSettings(fd: FormData) {
  const { supabase, workspace } = await requireFm();
  const path = "/app/fm/settings";
  const target = (k: string) => {
    const n = number(fd, k);
    return n === undefined || (n !== null && n > 100) ? back(path, { error: "validation" }) : n;
  };
  const logo = (k: string) => {
    const v = String(fd.get(k) ?? "");
    if (!v) return null;
    if (!/^data:image\/png;base64,iVBOR[A-Za-z0-9+/=]+$/.test(v) || v.length > 400_000) back(path, { error: "validation" });
    return v;
  };
  finish(
    path,
    await supabase
      .from("fm_settings")
      .upsert({
        workspace_id: workspace.id,
        ppm_target: target("ppmTarget"),
        cm_target: target("cmTarget"),
        site_name: text(fd, "siteName", 160),
        project_name: text(fd, "projectName", 160),
        client_name: text(fd, "clientName", 160),
        company_logo: logo("companyLogo"),
        client_logo: logo("clientLogo"),
      })
      .select("workspace_id"),
  );
}
