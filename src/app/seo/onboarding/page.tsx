import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireSeoUser } from "@/lib/seo/context";
import { Card, Field, Flash, SubmitButton, inputClass } from "@/components/seo/ui";
import { LogoMark } from "@/components/ui/logo";
import { createOrganization } from "../actions";

export const metadata: Metadata = { title: "Get started" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: PageProps<"/seo/onboarding">) {
  const sp = await searchParams;
  const { supabase, user } = await requireSeoUser();
  const { count } = await supabase.from("seo_members").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "active");
  if (count && !sp.new) redirect("/seo");
  return (
    <main className="mx-auto max-w-xl p-6 sm:py-16">
      <div className="mb-8 flex items-center gap-3">
        <LogoMark className="h-10 w-10" />
        <div>
          <h1 className="text-2xl font-bold">AI SEO Manager</h1>
          <p className="text-sm text-slate-400">Manage SEO and security for all your websites from one dashboard.</p>
        </div>
      </div>
      <Flash searchParams={sp} />
      <Card>
        <h2 className="mb-1 text-lg font-semibold">Create your organization</h2>
        <p className="mb-5 text-sm text-slate-400">Your organization holds your websites, team and data. Each website&apos;s data stays separate. You can invite SEO managers, editors and read-only clients later.</p>
        <form action={createOrganization} className="space-y-4">
          <Field label="Organization or agency name"><input name="name" required minLength={2} maxLength={120} className={inputClass} placeholder="Acme Group" /></Field>
          <Field label="Your name (optional)"><input name="full_name" maxLength={120} className={inputClass} /></Field>
          <SubmitButton>Create organization</SubmitButton>
        </form>
      </Card>
      <p className="mt-6 text-xs text-slate-500">We never promise guaranteed Google rankings. The platform works towards sustainable organic visibility, using your real data.</p>
    </main>
  );
}
