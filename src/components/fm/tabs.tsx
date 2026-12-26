"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function FmTabs({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const active = useRef<HTMLAnchorElement>(null);
  // On a phone the strip scrolls sideways; keep the open tab in view.
  useEffect(() => {
    active.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-white/10 pb-2 print:hidden">
      {items.map((i) => {
        const on = i.href === "/app/fm" ? pathname === i.href || pathname.startsWith("/app/fm/departments") : pathname.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            ref={on ? active : undefined}
            aria-current={on ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm ${on ? "bg-brand/25 font-semibold text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
