import type { TabProps } from "@/lib/seo/tabs";
import { SeoChat } from "../chat";
import { ApprovalList, ChangeHistory, loadPeople, type ApprovalRow } from "../approvals";
import Link from "next/link";

export async function AssistantTab({ ctx }: TabProps) {
  const { supabase, site, user, sites } = ctx;
  const otherSites = sites.filter((s) => s.id !== site.id).map((s) => ({ id: s.id, name: s.name }));
  const { data } = await supabase.from("seo_chat_messages").select("role, content").eq("website_id", site.id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(30);
  return (
    <>
      <p className="mb-3 text-sm text-slate-400">Your conversation is private to you and uses only {site.name}&apos;s data; another website is read only when you pick it under &ldquo;Compare with&rdquo;. Ask in any language. The assistant can draft content, add competitors you agree with, generate reports and send proposed changes to Approvals; it never changes the website itself.</p>
      <SeoChat websiteId={site.id} websiteName={site.name} initial={(data ?? []).reverse() as { role: "user" | "assistant"; content: string }[]} otherSites={otherSites} />
    </>
  );
}

export async function SiteApprovalsTab({ ctx, sp }: TabProps) {
  const { supabase, site } = ctx;
  const status = typeof sp.status === "string" ? sp.status : "pending";
  const q = supabase.from("seo_approvals").select("*").eq("website_id", site.id).order("created_at", { ascending: false });
  const [{ data }, people] = await Promise.all([status === "history" ? q.limit(500) : q.eq("status", status).limit(100), loadPeople(supabase, [site.org_id])]);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {["pending", "approved", "applied", "rejected", "rolled_back", "history"].map((s) => (
          <Link key={s} href={`/seo/w/${site.id}/approvals?status=${s}`} className={`rounded-full border px-3 py-1 capitalize ${s === status ? "border-cyan/50 text-cyan" : "border-white/10 text-slate-400"}`}>{s === "history" ? "Change history" : s.replace("_", " ")}</Link>
        ))}
      </div>
      {status === "history"
        ? <ChangeHistory rows={(data ?? []) as ApprovalRow[]} people={people} />
        : <ApprovalList rows={(data ?? []) as ApprovalRow[]} people={people} back={`/seo/w/${site.id}/approvals`} />}
    </>
  );
}
