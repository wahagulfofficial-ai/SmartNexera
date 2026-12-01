import { NextResponse } from "next/server";
import { getServerClient } from "@/lib/supabase/server";
import { applyLeadFilters, leadsBase, readLeadFilters } from "@/lib/admin/leads-query";

export const dynamic = "force-dynamic";

const columns = [
  "created_at", "name", "business_name", "whatsapp", "email", "industry", "country", "service", "message", "status", "notes",
  "source", "page_url", "referrer", "utm_source", "utm_medium", "utm_campaign", "locale",
] as const;

function csvCell(value: unknown) {
  let s = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const supabase = await getServerClient();
  if (!supabase) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const { data: user } = await supabase.auth.getUser();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!user.user || !isAdmin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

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
  const csv = "﻿" + [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\r\n");
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="smartnexera-leads-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
