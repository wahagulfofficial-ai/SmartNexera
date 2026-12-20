import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOrg } from "@/lib/seo/context";
import { ROLE_LABELS, type SeoRole } from "@/lib/seo/types";
import { Card, Field, Flash, PageHeader, SubmitButton, Table, Td, inputClass } from "@/components/seo/ui";
import { addMember, setRequireMfa, setWebsiteAccess, updateMember } from "../../actions";

export const metadata: Metadata = { title: "Team & access" };

const ROLE_HELP: Record<SeoRole, string> = {
  owner: "Everything in the organization, all websites, team and billing of access.",
  seo_manager: "Manages assigned websites: settings, audits, Google connections, approvals.",
  seo_executive: "Analyses assigned websites: keywords, competitors, backlinks, security view, drafts.",
  content_editor: "Creates and edits content drafts on assigned websites. No security data or credentials.",
  client: "Read-only: sees reports shared with clients on assigned websites.",
};

export default async function TeamPage({ searchParams }: PageProps<"/seo/team">) {
  const sp = await searchParams;
  const { supabase, org, sites, user } = await requireOrg();
  if (org.role !== "owner") redirect("/seo");
  const [{ data: members }, { data: access }] = await Promise.all([
    supabase.from("seo_members").select("*").eq("org_id", org.id).order("created_at"),
    supabase.from("seo_website_access").select("website_id, member_id").eq("org_id", org.id),
  ]);
  const has = new Set((access ?? []).map((a) => `${a.website_id}:${a.member_id}`));
  return (
    <>
      <PageHeader title="Team & access" />
      <Flash searchParams={sp} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Table head={["Member", "Role", "Status", ""]}>
            {(members ?? []).map((m) => (
              <tr key={m.id}>
                <Td><div className="font-semibold">{m.full_name || m.email}</div><div className="text-xs text-slate-500">{m.email}</div></Td>
                <Td colSpan={3}>
                  {m.user_id === user.id ? <span className="text-sm text-slate-400">{ROLE_LABELS[m.role as SeoRole]} (you)</span> : (
                    <form action={updateMember} className="flex flex-wrap gap-2">
                      <input type="hidden" name="member" value={m.id} />
                      <select name="role" defaultValue={m.role} className={`${inputClass} max-w-[11rem]`}>{Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      <select name="status" defaultValue={m.status} className={`${inputClass} max-w-[9rem]`}><option value="active">Active</option><option value="deactivated">Deactivated</option></select>
                      <button className="rounded-lg border border-white/15 px-3 text-sm">Save</button>
                    </form>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          <Card>
            <h2 className="mb-1 font-semibold">Website access</h2>
            <p className="mb-4 text-sm text-slate-400">Owners see every website. Everyone else sees only the websites ticked here.</p>
            <div className="overflow-x-auto">
              <table className="text-sm">
                <thead><tr><th className="pe-4 text-left text-xs text-slate-500">Member</th>{sites.map((s) => <th key={s.id} className="px-2 text-xs font-medium text-slate-400">{s.name}</th>)}</tr></thead>
                <tbody>
                  {(members ?? []).filter((m) => m.role !== "owner").map((m) => (
                    <tr key={m.id}>
                      <td className="py-1 pe-4">{m.full_name || m.email}<div className="text-xs text-slate-500">{ROLE_LABELS[m.role as SeoRole]}</div></td>
                      {sites.map((s) => {
                        const on = has.has(`${s.id}:${m.id}`);
                        return (
                          <td key={s.id} className="px-2 text-center">
                            <form action={setWebsiteAccess}>
                              <input type="hidden" name="website" value={s.id} /><input type="hidden" name="member" value={m.id} /><input type="hidden" name="grant" value={on ? "0" : "1"} />
                              <button className={`h-7 w-7 rounded border ${on ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300" : "border-white/15 text-slate-600"}`} aria-label={`${on ? "Remove" : "Give"} access to ${s.name}`}>{on ? "✓" : ""}</button>
                            </form>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <h2 className="mb-2 font-semibold">Two-factor authentication</h2>
            <p className="mb-3 text-sm text-slate-400">{org.require_mfa ? "Required: every member must sign in with an authenticator app before seeing any data." : "Optional: members who set up an authenticator app must use it; others sign in with a password only."} The database enforces this, not only this screen.</p>
            <form action={setRequireMfa}><input type="hidden" name="require" value={org.require_mfa ? "0" : "1"} /><SubmitButton>{org.require_mfa ? "Make optional" : "Require for all members"}</SubmitButton></form>
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Add a member</h2>
            <form action={addMember} className="space-y-3">
              <input type="hidden" name="org" value={org.id} />
              <Field label="Email" hint="They need a SmartNexera account first (sign up at /sign-up)."><input name="email" type="email" required className={inputClass} /></Field>
              <Field label="Name (optional)"><input name="full_name" className={inputClass} /></Field>
              <Field label="Role"><select name="role" defaultValue="seo_executive" className={inputClass}>{Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <SubmitButton>Add member</SubmitButton>
            </form>
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Roles</h2>
            <dl className="space-y-2 text-sm">{(Object.keys(ROLE_HELP) as SeoRole[]).map((r) => <div key={r}><dt className="font-medium">{ROLE_LABELS[r]}</dt><dd className="text-slate-400">{ROLE_HELP[r]}</dd></div>)}</dl>
            <p className="mt-3 text-xs text-slate-500">Permissions are enforced in the database (Row Level Security), not only in this screen.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
