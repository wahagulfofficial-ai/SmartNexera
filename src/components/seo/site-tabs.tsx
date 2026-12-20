"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SeoRole } from "@/lib/seo/types";
import { TAB_ACCESS, TAB_LABELS, type TabKey } from "@/lib/seo/tabs";

const ORDER: TabKey[] = ["overview", "assistant", "audit", "keywords", "rankings", "search-console", "analytics", "technical", "content", "competitors", "backlinks", "local", "international", "security", "approvals", "tasks", "automation", "reports", "settings"];

export function SiteTabs({ id, role }: { id: string; role: SeoRole }) {
  const path = usePathname();
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto border-b border-white/10 pb-px">
      {ORDER.filter((t) => TAB_ACCESS[t](role)).map((t) => {
        const href = `/seo/w/${id}/${t}`;
        const active = path === href;
        return (
          <Link key={t} href={href} className={`shrink-0 rounded-t-lg px-3 py-2 text-sm ${active ? "border-b-2 border-cyan font-semibold text-white" : "text-slate-400 hover:text-white"}`}>
            {TAB_LABELS[t]}
          </Link>
        );
      })}
    </nav>
  );
}
