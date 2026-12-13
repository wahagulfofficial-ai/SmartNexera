import { NextResponse } from "next/server";
import { getServerClient } from "@/lib/supabase/server";
import { ASSISTANT_BUCKET } from "@/lib/workspace/assistant-files";

/**
 * Download a file the assistant created. The row and the storage object are
 * both read with the user's own session, so row-level security decides:
 * only the author of the chat can get the file. The browser is sent to a
 * signed link that works for one minute.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/workspace/files/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const supabase = await getServerClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: file } = await supabase.from("assistant_files").select("file_name, storage_path").eq("id", id).maybeSingle();
  if (!file) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const { data: signed, error } = await supabase.storage
    .from(ASSISTANT_BUCKET)
    .createSignedUrl(file.storage_path as string, 60, { download: file.file_name as string });
  if (error || !signed?.signedUrl) {
    console.error("[ws-files] signed url failed", error?.message);
    return NextResponse.json({ error: "storage" }, { status: 500 });
  }
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { "Cache-Control": "no-store" } });
}
