import Link from "next/link";
import { deskSettings, requireDesk } from "@/lib/desk/server";
import { addDays } from "@/lib/desk/time";
import { zonedLocalToUtc } from "@/lib/workspace/time";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Card } from "@/components/admin/ui";
import { DeskFlash, REQUEST_COLUMNS, RequestCard, serviceName, type RequestRow } from "./ui";

export async function SalonHome({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ctx = await requireDesk();
  const { supabase, workspace, member, locale, d, writable, isAdmin, today } = ctx;
  const t = getWorkspaceDictionary(locale).app;
  const h = d.home;
  const settings = await deskSettings(ctx);
  const ws = workspace.id;
  const from = zonedLocalToUtc(`${today}T00:00`, workspace.timeZone)!.toISOString();
  const to = zonedLocalToUtc(`${addDays(today, 1)}T00:00`, workspace.timeZone)!.toISOString();

  const [waiting, enquiries, due, confirmed, services] = await Promise.all([
    supabase.from("fd_requests").select(REQUEST_COLUMNS, { count: "exact" }).eq("workspace_id", ws).eq("status", "new").order("starts_at").limit(3),
    supabase.from("fd_enquiries").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("status", "new"),
    supabase.from("fd_followups").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("status", "open").lte("due_on", today),
    supabase.from("fd_requests").select(REQUEST_COLUMNS, { count: "exact" }).eq("workspace_id", ws).eq("status", "confirmed").gte("starts_at", from).lt("starts_at", to).order("starts_at").limit(100),
    supabase.from("fd_services").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("active", true),
  ]);
  const failed = [waiting, enquiries, due, confirmed, services].find((r) => r.error);
  if (failed) throw new Error(`front desk home failed: ${failed.error!.message}`);

  const stats: [string, number, string][] = [
    [h.newRequests, waiting.count ?? 0, "/app/desk/requests"],
    [h.unanswered, enquiries.count ?? 0, "/app/desk/enquiries"],
    [h.due, due.count ?? 0, "/app/desk/follow-ups"],
    [h.today, confirmed.count ?? 0, "/app/desk/requests?show=confirmed"],
  ];
  const time = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: workspace.timeZone });
  const todayRows = (confirmed.data ?? []) as unknown as RequestRow[];
  const waitingRows = (waiting.data ?? []) as unknown as RequestRow[];

  return (
    <div className="max-w-4xl">
      <DeskFlash sp={sp} d={d} t={t} locale={locale} />
      <h1 className="mb-6 text-2xl font-bold">{t.hello(member.fullName?.split(" ")[0] ?? "")}</h1>
      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, n, href]) => (
          <Link key={href} href={href} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 hover:border-cyan/40">
            <span className="block text-3xl font-bold tabular-nums">{n}</span>
            <span className="mt-1 block text-sm text-slate-300">{label}</span>
          </Link>
        ))}
      </div>
      {isAdmin && !settings.booking_enabled && (
        <Card className="mb-8">
          <h2 className="mb-2 font-semibold">{h.setupTitle}</h2>
          <ol className="list-inside list-decimal space-y-1 text-sm">
            {!services.count && <li><Link href="/app/desk/settings#services" className="text-cyan hover:underline">{h.setupServices}</Link></li>}
            <li><Link href="/app/desk/settings#hours" className="text-cyan hover:underline">{h.setupHours}</Link></li>
            <li><Link href="/app/desk/settings" className="text-cyan hover:underline">{h.setupPage}</Link></li>
          </ol>
        </Card>
      )}
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">{h.waitingTitle}</h2>
        {waitingRows.length === 0 ? <p className="text-sm text-slate-400">{h.noneWaiting}</p> : (
          <ul className="space-y-3">{waitingRows.map((r) => <RequestCard key={r.id} r={r} d={d} locale={locale} salon={workspace.name} timeZone={workspace.timeZone} writable={writable} />)}</ul>
        )}
        {(waiting.count ?? 0) > waitingRows.length && <Link href="/app/desk/requests" className="mt-3 inline-block py-1 text-sm text-cyan hover:underline">{h.seeAll}</Link>}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">{h.todayTitle}</h2>
        {todayRows.length === 0 ? <p className="text-sm text-slate-400">{h.none}</p> : (
          <ul className="divide-y divide-white/10 border-y border-white/10">
            {todayRows.map((r) => (
              <li key={r.id} className="flex gap-4 py-3 text-sm">
                <span className="w-20 shrink-0 font-semibold tabular-nums">{time.format(new Date(r.starts_at))}</span>
                <span className="min-w-0 break-words"><Link href={`/app/desk/customers/${r.customer_id}`} className="hover:underline">{r.customer_name}</Link><span className="block text-slate-400">{serviceName(r, locale)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
