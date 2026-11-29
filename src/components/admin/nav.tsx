"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, Inbox, LayoutDashboard, MessageSquare, Settings, Star, Tag, Workflow } from "lucide-react";

const items = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/leads", label: "Leads", icon: Inbox },
  { href: "/admin/conversations", label: "Conversations", icon: MessageSquare },
  { href: "/admin/agents", label: "AI Agents", icon: Bot },
  { href: "/admin/services", label: "Services", icon: Workflow },
  { href: "/admin/pricing", label: "Pricing", icon: Tag },
  { href: "/admin/testimonials", label: "Testimonials", icon: Star },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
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
