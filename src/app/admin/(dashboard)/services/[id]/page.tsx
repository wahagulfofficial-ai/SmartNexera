import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, LocalizedFields, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { iconNames } from "@/lib/icons";
import { deleteService, saveService } from "../../../actions";

const topics = ["general", "website", "chatbot", "digital-employee", "restaurant", "receptionist", "helpdesk", "social", "automation", "custom", "agent"];

export default async function ServiceEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireAdmin();
  const isNew = id === "new";
  let service: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!isNew) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from("services").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    service = data;
  }
  return (
    <>
      <Link href="/admin/services" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Services</Link>
      <PageHeader title={isNew ? "Add service" : `Edit: ${service?.content?.en?.title}`} />
      <Flash searchParams={sp} />
      <form action={saveService} className="space-y-5">
        <input type="hidden" name="id" value={service?.id ?? ""} />
        <Card className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <Field label="Slug (URL)"><input name="slug" defaultValue={service?.slug ?? ""} className={inputClass} /></Field>
          <Field label="Icon">
            <select name="icon" defaultValue={service?.icon ?? "bot"} className={inputClass}>
              {iconNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="WhatsApp message">
            <select name="whatsapp_topic" defaultValue={service?.whatsapp_topic ?? "general"} className={inputClass}>
              {topics.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Pricing key"><input name="pricing_key" defaultValue={service?.pricing_key ?? ""} className={inputClass} /></Field>
          <Field label="Sort order"><input name="sort_order" type="number" defaultValue={service?.sort_order ?? 100} className={inputClass} /></Field>
          <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="is_active" defaultChecked={service?.is_active ?? true} /> Visible</label>
        </Card>
        <LocalizedFields
          values={service?.content}
          fields={[
            { name: "title", label: "Title" },
            { name: "short", label: "Short description (cards)", type: "textarea", rows: 2 },
            { name: "description", label: "Full description", type: "textarea", rows: 5 },
            { name: "benefits", label: "Benefits", type: "list", rows: 5 },
            { name: "features", label: "Features", type: "list", rows: 6 },
          ]}
        />
        <SubmitButton>Save service</SubmitButton>
      </form>
      {service && (
        <form action={deleteService} className="mt-8 border-t border-white/10 pt-6">
          <input type="hidden" name="id" value={service.id} />
          <ConfirmButton><Trash2 className="h-4 w-4" /> Delete service</ConfirmButton>
        </form>
      )}
    </>
  );
}
