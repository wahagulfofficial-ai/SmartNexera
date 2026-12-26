import { NextResponse } from "next/server";
import { AttachmentError, extractFile } from "@/lib/workspace/attachments";
import { parseCsv, readWorkOrders, type ImportProblem, type ImportResult, type ImportRow } from "@/lib/fm/import";
import { fmApi } from "@/lib/fm/server";

export const maxDuration = 120;
const MAX_ROWS = 3000;

type Problem = Omit<ImportProblem, "reason"> & { reason: ImportProblem["reason"] | "not_saved" };

/** Imports a PPM or CM list. Rows that cannot be read or saved are returned with the reason. */
export async function POST(request: Request) {
  const api = await fmApi({ write: true, limit: { key: "import", max: 20, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { supabase, ws, timeZone } = api;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "validation" }, { status: 422 });
  const kind = form?.get("kind");
  const opts = { timeZone, defaultKind: kind === "ppm" || kind === "cm" ? kind : null } as const;

  let result: ImportResult = { rows: [], problems: [], missing: ["Title"] };
  try {
    const f = await extractFile(file);
    if (f.fileType === "csv") result = readWorkOrders(parseCsv(f.text ?? ""), opts);
    else if (f.fileType === "xlsx") {
      for (const sheet of (f.text ?? "").split(/^## Sheet: .*$/m).slice(1)) {
        result = readWorkOrders(sheet.trim().split("\n").map((l) => l.split(" | ")), opts);
        if (!result.missing.length) break;
      }
    } else return NextResponse.json({ error: "unsupported" }, { status: 422 });
    if (f.truncated) return NextResponse.json({ error: "too_large" }, { status: 422 });
  } catch (err) {
    if (err instanceof AttachmentError) return NextResponse.json({ error: err.code }, { status: 422 });
    throw err;
  }
  if (result.missing.length) return NextResponse.json({ error: "missing_column", column: result.missing[0] }, { status: 422 });
  if (result.rows.length > MAX_ROWS) return NextResponse.json({ error: "too_large" }, { status: 422 });

  // Match names against the company's own lists. Unknown names are reported, not created.
  const [{ data: contractors }, { data: equipment }] = await Promise.all([
    supabase.from("fm_contractors").select("id, name").eq("workspace_id", ws),
    supabase.from("fm_equipment").select("id, tag").eq("workspace_id", ws).limit(5000),
  ]);
  const byName = new Map((contractors ?? []).map((c) => [String(c.name).toLowerCase(), c.id as string]));
  const byTag = new Map((equipment ?? []).map((e) => [String(e.tag).toLowerCase(), e.id as string]));
  const unmatched = new Set<string>();
  const find = (map: Map<string, string>, name: string | null) => {
    if (!name) return null;
    const id = map.get(name.toLowerCase());
    if (!id) unmatched.add(name);
    return id ?? null;
  };

  const existing = new Map<string, string>();
  const key = (r: { kind: string; reference: string | null }) => `${r.kind}:${r.reference?.toLowerCase()}`;
  const references = [...new Set(result.rows.flatMap((r) => (r.reference ? [r.reference] : [])))];
  if (references.length) {
    for (let from = 0; ; from += 1000) {
      const { data } = await supabase
        .from("fm_work_orders")
        .select("id, kind, reference")
        .eq("workspace_id", ws)
        .not("reference", "is", null)
        .order("id")
        .range(from, from + 999);
      for (const w of data ?? []) existing.set(key(w as { kind: string; reference: string }), w.id as string);
      if ((data?.length ?? 0) < 1000) break;
    }
  }

  const toRow = (r: ImportRow) => ({
    workspace_id: ws,
    kind: r.kind,
    reference: r.reference,
    title: r.title,
    department: r.department,
    equipment_id: find(byTag, r.equipmentTag),
    contractor_id: find(byName, r.contractor),
    location: r.location,
    priority: r.priority,
    status: r.status,
    planned_date: r.plannedDate,
    reported_at: r.reportedAt,
    responded_at: r.respondedAt,
    completed_at: r.completedAt,
    downtime_hours: r.downtimeHours,
    sla_hours: r.slaHours,
    findings: r.findings,
  });
  const problems: Problem[] = [...result.problems];
  const notSaved = (r: ImportRow) => problems.push({ row: 0, reason: "not_saved", value: r.reference ? `${r.reference} ${r.title}` : r.title });
  let added = 0;
  let updated = 0;

  // A reference that appears twice in the file: the last row wins.
  const latest = new Map(result.rows.filter((r) => r.reference).map((r) => [key(r), r]));
  const rows = result.rows.filter((r) => !r.reference || latest.get(key(r)) === r);
  const fresh = rows.filter((r) => !r.reference || !existing.has(key(r)));
  for (let i = 0; i < fresh.length; i += 200) {
    const batch = fresh.slice(i, i + 200);
    const { error } = await supabase.from("fm_work_orders").insert(batch.map((r) => ({ ...toRow(r), source: "import" })));
    if (!error) {
      added += batch.length;
      continue;
    }
    // One bad row fails the batch, so find out which.
    for (const r of batch) {
      const { error: one } = await supabase.from("fm_work_orders").insert({ ...toRow(r), source: "import" });
      if (one) notSaved(r);
      else added++;
    }
  }
  const changes = rows.filter((r) => r.reference && existing.has(key(r)));
  for (let i = 0; i < changes.length; i += 20) {
    await Promise.all(
      changes.slice(i, i + 20).map(async (r) => {
        // An empty cell keeps what is already recorded.
        const values = Object.fromEntries(Object.entries(toRow(r)).filter(([, v]) => v !== null));
        const { data, error } = await supabase.from("fm_work_orders").update(values).eq("id", existing.get(key(r))!).select("id");
        if (error || !data?.length) notSaved(r);
        else updated++;
      }),
    );
  }
  return NextResponse.json({ added, updated, problems: problems.slice(0, 50), problemCount: problems.length, unmatched: [...unmatched].slice(0, 30) });
}
