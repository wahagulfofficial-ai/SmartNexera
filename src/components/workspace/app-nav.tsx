"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, CalendarCheck, CheckSquare, CreditCard, Settings, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon; admin?: boolean };

export function AppNav({ labels, isAdmin }: { labels: Record<"myDay" | "tasks" | "facility" | "team" | "billing" | "settings" | "account", string>; isAdmin: boolean }) {
  const pathname = usePathname();
  const items: Item[] = [
    { href: "/app", label: labels.myDay, icon: CalendarCheck },
    { href: "/app/tasks", label: labels.tasks, icon: CheckSquare },
    { href: "/app/fm", label: labels.facility, icon: Building2 },
    { href: "/app/team", label: labels.team, icon: Users, admin: true },
    { href: "/app/billing", label: labels.billing, icon: CreditCard, admin: true },
    { href: "/app/settings", label: labels.settings, icon: Settings, admin: true },
    { href: "/app/account", label: labels.account, icon: UserRound },
  ];
  return (
    <nav className="flex gap-1 overflow-x-auto lg:block lg:space-y-0.5 lg:overflow-visible">
      {items
        .filter((i) => !i.admin || isAdmin)
        .map(({ href, label, icon: Icon }) => {
          const active = href === "/app" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                active ? "bg-brand/20 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </Link>
          );
        })}
    </nav>
  );
}
