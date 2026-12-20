import Link from "next/link";
import type { Metadata } from "next";
import { requireOrg, fmtDateTime } from "@/lib/seo/context";
import { Empty, PageHeader } from "@/components/seo/ui";
import { markNotificationsRead } from "../../actions";

export const metadata: Metadata = { title: "Alerts" };

export default async function NotificationsPage() {
  const { supabase, org, sites } = await requireOrg();
  const { data } = await supabase.from("seo_notifications").select("*").eq("org_id", org.id).order("created_at", { ascending: false }).limit(200);
  const names = Object.fromEntries(sites.map((s) => [s.id, s.name]));
  return (
    <>
      <PageHeader title="Alerts" action={<form action={markNotificationsRead}><button className="rounded-lg border border-white/15 px-3 py-2 text-sm">Mark all read</button></form>} />
      <p className="mb-4 text-sm text-slate-400">Critical alerts are also emailed to the address set in each website&apos;s Automation settings.</p>
      {!data?.length ? <Empty>No alerts yet. Daily monitoring adds alerts here (downtime, traffic drops, critical SEO and security issues).</Empty> : (
        <ul className="space-y-2">
          {data.map((n) => (
            <li key={n.id} className={`rounded-xl border p-3 text-sm ${n.read_at ? "border-white/5 bg-white/[0.01] text-slate-400" : n.severity === "critical" ? "border-red-500/30 bg-red-500/5" : "border-white/10 bg-white/[0.03]"}`}>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{n.severity === "critical" ? "● " : ""}{n.title}</span>
                <span className="text-xs text-slate-500">{n.website_id ? names[n.website_id] ?? "" : ""} · {fmtDateTime(n.created_at)}</span>
              </div>
              {n.body && <p className="mt-1 whitespace-pre-line text-slate-300">{n.body}</p>}
              {n.link && <Link href={n.link} className="mt-1 inline-block text-xs text-cyan hover:underline">Open →</Link>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
