import { NextResponse } from "next/server";
import { fmApi, FM_BUCKET, isUuid } from "@/lib/fm/server";

/** Opens the original document through a link that works for one minute. */
export async function GET(_request: Request, ctx: RouteContext<"/api/workspace/fm/documents/[id]/file">) {
  const { id } = await ctx.params;
  const api = await fmApi();
  if (api instanceof NextResponse) return api;
  const { data: doc } = isUuid(id)
    ? await api.supabase.from("fm_documents").select("file_name, storage_path").eq("id", id).maybeSingle()
    : { data: null };
  if (!doc) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { data: signed, error } = await api.supabase.storage
    .from(FM_BUCKET)
    .createSignedUrl(doc.storage_path as string, 60, { download: doc.file_name as string });
  if (error || !signed?.signedUrl) {
    console.error("[fm-documents] signed url failed", error?.message);
    return NextResponse.json({ error: "storage" }, { status: 500 });
  }
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
}
