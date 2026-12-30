import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { qatarDate } from "@/components/admin/crm";
import { engineHealth } from "@/lib/docmaster/engine";
import { sizeLabel } from "@/lib/docmaster/formats";
import { CATEGORIES, TEMPLATES, type Category } from "@/lib/docmaster/templates";
import type { DmPlan } from "@/lib/docmaster/types";
import { assignDocPlan, saveDocPlan, saveDocSettings } from "../../docmaster-actions";

export const maxDuration = 60;

type Overview = {
  documents: number; versions: number; users: number; jobs: number; failed: number; running: number; input_tokens: number; output_tokens: number; storage_bytes: number;
  models: { model: string; calls: number; input_tokens: number; output_tokens: number }[];
  failures: { id: string; kind: string; error_code: string | null; created_at: string; workspace: string }[];
  workspaces: { id: string; name: string; plan: string; jobs: number; ai_tokens: number; storage_bytes: number }[];
};
const KIND: Record<string, string> = { analyze: "Reading a file", plan: "Preparing a plan", execute: "Making changes" };
const n = (v: number) => v.toLocaleString("en-US");

function PlanForm({ p }: { p?: DmPlan }) {
  const v = (x: number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return (
    <form action={saveDocPlan} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {p ? <input type="hidden" name="key" value={p.key} /> : <><input type="hidden" name="create" value="1" /><Field label="Short name" hint="Small letters, for example team_plus. It can't be changed later."><input name="key" required pattern="[a-z][a-z0-9_]{1,30}" className={inputClass} /></Field></>}
      <Field label="Name"><input name="name" required maxLength={60} defaultValue={p?.name} className={inputClass} /></Field>
      <Field label="Name in Arabic"><input name="name_ar" dir="rtl" maxLength={60} defaultValue={p?.name_ar} className={inputClass} /></Field>
      <Field label="Price per month" hint="Leave empty to show “Contact us”."><input name="price" inputMode="decimal" defaultValue={p?.price_cents == null ? "" : (p.price_cents / 100).toFixed(2)} className={inputClass} /></Field>
      <Field label="Currency"><input name="currency" required maxLength={3} defaultValue={p?.currency ?? "USD"} className={inputClass} /></Field>
      <Field label="Changes per month" hint="Empty means no limit."><input name="jobs_per_month" inputMode="numeric" defaultValue={v(p?.jobs_per_month)} className={inputClass} /></Field>
      <Field label="AI tokens per month" hint="Empty means no limit."><input name="ai_tokens_per_month" inputMode="numeric" defaultValue={v(p?.ai_tokens_per_month)} className={inputClass} /></Field>
      <Field label="Storage in MB" hint="Empty means no limit."><input name="storage_mb" inputMode="numeric" defaultValue={v(p?.storage_mb)} className={inputClass} /></Field>
      <Field label="Largest file in MB" hint="At most 50."><input name="max_file_mb" type="number" min={1} max={50} required defaultValue={p?.max_file_mb ?? 25} className={inputClass} /></Field>
      <Field label="Order"><input name="sort" type="number" min={0} max={1000} required defaultValue={p?.sort ?? 10} className={inputClass} /></Field>
      <div className="sm:col-span-2 lg:col-span-3 grid gap-4 sm:grid-cols-2">
        <Field label="Description"><textarea name="description" rows={2} maxLength={400} defaultValue={p?.description} className={inputClass} /></Field>
        <Field label="Description in Arabic"><textarea name="description_ar" dir="rtl" rows={2} maxLength={400} defaultValue={p?.description_ar} className={inputClass} /></Field>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm sm:col-span-2 lg:col-span-3">
        <label className="flex items-center gap-2"><input type="checkbox" name="allow_team_sharing" defaultChecked={p?.allow_team_sharing ?? true} />Sharing with the team</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={p?.is_active ?? true} />Shown to customers</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="is_default" defaultChecked={p?.is_default ?? false} disabled={p?.is_default} />New customers start on this plan</label>
      </div>
      <div><SubmitButton>{p ? "Save plan" : "Add plan"}</SubmitButton></div>
    </form>
  );
}

function State({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : TriangleAlert;
  return <li className="flex gap-2 text-sm"><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ok ? "text-emerald-300" : "text-amber-300"}`} />{children}</li>;
}

export default async function DocMasterAdmin({ searchParams }: PageProps<"/admin/docmaster">) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const [{ data, error }, { data: planRows }, { data: settings }, health] = await Promise.all([
    supabase.rpc("dm_admin_overview"),
    supabase.from("dm_plans").select("*").order("sort"),
    supabase.from("dm_settings").select("*").maybeSingle(),
    engineHealth(),
  ]);
  if (error || !data) {
    return <><PageHeader title="DocMaster" /><Card><p className="text-sm">The DocMaster tables are not in the database yet, so there is nothing to show.</p></Card></>;
  }
  const o = data as Overview;
  const plans = (planRows ?? []) as DmPlan[];
  const off = new Set((settings?.disabled_templates ?? []) as string[]);
  const tiles: [string, string][] = [
    ["Documents", n(o.documents)], ["Saved versions", n(o.versions)], ["People active in 30 days", n(o.users)], ["Jobs this month", n(o.jobs)],
    ["Failed this month", n(o.failed)], ["Running now", n(o.running)], ["AI tokens this month", n(o.input_tokens + o.output_tokens)], ["Storage used", sizeLabel(o.storage_bytes)],
  ];
  return (
    <>
      <PageHeader title="DocMaster" />
      <Flash searchParams={sp} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, value]) => <Card key={label} className="!p-4"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></Card>)}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">System health</h2>
          <ul className="space-y-2">
            <State ok={health.configured}>{health.configured ? "The website knows where the document engine is." : "The document engine is not connected. Set DOCMASTER_URL and DOCMASTER_SECRET on the website."}</State>
            <State ok={health.up}>{health.up ? "The document engine answers." : "The document engine does not answer."}</State>
            <State ok={health.ai}>{health.ai ? "An AI key is set on the engine." : "No AI key is set on the engine, so requests in the chat don't work. Templates and format changes do."}</State>
          </ul>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">AI use this month</h2>
          {o.models.length === 0 ? <p className="text-sm text-slate-400">No AI calls this month.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-start text-sm">
              <thead className="text-xs text-slate-400"><tr><th className="py-1 text-start font-normal">Model</th><th className="py-1 text-end font-normal">Calls</th><th className="py-1 text-end font-normal">Tokens in</th><th className="py-1 text-end font-normal">Tokens out</th></tr></thead>
              <tbody className="tabular-nums">{o.models.map((m) => <tr key={m.model} className="border-t border-white/5"><td className="py-1.5">{m.model || "unknown"}</td><td className="text-end">{n(m.calls)}</td><td className="text-end">{n(m.input_tokens)}</td><td className="text-end">{n(m.output_tokens)}</td></tr>)}</tbody>
            </table></div>
          )}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Plans and prices</h2>
      <div className="space-y-3">
        {plans.map((p) => (
          <details key={p.key} className="rounded-2xl border border-white/10 bg-white/[0.03]">
            <summary className="cursor-pointer px-5 py-4 text-sm"><strong className="text-base">{p.name}</strong><span className="ms-3 text-slate-400">{p.price_cents === null ? "Contact us" : `${p.currency} ${(p.price_cents / 100).toFixed(2)} a month`}{p.is_default && " · starting plan"}{!p.is_active && " · hidden"}</span></summary>
            <div className="border-t border-white/10 p-5"><PlanForm p={p} /></div>
          </details>
        ))}
        <details className="rounded-2xl border border-dashed border-white/15"><summary className="cursor-pointer px-5 py-4 text-sm text-cyan">Add a plan</summary><div className="border-t border-white/10 p-5"><PlanForm /></div></details>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Customers</h2>
      <Card>
        <form action={assignDocPlan} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Customer"><select name="workspace_id" required defaultValue="" className={inputClass}><option value="" disabled>Choose</option>{o.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
          <Field label="Plan"><select name="plan_key" required defaultValue="" className={inputClass}><option value="" disabled>Choose</option>{plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></Field>
          <Field label="Note"><input name="note" maxLength={400} className={inputClass} /></Field>
          <div><SubmitButton>Change plan</SubmitButton></div>
        </form>
        <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
          <thead className="text-xs text-slate-400"><tr><th className="py-2 text-start font-normal">Customer</th><th className="text-start font-normal">Plan</th><th className="text-end font-normal">Changes this month</th><th className="text-end font-normal">AI tokens</th><th className="text-end font-normal">Storage</th></tr></thead>
          <tbody className="tabular-nums">{o.workspaces.map((w) => <tr key={w.id} className="border-t border-white/5"><td className="py-2"><Link href={`/admin/workspaces/${w.id}`} className="text-cyan hover:underline">{w.name}</Link></td><td>{plans.find((p) => p.key === w.plan)?.name ?? w.plan}</td><td className="text-end">{n(w.jobs)}</td><td className="text-end">{n(w.ai_tokens)}</td><td className="text-end">{sizeLabel(w.storage_bytes)}</td></tr>)}</tbody>
        </table></div>
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Latest failed jobs</h2>
      <Card>
        {o.failures.length === 0 ? <p className="text-sm text-slate-400">No failed jobs.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><tbody>{o.failures.map((f) => <tr key={f.id} className="border-t border-white/5 first:border-0"><td className="py-2 text-slate-400">{qatarDate(f.created_at, true)}</td><td>{f.workspace}</td><td>{KIND[f.kind] ?? f.kind}</td><td>{(f.error_code ?? "unknown").replaceAll("_", " ")}</td></tr>)}</tbody></table></div>
        )}
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">AI and templates</h2>
      <Card>
        <form action={saveDocSettings} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="AI provider" hint="The key for it must be set on the document engine. Keys are never shown or saved here."><select name="ai_provider" defaultValue={settings?.ai_provider ?? ""} className={inputClass}><option value="">Use the engine&apos;s own setting</option><option value="anthropic">Claude (Anthropic)</option><option value="openai">OpenAI, or a compatible service</option></select></Field>
            <Field label="AI model" hint="The exact model name, for example claude-opus-5-6."><input name="ai_model" maxLength={80} defaultValue={settings?.ai_model ?? ""} className={inputClass} /></Field>
          </div>
          {(Object.keys(CATEGORIES) as Category[]).map((c) => (
            <fieldset key={c}><legend className="mb-2 text-sm font-medium">{CATEGORIES[c].en} templates</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{TEMPLATES.filter((t) => t.category === c).map((t) => <label key={t.key} className="flex items-center gap-2"><input type="checkbox" name="template" value={t.key} defaultChecked={!off.has(t.key)} />{t.name.en}</label>)}</div>
            </fieldset>
          ))}
          <SubmitButton>Save</SubmitButton>
        </form>
      </Card>
      <p className="mt-6 text-sm text-slate-400">Every change made here is in the <Link href="/admin/audit" className="text-cyan hover:underline">audit logs</Link>. Titles and contents of customers&apos; documents are not shown to administrators.</p>
    </>
  );
}
