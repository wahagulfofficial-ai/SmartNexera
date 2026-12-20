import Link from "next/link";
import { requireSite } from "@/lib/seo/context";
import { ROLE_LABELS } from "@/lib/seo/types";
import { SiteTabs } from "@/components/seo/site-tabs";

export default async function SiteLayout({ children, params }: LayoutProps<"/seo/w/[id]">) {
  const { id } = await params;
  const { site, role } = await requireSite(id);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold">{site.name}</h1>
          <p className="text-sm text-slate-400">
            <a href={site.url} target="_blank" rel="noopener noreferrer" className="hover:text-cyan">{site.url}</a>
            {" · "}{site.verified_at ? <span className="text-emerald-300">Ownership verified</span> : <Link href={`/seo/w/${id}/overview`} className="text-amber-200">Not verified</Link>}
            {" · "}Your role: {ROLE_LABELS[role]}
          </p>
        </div>
      </div>
      <SiteTabs id={id} role={role} />
      <div className="mt-6">{children}</div>
    </>
  );
}
