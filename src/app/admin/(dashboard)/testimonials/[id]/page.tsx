import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, LocalizedFields, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { deleteTestimonial, saveTestimonial } from "../../../actions";

export default async function TestimonialEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireAdmin();
  const isNew = id === "new";
  let t: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!isNew) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from("testimonials").select("*").eq("id", id).maybeSingle();
    if (!data) notFound();
    t = data;
  }
  const values = t ? Object.fromEntries(Object.entries(t.content ?? {}).map(([l, v]) => [l, { quote: v }])) : null;
  return (
    <>
      <Link href="/admin/testimonials" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Testimonials</Link>
      <PageHeader title={isNew ? "Add testimonial" : "Edit testimonial"} />
      <Flash searchParams={sp} />
      <form action={saveTestimonial} className="space-y-5">
        <input type="hidden" name="id" value={t?.id ?? ""} />
        <Card className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          <Field label="Client name"><input name="author_name" required defaultValue={t?.author_name ?? ""} className={inputClass} /></Field>
          <Field label="Role"><input name="author_role" defaultValue={t?.author_role ?? ""} className={inputClass} /></Field>
          <Field label="Company"><input name="company" defaultValue={t?.company ?? ""} className={inputClass} /></Field>
          <Field label="Rating (1-5)"><input name="rating" type="number" min={1} max={5} defaultValue={t?.rating ?? ""} className={inputClass} /></Field>
          <Field label="Sort order"><input name="sort_order" type="number" defaultValue={t?.sort_order ?? 100} className={inputClass} /></Field>
          <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="is_published" defaultChecked={t?.is_published ?? false} /> Published</label>
        </Card>
        <LocalizedFields values={values} fields={[{ name: "quote", label: "Quote", type: "textarea", rows: 4 }]} />
        <SubmitButton>Save testimonial</SubmitButton>
      </form>
      {t && (
        <form action={deleteTestimonial} className="mt-8 border-t border-white/10 pt-6">
          <input type="hidden" name="id" value={t.id} />
          <ConfirmButton><Trash2 className="h-4 w-4" /> Delete</ConfirmButton>
        </form>
      )}
    </>
  );
}
