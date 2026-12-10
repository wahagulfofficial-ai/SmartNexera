import { NextResponse } from "next/server";
import { getServerClient } from "@/lib/supabase/server";
import { applyLeadFilters, leadsBase, readLeadFilters } from "@/lib/admin/leads-query";
import { toCsv } from "@/lib/crm/csv";

export const dynamic = "force-dynamic";

const columns = [
  "created_at", "business_name", "name", "email", "whatsapp", "website", "country", "industry", "service", "recommended_service",
  "stage", "score", "score_band", "consent_status", "next_follow_up_at", "estimated_value", "currency", "lead_source_key",
  "message", "notes", "research_summary", "lost_reason", "page_url", "referrer", "utm_source", "utm_medium", "utm_campaign", "locale", "id",
] as const;

export async function GET(request: Request) {
  const supabase = await getServerClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: allowed } = await supabase.rpc("has_permission", { perm: "crm.export" });
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readLeadFilters(sp);
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await applyLeadFilters(leadsBase(supabase, columns.join(",")), filters)
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < 1000) break;
  }
  await supabase.rpc("log_audit", { p_action: "export", p_entity: "leads", p_entity_id: null, p_details: { rows: rows.length, filters } });
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(columns, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smartnexera-leads-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
