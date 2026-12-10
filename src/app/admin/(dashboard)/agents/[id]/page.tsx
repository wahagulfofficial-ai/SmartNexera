import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, LocalizedFields, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { AgentVisual } from "@/components/sections/agent-card";
import { iconNames } from "@/lib/icons";
import { deleteAgent, saveAgent } from "../../../actions";

export default async function AgentEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireAdmin();
  const isNew = id === "new";
  let agent: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!isNew) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from("ai_agents").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    agent = data;
  }

  return (
    <>
      <Link href="/admin/agents" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> AI Agents</Link>
      <PageHeader title={isNew ? "Add AI agent" : `Edit: ${agent?.content?.en?.name}`} />
      <Flash searchParams={sp} />
      <form action={saveAgent} className="space-y-5">
        <input type="hidden" name="id" value={agent?.id ?? ""} />
        <Card className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Field label="Slug" hint="Leave empty to generate from the name">
            <input name="slug" defaultValue={agent?.slug ?? ""} className={inputClass} />
          </Field>
          <Field label="Icon (used when no image)">
            <select name="icon" defaultValue={agent?.icon ?? "bot"} className={inputClass}>
              {iconNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="Sort order">
            <input name="sort_order" type="number" defaultValue={agent?.sort_order ?? 100} className={inputClass} />
          </Field>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input type="checkbox" name="is_active" defaultChecked={agent?.is_active ?? true} /> Visible on website
          </label>
        </Card>
        <Card className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
          <div className="overflow-hidden rounded-xl border border-white/10">
            <AgentVisual icon={agent?.icon ?? "bot"} imageUrl={agent?.image_url} name="Preview" />
          </div>
          <Field label="Upload image" hint="PNG, JPG, WEBP or SVG, max 2 MB">
            <input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="text-sm" />
          </Field>
          <div className="space-y-3">
            <Field label="Or image URL">
              <input name="image_url" defaultValue={agent?.image_url ?? ""} className={inputClass} placeholder="https://..." />
            </Field>
            {agent?.image_url && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remove_image" /> Remove image</label>
            )}
          </div>
        </Card>
        <LocalizedFields
          values={agent?.content}
          fields={[
            { name: "name", label: "Name" },
            { name: "description", label: "Description", type: "textarea", rows: 3 },
            { name: "features", label: "Features", type: "list", rows: 4 },
          ]}
        />
        <SubmitButton>Save agent</SubmitButton>
      </form>
      {agent && (
        <form action={deleteAgent} className="mt-8 border-t border-white/10 pt-6">
          <input type="hidden" name="id" value={agent.id} />
          <ConfirmButton><Trash2 className="h-4 w-4" /> Delete agent</ConfirmButton>
        </form>
      )}
    </>
  );
}
