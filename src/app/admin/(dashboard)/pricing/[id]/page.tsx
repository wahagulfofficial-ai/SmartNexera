import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, LocalizedFields, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { deletePricing, savePricing } from "../../../actions";

export default async function PricingEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireAdmin();
  const isNew = id === "new";
  let plan: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!isNew) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from("pricing").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    plan = data;
  }
  return (
    <>
      <Link href="/admin/pricing" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Pricing</Link>
      <PageHeader title={isNew ? "Add pricing plan" : `Edit: ${plan?.content?.en?.name}`} />
      <Flash searchParams={sp} />
      <form action={savePricing} className="space-y-5">
        <input type="hidden" name="id" value={plan?.id ?? ""} />
        <Card className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <Field label="Service key" hint="e.g. ai-chatbots"><input name="service_key" defaultValue={plan?.service_key ?? ""} className={inputClass} required /></Field>
          <Field label="Price" hint="Empty = Contact for Pricing"><input name="price" inputMode="decimal" defaultValue={plan?.price ?? ""} className={inputClass} /></Field>
          <Field label="Currency"><input name="currency" maxLength={3} defaultValue={plan?.currency ?? "QAR"} className={inputClass} /></Field>
          <Field label="Sort order"><input name="sort_order" type="number" defaultValue={plan?.sort_order ?? 100} className={inputClass} /></Field>
          <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="is_featured" defaultChecked={plan?.is_featured ?? false} /> Featured</label>
          <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="is_active" defaultChecked={plan?.is_active ?? true} /> Visible</label>
        </Card>
        <LocalizedFields
          values={plan?.content}
          fields={[
            { name: "name", label: "Plan name" },
            { name: "period", label: "Billing period (e.g. one-time, per month)" },
            { name: "description", label: "Description", type: "textarea", rows: 2 },
            { name: "features", label: "Included features", type: "list", rows: 6 },
          ]}
        />
        <SubmitButton>Save plan</SubmitButton>
      </form>
      {plan && (
        <form action={deletePricing} className="mt-8 border-t border-white/10 pt-6">
          <input type="hidden" name="id" value={plan.id} />
          <ConfirmButton><Trash2 className="h-4 w-4" /> Delete plan</ConfirmButton>
        </form>
      )}
    </>
  );
}
