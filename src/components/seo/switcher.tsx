"use client";

import { useRouter, usePathname } from "next/navigation";

/** Website switcher: keeps the same tab when moving between websites. */
export function WebsiteSwitcher({ sites, current }: { sites: { id: string; name: string }[]; current: string | null }) {
  const router = useRouter();
  const path = usePathname();
  const tab = path.match(/^\/seo\/w\/[^/]+\/([^/]+)/)?.[1] ?? "overview";
  return (
    <select
      aria-label="Switch website"
      value={current ?? ""}
      onChange={(e) => e.target.value && router.push(e.target.value === "__new" ? "/seo/websites/new" : `/seo/w/${e.target.value}/${tab}`)}
      className="w-full rounded-lg border border-white/10 bg-navy px-3 py-2 text-sm"
    >
      <option value="">{sites.length ? "Select a website…" : "No websites yet"}</option>
      {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      <option value="__new">+ Add website</option>
    </select>
  );
}
