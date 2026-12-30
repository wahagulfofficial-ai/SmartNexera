import type { Metadata } from "next";
import { requireWorkspaceAdmin } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { canUseAssistant } from "@/lib/workspace/billing";
import { ACCESS_ROLE_LABELS, jobRoleLabel } from "@/lib/workspace/role-packs";
import { DEPARTMENTS, departmentLabel } from "@/lib/fm/departments";
import { getFmDictionary } from "@/lib/fm/i18n";
import { JobRoleOptions } from "@/components/workspace/job-role-options";
import { AppFlash } from "@/components/workspace/flash";
import { isSalon } from "@/lib/desk/server";
import { InviteForm } from "@/components/workspace/invite-form";
import { Card, Field, SubmitButton, inputClass } from "@/components/admin/ui";
import { addCustomRole, addDepartment, revokeInvitation, updateMember } from "../../actions";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ searchParams }: PageProps<"/app/team">) {
  const sp = await searchParams;
  const { supabase, workspace, member: me, locale, customRoles, status } = await requireWorkspaceAdmin();
  const dict = getWorkspaceDictionary(locale);
  const t = dict.app;
  const fm = getFmDictionary(locale).access;
  const tm = t.team;
  const writable = canUseAssistant(status);
  // Salons only choose what a person may see; job roles and departments belong to the assistant.
  const salon = isSalon(workspace.industry);

  const [{ data: members }, { data: invites }, { data: departments }] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("id, user_id, access_role, job_role, department_id, full_name, title, status, fm_departments")
      .eq("workspace_id", workspace.id)
      .order("joined_at"),
    supabase
      .from("workspace_invitations")
      .select("id, email, access_role, job_role, expires_at")
      .eq("workspace_id", workspace.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    supabase.from("workspace_departments").select("id, name").eq("workspace_id", workspace.id).order("name"),
  ]);

  const customOptions = customRoles.map((r) => ({ value: r.key, label: r.label }));
  const isOwner = me.accessRole === "owner";
  const accessOptions = (["admin", "manager", "employee"] as const)
    .filter((r) => r !== "admin" || isOwner)
    .map((r) => ({ value: r, label: ACCESS_ROLE_LABELS[r][locale] ?? ACCESS_ROLE_LABELS[r].en }));
  const deptOptions = (departments ?? []).map((d) => ({ value: d.id, label: d.name }));
  const fmt = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { dateStyle: "medium", timeZone: workspace.timeZone });
  const errorText: Record<string, string> = {
    generic: t.errors.generic,
    forbidden: t.errors.forbidden,
    validation: locale === "ar" ? "يرجى التحقق من الحقول." : "Please check the fields and try again.",
    already_member: locale === "ar" ? "هذا البريد عضو بالفعل." : "That email is already a member.",
    only_owner_can_invite_admin: locale === "ar" ? "المالك فقط يمكنه دعوة مسؤول." : "Only the owner can invite an admin.",
  };
  const activeCount = (members ?? []).filter((m) => m.status === "active").length;

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold">{tm.title}</h1>
      <p className="mb-6 max-w-3xl text-sm text-slate-400">{tm.billingRule} {!salon && fm.hint}</p>
      <AppFlash searchParams={sp} t={t} locale={locale} />

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <h2 className="mb-4 font-semibold">{tm.members} ({activeCount})</h2>
            <div className="space-y-3">
              {(members ?? []).map((m) => {
                const self = m.user_id === me.userId;
                const locked = m.access_role === "owner" || (!isOwner && m.access_role === "admin" && !self);
                return (
                  <form key={m.id} action={updateMember} className={`grid gap-2 rounded-xl border border-white/10 p-3 md:grid-cols-6 ${m.status === "deactivated" ? "opacity-60" : ""}`}>
                    <input type="hidden" name="id" value={m.id} />
                    <div className="md:col-span-6 flex flex-wrap items-baseline gap-2">
                      <span className="font-medium">{m.full_name || "—"}</span>
                      {self && <span className="text-xs text-cyan">({tm.you})</span>}
                      {!salon && <span className="text-xs text-slate-500">{jobRoleLabel(m.job_role, locale, customRoles)}</span>}
                    </div>
                    <select name="accessRole" defaultValue={m.access_role} disabled={locked || self} className={`${inputClass} md:col-span-1`} aria-label={tm.accessRole}>
                      {m.access_role === "owner" && <option value="owner">{ACCESS_ROLE_LABELS.owner[locale]}</option>}
                      {(isOwner || m.access_role === "admin") && <option value="admin">{ACCESS_ROLE_LABELS.admin[locale]}</option>}
                      <option value="manager">{ACCESS_ROLE_LABELS.manager[locale]}</option>
                      <option value="employee">{ACCESS_ROLE_LABELS.employee[locale]}</option>
                    </select>
                    {(locked || self) && <input type="hidden" name="accessRole" value={m.access_role} />}
                    {salon ? <><input type="hidden" name="jobRole" value={m.job_role} /><input type="hidden" name="department" value={m.department_id ?? ""} /></> : <>
                    <select name="jobRole" defaultValue={m.job_role} disabled={locked && !self} className={`${inputClass} md:col-span-2`} aria-label={tm.jobRole}>
                      <JobRoleOptions locale={locale} labels={dict.auth} custom={customOptions} />
                    </select>
                    {locked && !self && <input type="hidden" name="jobRole" value={m.job_role} />}
                    <select name="department" defaultValue={m.department_id ?? ""} disabled={locked && !self} className={inputClass} aria-label={tm.department}>
                      <option value="">{tm.none}</option>
                      {deptOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    </>}
                    <select name="status" defaultValue={m.status} disabled={locked || self} className={inputClass} aria-label={tm.status}>
                      <option value="active">{tm.active}</option>
                      <option value="deactivated">{tm.deactivated}</option>
                    </select>
                    {(locked || self) && <input type="hidden" name="status" value={m.status} />}
                    {/* Managers and above always see every department, so only employees need a choice. */}
                    {!salon && m.access_role === "employee" && (
                      <fieldset className="md:col-span-6">
                        <input type="hidden" name="fmAccess" value="1" />
                        <legend className="mb-1.5 text-xs text-slate-400">{fm.departments}</legend>
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                          {DEPARTMENTS.map((d) => (
                            <label key={d} className="inline-flex items-center gap-1.5 text-sm">
                              <input type="checkbox" name="fmDepartments" value={d} defaultChecked={(m.fm_departments as string[]).includes(d)} className="accent-cyan" />
                              {departmentLabel(d, locale)}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    )}
                    <input name="title" defaultValue={m.title ?? ""} placeholder={tm.title_} maxLength={120} disabled={locked && !self} className={`${inputClass} md:col-span-5`} />
                    {(!locked || self) && writable ? (
                      <button type="submit" className="rounded-lg border border-white/10 px-3 py-2 text-sm hover:bg-white/5">{tm.save}</button>
                    ) : <span />}
                  </form>
                );
              })}
            </div>
          </Card>

          <Card>
            <h2 className="mb-4 font-semibold">{tm.pending}</h2>
            {(invites ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">{tm.noPending}</p>
            ) : (
              <ul className="divide-y divide-white/5">
                {invites!.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block break-all">{inv.email}</span>
                      <span className="text-xs text-slate-500">
                        {ACCESS_ROLE_LABELS[inv.access_role as "admin"][locale]} · {!salon && `${jobRoleLabel(inv.job_role, locale, customRoles)} · `} {tm.expires} {fmt.format(new Date(inv.expires_at))}
                      </span>
                    </span>
                    <form action={revokeInvitation}>
                      <input type="hidden" name="id" value={inv.id} />
                      <button type="submit" className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/10">{tm.revoke}</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-4 font-semibold">{tm.invite}</h2>
            <InviteForm labels={tm} accessRoles={accessOptions} jobRoleOptions={<JobRoleOptions locale={locale} labels={dict.auth} custom={customOptions} />} departments={deptOptions} errors={errorText} simple={salon} />
          </Card>
          {!salon && <>
          <Card>
            <h2 className="mb-3 font-semibold">{tm.departments}</h2>
            <ul className="mb-3 flex flex-wrap gap-2">
              {deptOptions.map((d) => <li key={d.value} className="rounded-full bg-white/5 px-3 py-1 text-sm">{d.label}</li>)}
            </ul>
            <form action={addDepartment} className="flex gap-2">
              <input name="name" required maxLength={80} className={inputClass} aria-label={tm.addDepartment} />
              <SubmitButton>{tm.addDepartment}</SubmitButton>
            </form>
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">{tm.customRoles}</h2>
            <ul className="mb-3 space-y-1 text-sm">
              {customRoles.map((r) => <li key={r.key}><span className="font-medium">{r.label}</span>{r.responsibilities && <span className="text-slate-500"> · {r.responsibilities}</span>}</li>)}
            </ul>
            <form action={addCustomRole} className="space-y-3">
              <Field label={tm.roleLabel}><input name="label" required minLength={2} maxLength={80} className={inputClass} /></Field>
              <Field label={tm.responsibilities}><textarea name="responsibilities" rows={3} maxLength={1500} className={inputClass} /></Field>
              <SubmitButton>{tm.addRole}</SubmitButton>
            </form>
          </Card>
          </>}
        </div>
      </div>
    </div>
  );
}
