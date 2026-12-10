import Link from "next/link";
import { ExternalLink, LogOut } from "lucide-react";
import { requireStaff } from "@/lib/admin/auth";
import { AdminNav } from "@/components/admin/nav";
import { LogoMark } from "@/components/ui/logo";
import { signOut } from "../actions";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = await requireStaff();
  return (
    <div className="lg:flex">
      <aside className="border-b border-white/10 bg-navy-800/60 p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:flex-col lg:shrink-0 lg:border-b-0 lg:border-e">
        <div className="mb-4 flex items-center justify-between gap-3 lg:mb-8">
          <Link href="/admin" className="flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <span className="font-bold">SmartNexera</span>
          </Link>
          <Link href="/en" target="_blank" className="text-slate-400 hover:text-white" aria-label="View website">
            <ExternalLink className="h-4 w-4" />
          </Link>
        </div>
        <div className="min-h-0 lg:flex-1 lg:overflow-y-auto">
          <AdminNav role={role} />
        </div>
        <div className="mt-4 border-t border-white/10 pt-4">
          <p className="mb-2 truncate text-xs text-slate-500">{user.email} · <span className="capitalize">{role}</span></p>
          <form action={signOut}>
            <button type="submit" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-8">{children}</main>
    </div>
  );
}
