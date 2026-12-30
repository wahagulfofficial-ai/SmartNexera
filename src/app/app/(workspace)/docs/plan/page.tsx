import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { DocsHeader } from "@/components/docs/ui";
import { sizeLabel } from "@/lib/docmaster/formats";
import { requireDocs } from "@/lib/docmaster/page";
import type { DmPlan } from "@/lib/docmaster/types";

export default async function PlanPage() {
  const { supabase, t, locale, usage, canWrite, connected } = await requireDocs();
  const { data } = await supabase.from("dm_plans").select("*").eq("is_active", true).order("sort");
  const n = (v: number) => v.toLocaleString("en-US");
  const x = t.plan;
  return (
    <div className="mx-auto max-w-6xl">
      <DocsHeader t={t} at="plan" title={x.title} canWrite={canWrite} connected={connected} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {((data ?? []) as DmPlan[]).map((p) => {
          const mine = usage?.plan.key === p.key;
          return (
            <section key={p.key} className={`rounded-2xl border p-5 ${mine ? "border-cyan/50 bg-cyan/5" : "border-white/10 bg-white/[0.03]"}`}>
              <h2 className="flex items-center justify-between gap-2 text-lg font-semibold">{locale === "ar" && p.name_ar ? p.name_ar : p.name}{mine && <span className="rounded-full border border-cyan/50 px-2 py-0.5 text-xs font-normal text-cyan">{x.current}</span>}</h2>
              <p className="mt-1 text-sm text-slate-400">{locale === "ar" && p.description_ar ? p.description_ar : p.description}</p>
              <p className="my-4 text-sm">{p.price_cents === null ? x.contact : p.price_cents === 0 ? <strong className="text-2xl">{x.free}</strong> : <><strong className="text-2xl">{new Intl.NumberFormat("en-US", { style: "currency", currency: p.currency }).format(p.price_cents / 100)}</strong> {x.perMonth}</>}</p>
              <ul className="space-y-2 text-sm">
                {[p.jobs_per_month === null ? x.any.jobs : x.jobs(n(p.jobs_per_month)), p.ai_tokens_per_month === null ? x.any.ai : x.ai(n(p.ai_tokens_per_month)), p.storage_mb === null ? x.any.storage : x.storage(sizeLabel(p.storage_mb * 1048576)), x.file(p.max_file_mb), x.ocr, p.allow_team_sharing && x.team].filter(Boolean).map((line, i) => <li key={i} className="flex gap-2"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />{line}</li>)}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-slate-400"><Link href={`/${locale === "ar" ? "ar" : "en"}/contact`} className="text-cyan underline underline-offset-4">{x.change}</Link></p>
    </div>
  );
}
