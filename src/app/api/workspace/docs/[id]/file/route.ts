import { NextResponse } from "next/server";
import { DocError, readLink } from "@/lib/docmaster/engine";
import { docsApi, log, problem, readableDoc } from "@/lib/docmaster/server";
import { versionRow } from "@/lib/docmaster/jobs";
import { cleanTitle } from "@/lib/docmaster/formats";

/** Sends the browser to a link that works for a minute. ?v= version, ?as= another format, ?preview=1 for the page view. */
export async function GET(request: Request, ctx: RouteContext<"/api/workspace/docs/[id]/file">) {
  const who = await docsApi({ limit: { key: "file", max: 300, minutes: 10 } });
  if (who instanceof NextResponse) return who;
  try {
    const q = new URL(request.url).searchParams;
    const doc = await readableDoc(who, (await ctx.params).id);
    const { data } = await who.supabase.from("dm_versions").select("exports").eq("document_id", doc.id).eq("number", Number(q.get("v")) || doc.current_version).maybeSingle();
    const v = await versionRow(doc.id, Number(q.get("v")) || doc.current_version);
    const go = (url: string) => NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
    if (q.get("preview")) {
      if (!v.preview_path) throw new DocError("not_found", "not_found");
      return go(await readLink(v.preview_path, 60));
    }
    const as = q.get("as") ?? v.ext;
    const path = as === v.ext ? v.file_path : (data?.exports as Record<string, { path: string }> | null)?.[as]?.path;
    if (!path) throw new DocError("not_found", "not_found");
    await log(who, "download", doc, { version: v.number, format: as });
    return go(await readLink(path, 60, `${cleanTitle(doc.title)}${v.number > 1 ? ` v${v.number}` : ""}.${as}`));
  } catch (e) {
    return problem(e);
  }
}
