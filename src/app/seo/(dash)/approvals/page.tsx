import Link from "next/link";
import type { Metadata } from "next";
import { requireOrg, fmtDateTime } from "@/lib/seo/context";
import { ApprovalList, ChangeHistory, loadPeople, type ApprovalRow } from "@/components/seo/approvals";
import { Flash, PageHeader } from "@/components/seo/ui";

export const metadata: Metadata = { title: "Approvals" };

export default async function ApprovalsPage({ searchParams }: PageProps<"/seo/approvals">) {
  const sp = await searchParams;
  const { supabase, sites, org } = await requireOrg();
  const status = typeof sp.status === "string" ? sp.status : "pending";
  const ids = sites.map((s) => s.id);
  const { data } = ids.length
    ? status === "history"
      ? await supabase.from("seo_approvals").select("*").in("website_id", ids).order("created_at", { ascending: false }).limit(500)
      : await supabase.from("seo_approvals").select("*").in("website_id", ids).eq("status", status).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const names = Object.fromEntries(sites.map((s) => [s.id, s.name]));
  const people = await loadPeople(supabase, [org.id]);
  return (
    <>
      <PageHeader title="Approvals" />
      <Flash searchParams={sp} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {["pending", "approved", "applied", "rejected", "rolled_back", "history"].map((s) => (
          <Link key={s} href={`/seo/approvals?status=${s}`} className={`rounded-full border px-3 py-1 capitalize ${s === status ? "border-cyan/50 text-cyan" : "border-white/10 text-slate-400"}`}>{s === "history" ? "Change history" : s.replace("_", " ")}</Link>
        ))}
      </div>
      <p className="mb-4 text-sm text-slate-400">Every AI or team proposal waits here. High-impact changes (URLs, deleting pages, robots.txt, canonicals, publishing, redirects, security and access settings) always need a person&apos;s approval. Approved changes are applied on the website by your team, then marked as applied; approved sitemaps can be submitted to Search Console directly. Each record keeps the before and after values, who requested, decided, applied and rolled back, and when. Updated {fmtDateTime(new Date().toISOString())}.</p>
      {status === "history"
        ? <ChangeHistory rows={(data ?? []) as ApprovalRow[]} people={people} siteNames={names} />
        : <ApprovalList rows={(data ?? []) as ApprovalRow[]} siteNames={names} people={people} back="/seo/approvals" />}
    </>
  );
}
