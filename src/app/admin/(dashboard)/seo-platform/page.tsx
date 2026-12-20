import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { qatarDate } from "@/components/admin/crm";
import { setSeoOrgStatus } from "../../seo-platform-actions";

export const metadata: Metadata = { title: "SEO Manager organizations" };

type Row = {
  id: string;
  name: string;
  status: "active" | "suspended";
  status_reason: string | null;
  require_mfa: boolean;
  created_at: string;
  seo_members: { role: string; status: string }[];
  seo_websites: { id: string }[];
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Company owners",
  seo_manager: "SEO managers",
  seo_executive: "SEO executives",
  content_editor: "Content editors",
  client: "Read-only clients",
};

/**
 * Super Admin view of the SEO Manager platform (spec §16): organizations,
 * their size and status. The Super Admin manages the platform — suspending or
 * reactivating an organization — but cannot read any tenant's SEO data,
 * chats, reports or credentials; RLS grants only these summary columns.
 */
export default async function SeoPlatformPage({ searchParams }: PageProps<"/admin/seo-platform">) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("seo_organizations")
    .select("id, name, status, status_reason, require_mfa, created_at, seo_members(role, status), seo_websites(id)")
    .order("created_at", { ascending: false })
    .limit(500);
  const rows = (data ?? []) as unknown as Row[];
  const suspended = rows.filter((r) => r.status === "suspended").length;

  return (
    <>
      <PageHeader title="SEO Manager organizations" />
      <Flash searchParams={sp} />
      {error && <p className="mb-4 text-sm text-red-300">Could not load organizations. Is the SEO Manager migration applied?</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card><p className="text-xs text-slate-400">Organizations</p><p className="mt-1 text-2xl font-semibold">{rows.length}</p></Card>
        <Card><p className="text-xs text-slate-400">Websites</p><p className="mt-1 text-2xl font-semibold">{rows.reduce((a, r) => a + r.seo_websites.length, 0)}</p></Card>
        <Card><p className="text-xs text-slate-400">Suspended</p><p className="mt-1 text-2xl font-semibold">{suspended}</p></Card>
      </div>
      <p className="mb-4 text-sm text-slate-400">
        As Super Admin you manage the platform. You can see each organization&apos;s size and suspend or reactivate it.
        You cannot open its websites, SEO data, chats, reports or credentials: those stay with the organization&apos;s own members.
      </p>
      <div className="space-y-3">
        {rows.length === 0 && <Card><p className="text-sm text-slate-400">No organizations yet.</p></Card>}
        {rows.map((r) => {
          const active = r.seo_members.filter((m) => m.status === "active");
          const byRole = Object.entries(ROLE_LABELS)
            .map(([k, label]) => [label, active.filter((m) => m.role === k).length] as const)
            .filter(([, n]) => n > 0);
          return (
            <Card key={r.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {r.name}{" "}
                    <span className={`ms-2 rounded px-2 py-0.5 text-xs ${r.status === "active" ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>
                      {r.status === "active" ? "Active" : "Suspended"}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Created {qatarDate(r.created_at)} · {r.seo_websites.length} websites · {active.length} active members
                    {r.require_mfa ? " · MFA required" : ""}
                  </p>
                  {byRole.length > 0 && <p className="mt-1 text-xs text-slate-500">{byRole.map(([l, n]) => `${l}: ${n}`).join(" · ")}</p>}
                  {r.status === "suspended" && r.status_reason && <p className="mt-1 text-xs text-red-300">Reason: {r.status_reason}</p>}
                </div>
                <form action={setSeoOrgStatus} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="orgId" value={r.id} />
                  {r.status === "active" ? (
                    <>
                      <input type="hidden" name="status" value="suspended" />
                      <input name="reason" required maxLength={300} placeholder="Reason for suspension" className={`${inputClass} sm:w-56`} />
                      <SubmitButton variant="danger">Suspend</SubmitButton>
                    </>
                  ) : (
                    <>
                      <input type="hidden" name="status" value="active" />
                      <SubmitButton>Reactivate</SubmitButton>
                    </>
                  )}
                </form>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
