import { NextResponse } from "next/server";
import { getAppLocale } from "@/lib/workspace/context";
import { AiError } from "@/lib/fm/ai";
import { analyseReport } from "@/lib/fm/ingest";
import { fmApi, isUuid } from "@/lib/fm/server";

export const maxDuration = 300;
const MAX_CHARS = 160_000;

export async function POST(_request: Request, ctx: RouteContext<"/api/workspace/fm/documents/[id]/analyse">) {
  const { id } = await ctx.params;
  const api = await fmApi({ write: true, limit: { key: "analyse", max: 20, minutes: 60 } });
  if (api instanceof NextResponse) return api;
  const { supabase, ws, userId } = api;
  const { data: doc } = isUuid(id) ? await supabase.from("fm_documents").select("id, file_name, truncated, uploaded_by").eq("id", id).maybeSingle() : { data: null };
  if (!doc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // Same rule as the database: only the uploader or a manager can change a document.
  if (!api.isManager && doc.uploaded_by !== userId) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { data: chunks } = await supabase.from("fm_document_chunks").select("ref, content").eq("document_id", id).order("position").limit(500);
  if (!chunks?.length) return NextResponse.json({ error: "empty" }, { status: 422 });
  const text = chunks.map((c) => `[${c.ref}]\n${c.content}`).join("\n");

  try {
    const analysis = await analyseReport({
      fileName: doc.file_name as string,
      text: text.slice(0, MAX_CHARS),
      truncated: (doc.truncated as boolean) || text.length > MAX_CHARS,
      language: await getAppLocale(),
      owner: { workspaceId: ws, userId },
    });
    const { data: saved, error } = await supabase
      .from("fm_documents")
      .update({ analysis, analysed_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error || !saved?.length) return NextResponse.json({ error: "forbidden" }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AiError) return NextResponse.json({ error: "ai_unavailable" }, { status: 502 });
    throw err;
  }
}
