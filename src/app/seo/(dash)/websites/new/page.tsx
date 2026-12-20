import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOrg } from "@/lib/seo/context";
import { Flash, PageHeader } from "@/components/seo/ui";
import { WebsiteWizard } from "@/components/seo/website-wizard";
import { createWebsite } from "../../../actions";

export const metadata: Metadata = { title: "Add website" };

export default async function NewWebsitePage({ searchParams }: PageProps<"/seo/websites/new">) {
  const sp = await searchParams;
  const { org } = await requireOrg();
  if (org.role !== "owner" && org.role !== "seo_manager") redirect("/seo?error=" + encodeURIComponent("Only owners and SEO managers can add websites."));
  return (
    <>
      <PageHeader title="Add website" />
      <Flash searchParams={sp} />
      <WebsiteWizard orgId={org.id} action={createWebsite} />
    </>
  );
}
