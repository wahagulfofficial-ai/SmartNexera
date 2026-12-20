import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOrg } from "@/lib/seo/context";
import { Card, Field, Flash, PageHeader, SubmitButton, inputClass } from "@/components/seo/ui";
import { WebsiteFields } from "@/components/seo/website-fields";
import { createWebsite } from "../../../actions";

export const metadata: Metadata = { title: "Add website" };

export default async function NewWebsitePage({ searchParams }: PageProps<"/seo/websites/new">) {
  const sp = await searchParams;
  const { org } = await requireOrg();
  if (org.role !== "owner" && org.role !== "seo_manager") redirect("/seo?error=" + encodeURIComponent("Only owners and SEO managers can add websites."));
  return (
    <>
      <PageHeader title="Add website" />
      <ol className="mb-6 flex flex-wrap gap-2 text-xs text-slate-400">
        {["1. Website & business", "2. Verify ownership", "3. Connect Google", "4. First audits", "5. 90-day strategy", "6. Monitoring"].map((s, i) => (
          <li key={s} className={`rounded-full border px-3 py-1 ${i === 0 ? "border-cyan/50 text-cyan" : "border-white/10"}`}>{s}</li>
        ))}
      </ol>
      <Flash searchParams={sp} />
      <form action={createWebsite} className="space-y-6">
        <input type="hidden" name="org" value={org.id} />
        <WebsiteFields />
        <Card>
          <Field label="Main competitors" hint="One website per line or comma separated. Analyzed separately for this website only.">
            <textarea name="competitors" rows={3} className={inputClass} placeholder="competitor-one.com&#10;competitor-two.com" />
          </Field>
        </Card>
        <SubmitButton>Save and continue</SubmitButton>
      </form>
    </>
  );
}
