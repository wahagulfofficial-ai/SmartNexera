import type { Metadata } from "next";
import { requireSeoUser } from "@/lib/seo/context";
import { Card } from "@/components/seo/ui";
import { LogoMark } from "@/components/ui/logo";

export const metadata: Metadata = { title: "Organization suspended" };
export const dynamic = "force-dynamic";

export default async function SuspendedPage() {
  const { supabase, user } = await requireSeoUser();
  const { data } = await supabase
    .from("seo_members")
    .select("seo_organizations(name, status, status_reason)")
    .eq("user_id", user.id)
    .eq("status", "active");
  const orgs = (data ?? [])
    .map((m) => m.seo_organizations as unknown as { name: string; status: string; status_reason: string | null } | null)
    .filter((o): o is { name: string; status: string; status_reason: string | null } => Boolean(o) && o!.status === "suspended");
  return (
    <main className="mx-auto max-w-md p-6 sm:py-16">
      <div className="mb-6 flex items-center gap-3"><LogoMark className="h-10 w-10" /><h1 className="text-xl font-bold">Organization suspended</h1></div>
      <Card>
        <p className="text-sm text-slate-400">
          The platform administrator has suspended {orgs.length === 1 ? <strong>{orgs[0].name}</strong> : "your organization"}.
          Its websites, reports and automation are paused, and no data has been deleted. Contact SmartNexera support to restore access.
        </p>
        {orgs.map((o) => o.status_reason && <p key={o.name} className="mt-3 text-sm text-red-300">Reason: {o.status_reason}</p>)}
      </Card>
    </main>
  );
}
