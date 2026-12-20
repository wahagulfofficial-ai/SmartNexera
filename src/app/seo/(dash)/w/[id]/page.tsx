import { redirect } from "next/navigation";

export default async function SiteIndex({ params }: PageProps<"/seo/w/[id]">) {
  const { id } = await params;
  redirect(`/seo/w/${id}/overview`);
}
