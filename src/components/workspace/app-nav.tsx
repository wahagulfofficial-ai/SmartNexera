"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Building2, CalendarCheck, CalendarClock, ContactRound, House, MessageCircleQuestion, CheckSquare, CreditCard, FileText, Settings, UserRound, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon; admin?: boolean };

export function AppNav({ labels, desk, isAdmin }: { desk?: Record<"home" | "requests" | "enquiries" | "followUps" | "customers" | "settings" | "team" | "billing" | "account", string>; labels: Record<"myDay" | "tasks" | "facility" | "documents" | "team" | "billing" | "settings" | "account", string>; isAdmin: boolean }) {
  const pathname = usePathname();
  // A salon gets the front desk instead of the assistant and facility pages.
  const items: Item[] = desk ? [
    { href: "/app", label: desk.home, icon: House },
    { href: "/app/desk/requests", label: desk.requests, icon: CalendarClock },
    { href: "/app/desk/enquiries", label: desk.enquiries, icon: MessageCircleQuestion },
    { href: "/app/desk/follow-ups", label: desk.followUps, icon: Bell },
    { href: "/app/desk/customers", label: desk.customers, icon: ContactRound },
    { href: "/app/desk/settings", label: desk.settings, icon: Settings, admin: true },
    { href: "/app/team", label: desk.team, icon: Users, admin: true },
    { href: "/app/billing", label: desk.billing, icon: CreditCard, admin: true },
    { href: "/app/account", label: desk.account, icon: UserRound },
  ] : [
    { href: "/app", label: labels.myDay, icon: CalendarCheck },
    { href: "/app/tasks", label: labels.tasks, icon: CheckSquare },
    { href: "/app/fm", label: labels.facility, icon: Building2 },
    { href: "/app/docs", label: labels.documents, icon: FileText },
    { href: "/app/team", label: labels.team, icon: Users, admin: true },
    { href: "/app/billing", label: labels.billing, icon: CreditCard, admin: true },
    { href: "/app/settings", label: labels.settings, icon: Settings, admin: true },
    { href: "/app/account", label: labels.account, icon: UserRound },
  ];
  // Salon staff work on phones: show every page at once instead of a row that scrolls sideways.
  const phone = desk ? `grid ${isAdmin ? "grid-cols-5" : "grid-cols-3"} gap-1` : "flex gap-1 overflow-x-auto";
  const phoneItem = desk ? "min-w-0 flex-col gap-1 px-1 text-center text-[11px] leading-tight lg:flex-row lg:gap-3 lg:px-3 lg:text-start lg:text-sm" : "shrink-0 gap-3 px-3 text-sm";
  return (
    <nav className={`${phone} lg:block lg:space-y-0.5 lg:overflow-visible`}>
      {items
        .filter((i) => !i.admin || isAdmin)
        .map(({ href, label, icon: Icon }) => {
          const active = href === "/app" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center rounded-xl py-2 transition ${phoneItem} ${
                active ? "bg-brand/20 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" /> {label}
            </Link>
          );
        })}
    </nav>
  );
}
