import { NextResponse } from "next/server";
import { getServerClient } from "@/lib/supabase/server";
import { reportToPdf, reportToXlsx } from "@/lib/seo/report-files";
import type { ReportData } from "@/lib/seo/report";

/** Downloads a stored report as PDF or Excel. RLS decides who may read it (clients: shared reports only). */
export async function GET(request: Request, ctx: RouteContext<"/api/seo/reports/[id]">) {
  const { id } = await ctx.params;
  const format = new URL(request.url).searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const supabase = await getServerClient();
  if (!supabase || !/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: row } = await supabase.from("seo_reports").select("data, kind, period_end").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const data = row.data as ReportData;
  const slug = `${data.website.name}-${row.kind}-report-${row.period_end}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const bytes = format === "xlsx" ? await reportToXlsx(data) : await reportToPdf(data);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "content-type": format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "content-disposition": `attachment; filename="${slug}.${format}"`,
      "cache-control": "private, no-store",
    },
  });
}
