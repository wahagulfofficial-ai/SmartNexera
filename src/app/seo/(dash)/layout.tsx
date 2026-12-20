import Link from "next/link";
import { Bell, CheckSquare, Globe, LayoutDashboard, LogOut, Plus, Shield, Users } from "lucide-react";
import { requireOrg } from "@/lib/seo/context";
import { ROLE_LABELS } from "@/lib/seo/types";
import { LogoMark } from "@/components/ui/logo";
import { WebsiteSwitcher } from "@/components/seo/switcher";
import { signOutApp } from "../../app/actions";
import { switchOrg } from "../actions";

export const dynamic = "force-dynamic";

export default async function SeoDashLayout({ children }: { children: React.ReactNode }) {
  const { orgs, org, sites, user, supabase } = await requireOrg();
  const [{ count: pending }, { count: unread }] = await Promise.all([
    supabase.from("seo_approvals").select("id", { count: "exact", head: true }).eq("org_id", org.id).eq("status", "pending"),
    supabase.from("seo_notifications").select("id", { count: "exact", head: true }).eq("org_id", org.id).is("read_at", null),
  ]);
  const nav = [
    { href: "/seo", label: "Overview", icon: LayoutDashboard },
    { href: "/seo/approvals", label: "Approvals", icon: CheckSquare, badge: pending },
    { href: "/seo/notifications", label: "Alerts", icon: Bell, badge: unread },
    ...(org.role === "owner" ? [{ href: "/seo/team", label: "Team & access", icon: Users }] : []),
    { href: "/seo/account", label: "Account security", icon: Shield },
  ];
  return (
    <div className="lg:flex">
      <aside className="border-b border-white/10 bg-navy-800/60 p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-e">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link href="/seo" className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="h-8 w-8 shrink-0" />
            <span className="min-w-0">
              <span className="block truncate font-bold">{org.name}</span>
              <span className="block truncate text-xs text-slate-500">AI SEO Manager · {ROLE_LABELS[org.role]}</span>
            </span>
          </Link>
          <form action={signOutApp} className="lg:hidden">
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300"><LogOut className="h-4 w-4" /> Sign out</button>
          </form>
        </div>
        {orgs.length > 1 && (
          <form action={switchOrg} className="mb-3 flex gap-2">
            <select name="org" defaultValue={org.id} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-navy px-2 py-1.5 text-xs">
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button type="submit" className="rounded-lg border border-white/10 px-2 text-xs">Switch</button>
          </form>
        )}
        <div className="mb-4">
          <p className="mb-1 flex items-center gap-1.5 text-xs uppercase tracking-wider text-slate-500"><Globe className="h-3.5 w-3.5" /> Website</p>
          <WebsiteSwitcher sites={sites.map((s) => ({ id: s.id, name: s.name }))} current={null} />
        </div>
        <nav className="min-h-0 space-y-1 lg:flex-1 lg:overflow-y-auto">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
              <span className="flex items-center gap-2.5"><n.icon className="h-4 w-4" /> {n.label}</span>
              {n.badge ? <span className="rounded-full bg-brand px-2 text-xs font-semibold text-white">{n.badge}</span> : null}
            </Link>
          ))}
          {(org.role === "owner" || org.role === "seo_manager") && (
            <Link href="/seo/websites/new" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-cyan hover:bg-white/5"><Plus className="h-4 w-4" /> Add website</Link>
          )}
          <div className="pt-3">
            <p className="px-3 pb-1 text-xs uppercase tracking-wider text-slate-500">Websites ({sites.length})</p>
            {sites.map((s) => (
              <Link key={s.id} href={`/seo/w/${s.id}/overview`} className="block truncate rounded-lg px-3 py-1.5 text-sm text-slate-400 hover:bg-white/5 hover:text-white">
                {s.verified_at ? "●" : "○"} {s.name}
              </Link>
            ))}
          </div>
        </nav>
        <div className="mt-4 hidden border-t border-white/10 pt-4 lg:block">
          <p className="mb-2 truncate text-xs text-slate-500">{user.email}</p>
          <form action={signOutApp}>
            <button type="submit" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white"><LogOut className="h-4 w-4" /> Sign out</button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-8">{children}</main>
    </div>
  );
}
