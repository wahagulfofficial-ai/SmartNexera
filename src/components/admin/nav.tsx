"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SearchCheck,
  BarChart3, Bot, Briefcase, Building2, CalendarDays, CheckSquare, ClipboardList, FileText, FolderKanban, Inbox,
  KanbanSquare, LayoutDashboard, Megaphone, MessageSquare, Plug, ScrollText, Search, Settings, Sparkles, Star, Tag,
  Users, Workflow,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon; phase?: number; roles?: string[] };
type Group = { label: string; items: Item[] };

const ADMIN = ["owner", "admin"];

/**
 * Dashboard navigation (spec §9). Sections from later phases are listed so
 * the owner can see the roadmap, but they are not links until they exist.
 */
const groups: Group[] = [
  {
    label: "Sales",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/assistant", label: "AI Sales Assistant", icon: Sparkles },
      { href: "/admin/agent-team", label: "AI Agent Team", icon: Bot, phase: 3 },
      { href: "/admin/lead-finder", label: "Lead Finder", icon: Search, phase: 3 },
      { href: "/admin/research", label: "Business Research", icon: ClipboardList, phase: 3 },
      { href: "/admin/leads", label: "CRM", icon: Users },
      { href: "/admin/companies", label: "Companies", icon: Building2 },
      { href: "/admin/pipeline", label: "Sales Pipeline", icon: KanbanSquare },
      { href: "/admin/inbox", label: "Unified Inbox", icon: Inbox, phase: 4 },
      { href: "/admin/conversations", label: "Website Chats", icon: MessageSquare, roles: ADMIN },
      { href: "/admin/approvals", label: "Pending Approvals", icon: CheckSquare, phase: 4 },
      { href: "/admin/campaigns", label: "Campaigns", icon: Megaphone, phase: 4 },
      { href: "/admin/appointments", label: "Appointments & Demos", icon: CalendarDays, phase: 4 },
      { href: "/admin/quotations", label: "Quotations", icon: FileText, phase: 4 },
      { href: "/admin/customers", label: "Customers", icon: Briefcase, phase: 4 },
      { href: "/admin/projects", label: "Projects", icon: FolderKanban, phase: 4 },
      { href: "/admin/marketing", label: "Marketing", icon: Megaphone, phase: 4 },
      { href: "/admin/reports", label: "Reports", icon: BarChart3, phase: 4 },
    ],
  },
  {
    label: "Website",
    items: [
      { href: "/admin/services", label: "Services", icon: Workflow, roles: ADMIN },
      { href: "/admin/pricing", label: "Pricing", icon: Tag, roles: ADMIN },
      { href: "/admin/agents", label: "Agent Catalogue", icon: Bot, roles: ADMIN },
      { href: "/admin/testimonials", label: "Testimonials", icon: Star, roles: ADMIN },
      { href: "/admin/seo", label: "SEO Health", icon: SearchCheck, roles: ADMIN },
    ],
  },
  {
    label: "AI Assistant SaaS",
    items: [
      { href: "/admin/workspaces", label: "Customers & Plan", icon: Building2, roles: ADMIN },
      { href: "/admin/seo-platform", label: "SEO Manager orgs", icon: SearchCheck, roles: ADMIN },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/integrations", label: "Integrations", icon: Plug, phase: 5 },
      { href: "/admin/settings", label: "Settings", icon: Settings, roles: ADMIN },
      { href: "/admin/audit", label: "Audit Logs", icon: ScrollText, roles: ADMIN },
    ],
  },
];

export function AdminNav({ role }: { role: string }) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto lg:block lg:space-y-5 lg:overflow-visible">
      {groups.map((g) => (
        <div key={g.label} className="flex gap-1 lg:block lg:space-y-0.5">
          <p className="hidden px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 lg:block">{g.label}</p>
          {g.items
            .filter((i) => !i.roles || i.roles.includes(role))
            .map(({ href, label, icon: Icon, phase }) => {
              if (phase) {
                return (
                  <span
                    key={href}
                    title={`Planned for Phase ${phase}`}
                    className="hidden cursor-default items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-600 lg:flex"
                  >
                    <Icon className="h-4 w-4" /> {label}
                    <span className="ms-auto rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-500">P{phase}</span>
                  </span>
                );
              }
              const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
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
        </div>
      ))}
    </nav>
  );
}
