import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { Flash, PageHeader, PrimaryLink } from "@/components/admin/ui";

export default async function TestimonialsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("testimonials").select("*").order("sort_order");
  return (
    <>
      <PageHeader title="Testimonials" action={<PrimaryLink href="/admin/testimonials/new"><Plus className="h-4 w-4" /> Add testimonial</PrimaryLink>} />
      <Flash searchParams={sp} />
      <p className="mb-4 text-sm text-slate-400">Publish only genuine reviews from real clients, with their permission.</p>
      <div className="space-y-3">
        {(data ?? []).map((t) => (
          <Link key={t.id} href={`/admin/testimonials/${t.id}`} className="block rounded-2xl border border-white/10 p-4 hover:border-cyan/40">
            <p className="text-sm text-slate-200">“{t.content?.en}”</p>
            <p className="mt-2 text-xs text-slate-500">{t.author_name}{t.company ? `, ${t.company}` : ""} · {t.is_published ? "Published" : "Draft"}</p>
          </Link>
        ))}
        {!data?.length && <p className="text-sm text-slate-500">No testimonials yet. The website shows a “coming soon” note until you publish one.</p>}
      </div>
    </>
  );
}
