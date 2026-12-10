import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { requirePermission } from "@/lib/admin/auth";
import { CONTACTED_STAGES, INTERESTED_STAGES, QUALIFIED_STAGES, SALES_STAGES } from "@/lib/crm/stages";
import { Card, Flash, PageHeader } from "@/components/admin/ui";
import { ScoreBadge, StageBadge, qatarDate } from "@/components/admin/crm";

type Row = { stage: string; country: string | null; industry: string | null; lead_source_key: string | null; created_at: string };

/** Start of today in Qatar (UTC+3), as an ISO string. */
function startOfQatarDay() {
  const now = new Date(Date.now() + 3 * 3600e3);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 3 * 3600e3).toISOString();
}

/** Leads per month for the last 6 months, in Qatar time. */
function monthlyCounts(rows: Row[]): [string, number][] {
  const now = new Date(Date.now() + 3 * 3600e3);
  const out: [string, number][] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
    out.push([label, rows.filter((r) => new Date(new Date(r.created_at).getTime() + 3 * 3600e3).toISOString().slice(0, 7) === key).length]);
  }
  return out;
}

function tally(rows: Row[], key: keyof Row, limit = 6) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = (r[key] as string | null)?.trim() || "Not set";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

function Bars({ title, data, total }: { title: string; data: [string, number][]; total: number }) {
  return (
    <Card>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {data.length === 0 && <p className="text-sm text-slate-500">No data yet.</p>}
      <ul className="space-y-2">
        {data.map(([label, n]) => (
          <li key={label} className="text-sm">
            <div className="flex justify-between gap-2"><span className="truncate text-slate-300">{label}</span><span className="font-semibold">{n}</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-white/5">
              <div className="h-1.5 rounded-full bg-cyan/70" style={{ width: `${total && n ? Math.max(3, (n / total) * 100) : 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function AdminOverview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requirePermission("crm.read");
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const head = () => supabase.from("leads").select("id", { count: "exact", head: true });

  const [total, today, qualified, hot, contacted, interested, demos, proposals, won, due, rowsRes, recent, sources] = await Promise.all([
    count(head()),
    count(head().gte("created_at", startOfQatarDay())),
    count(head().in("stage", QUALIFIED_STAGES)),
    count(head().eq("score_band", "hot").not("stage", "in", "(won,lost,not_interested,opted_out)")),
    count(head().in("stage", CONTACTED_STAGES)),
    count(head().in("stage", INTERESTED_STAGES)),
    count(head().eq("stage", "demo_booked")),
    count(head().in("stage", ["proposal_sent", "negotiation"])),
    count(head().eq("stage", "won")),
    count(head().lte("next_follow_up_at", new Date().toISOString()).not("stage", "in", "(won,lost,not_interested,opted_out)")),
    supabase.from("leads").select("stage, country, industry, lead_source_key, created_at").order("created_at", { ascending: false }).limit(5000),
    supabase.from("leads").select("id, name, business_name, service, stage, score, created_at").order("created_at", { ascending: false }).limit(8),
    supabase.from("lead_sources").select("key, label"),
  ]);
  const rows = (rowsRes.data ?? []) as Row[];
  const sourceLabel = new Map((sources.data ?? []).map((s) => [s.key as string, s.label as string]));
  const bySource = tally(rows.map((r) => ({ ...r, lead_source_key: sourceLabel.get(r.lead_source_key ?? "") ?? r.lead_source_key })), "lead_source_key");
  const stageCounts = SALES_STAGES.map((s) => [s.key, rows.filter((r) => r.stage === s.key).length] as const);

  const months = monthlyCounts(rows);

  const cards: { label: string; value: number | string; href?: string; tone?: string; note?: string }[] = [
    { label: "Total leads", value: total, href: "/admin/leads" },
    { label: "New leads today", value: today, href: "/admin/leads", tone: "text-cyan" },
    { label: "Qualified leads", value: qualified, href: "/admin/leads?stage=qualified" },
    { label: "Hot leads (open)", value: hot, href: "/admin/leads?band=hot&stage=open", tone: "text-red-300" },
    { label: "Contacted prospects", value: contacted, href: "/admin/leads?stage=contacted" },
    { label: "Interested customers", value: interested, href: "/admin/leads?stage=interested" },
    { label: "Demos booked", value: demos, href: "/admin/leads?stage=demo_booked" },
    { label: "Quotations sent", value: proposals, href: "/admin/leads?stage=proposal_sent" },
    { label: "Deals won", value: won, href: "/admin/leads?stage=won", tone: "text-emerald-300" },
    { label: "Total revenue", value: "—", note: "From recorded payments (Phase 4)" },
    { label: "Monthly recurring revenue", value: "—", note: "From active subscriptions (Phase 4)" },
    { label: "Pending approvals", value: "—", note: "Approval centre (Phase 4)" },
  ];

  return (
    <>
      <PageHeader title="Overview" />
      <Flash searchParams={sp} />
      {due > 0 && (
        <Link href="/admin/leads?followUp=due&sort=follow_up" className="mb-5 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 hover:bg-amber-500/15">
          <AlertCircle className="h-4 w-4" /> {due} follow-up{due === 1 ? " is" : "s are"} due or overdue
        </Link>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const inner = (
            <>
              <p className="text-sm text-slate-400">{c.label}</p>
              <p className={`mt-1 text-3xl font-bold ${c.tone ?? ""} ${c.note ? "text-slate-600" : ""}`}>{c.value}</p>
              {c.note && <p className="mt-1 text-xs text-slate-500">{c.note}</p>}
            </>
          );
          return c.href ? (
            <Link key={c.label} href={c.href} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-cyan/40">{inner}</Link>
          ) : (
            <Card key={c.label}>{inner}</Card>
          );
        })}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Recent leads</h2>
            <Link href="/admin/leads" className="text-sm text-cyan hover:underline">View all</Link>
          </div>
          <ul className="divide-y divide-white/5">
            {(recent.data ?? []).map((l) => (
              <li key={l.id}>
                <Link href={`/admin/leads/${l.id}`} className="flex items-center justify-between gap-3 py-3 hover:text-cyan">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{l.business_name || l.name}</span>
                    <span className="block truncate text-xs text-slate-500">{[l.service, qatarDate(l.created_at)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2"><ScoreBadge score={l.score} /><StageBadge stage={l.stage} /></span>
                </Link>
              </li>
            ))}
            {!recent.data?.length && <li className="py-6 text-center text-sm text-slate-500">No leads yet.</li>}
          </ul>
        </Card>
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Pipeline</h2>
            <Link href="/admin/pipeline" className="text-sm text-cyan hover:underline">Board</Link>
          </div>
          <ul className="space-y-1.5">
            {stageCounts.map(([k, n]) => (
              <li key={k} className="flex items-center justify-between text-sm">
                <Link href={`/admin/leads?stage=${k}`}><StageBadge stage={k} /></Link>
                <span className="font-semibold">{n}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Bars title="Leads by industry" data={tally(rows, "industry")} total={rows.length} />
        <Bars title="Leads by country" data={tally(rows, "country")} total={rows.length} />
        <Bars title="Lead sources" data={bySource} total={rows.length} />
        <Bars title="Leads per month" data={months} total={Math.max(1, ...months.map((m) => m[1]))} />
      </div>
      {rows.length >= 5000 && <p className="mt-3 text-xs text-slate-500">Charts use the latest 5,000 leads.</p>}
    </>
  );
}
