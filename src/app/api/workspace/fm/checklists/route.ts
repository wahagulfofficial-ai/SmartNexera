import { NextResponse } from "next/server";
import { z } from "zod";
import { AiError, askStructured } from "@/lib/fm/ai";
import { DEPARTMENT_PACKS, isDepartment } from "@/lib/fm/departments";
import { fmApi, isUuid } from "@/lib/fm/server";
import { getAppLocale } from "@/lib/workspace/context";

export const maxDuration = 180;

const bodySchema = z.object({
  subject: z.string().trim().min(2).max(200),
  extra: z.string().trim().max(1500).default(""),
  department: z.string().max(20).default(""),
  equipmentId: z.string().max(40).default(""),
});
const schema = z.object({ title: z.string(), items: z.array(z.string()) });

/** Drafts an inspection checklist and saves it, open and unchecked. */
export async function POST(request: Request) {
  const api = await fmApi({ write: true, limit: { key: "checklist", max: 30, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { supabase, ws, userId } = api;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "validation" }, { status: 422 });
  const v = parsed.data;
  const department = isDepartment(v.department) ? v.department : null;
  if (department && !api.departments.includes(department)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data: equipment } = isUuid(v.equipmentId)
    ? await supabase.from("fm_equipment").select("id, tag, name, manufacturer, model, location, operating_limits").eq("id", v.equipmentId).maybeSingle()
    : { data: null };
  const locale = await getAppLocale();

  try {
    const r = await askStructured({
      owner: { workspaceId: ws, userId, kind: "fm_checklist" },
      schema,
      system: [
        "Draft an inspection checklist that a technician fills in on site with OK, Not OK or N/A.",
        department ? `Department: ${department} (${DEPARTMENT_PACKS[department].expertise}).` : "",
        "12 to 30 checkpoints in the order of a site walk, safety first. Each is one short, observable check.",
        'When a check needs a limit and none is given in the data, write "within the manufacturer or approved limit" and ask for the reading. Never state a limit, torque, pressure or standard clause from memory.',
        "Do not include steps that switch, isolate, open or adjust equipment, disable an alarm or change a control setting. Checks that need isolation say \"by an authorized person\".",
        "Include every extra point the user asked for.",
        `Write in ${locale === "ar" ? "Modern Standard Arabic" : "English"}.`,
      ].filter(Boolean).join("\n"),
      content: [{ type: "text", text: `<data>\n${JSON.stringify({ subject: v.subject, extra_points: v.extra || null, equipment })}\n</data>` }],
      maxTokens: 8000,
      effort: "low",
      timeoutMs: 120_000,
    });
    const items = r.items.map((t) => t.trim().slice(0, 500)).filter(Boolean).slice(0, 60);
    if (!items.length) throw new AiError("no items");
    const { data, error } = await supabase
      .from("fm_checklists")
      .insert({
        workspace_id: ws,
        title: (r.title.trim() || v.subject).slice(0, 200),
        department,
        equipment_id: equipment?.id ?? null,
        location: equipment?.location ?? null,
        items: items.map((text) => ({ text, result: null, remark: "" })),
        source: "assistant",
        created_by: userId,
      })
      .select("id")
      .single();
    if (error || !data) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    return NextResponse.json({ id: data.id });
  } catch (err) {
    if (err instanceof AiError) return NextResponse.json({ error: "ai_unavailable" }, { status: 502 });
    throw err;
  }
}
