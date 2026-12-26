import { NextResponse } from "next/server";
import { getAppLocale } from "@/lib/workspace/context";
import { departmentLabel } from "@/lib/fm/departments";
import { getFmDictionary } from "@/lib/fm/i18n";
import { fmApi, isUuid } from "@/lib/fm/server";
import { fileResponse, writeXlsx } from "@/lib/fm/xlsx";
import type { ChecklistItem } from "@/lib/fm/checklist";

export async function GET(_request: Request, ctx: RouteContext<"/api/workspace/fm/checklists/[id]/export">) {
  const { id } = await ctx.params;
  const api = await fmApi({ limit: { key: "export", max: 60, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { data: c } = isUuid(id) ? await api.supabase.from("fm_checklists").select("*, fm_equipment(tag, name)").eq("id", id).maybeSingle() : { data: null };
  if (!c) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const locale = await getAppLocale();
  const f = getFmDictionary(locale);
  const t = f.checklists;
  const items = c.items as ChecklistItem[];
  const info: [string, string][] = [
    [f.common.department, departmentLabel(c.department, locale)],
    [f.common.equipment, c.fm_equipment ? `${c.fm_equipment.tag} · ${c.fm_equipment.name}` : ""],
    [f.common.location, c.location ?? ""],
    [t.date, c.inspection_date ?? ""],
    [t.inspector, c.inspector ?? ""],
    [f.common.status, t.statuses[c.status as "open"]],
  ];
  const rows = [[c.title as string], ...info, [], ["#", f.common.title, f.common.status, t.remark], ...items.map((i, n) => [n + 1, i.text, i.result ? t.results[i.result] : "", i.remark ?? ""])];
  const file = await writeXlsx([{ name: f.tabs.checklists, rows, widths: [16, 70, 14, 45], headings: [1, info.length + 3], rtl: locale === "ar" }]);
  return fileResponse(file, `${String(c.title).replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim().slice(0, 100) || "checklist"}.xlsx`);
}
