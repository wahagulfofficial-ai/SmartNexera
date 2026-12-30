import Link from "next/link";
import { LogOut } from "lucide-react";
import { requireMember } from "@/lib/workspace/context";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { trialDaysLeft } from "@/lib/workspace/billing";
import { jobRoleLabel } from "@/lib/workspace/role-packs";
import { AppNav } from "@/components/workspace/app-nav";
import { LogoMark } from "@/components/ui/logo";
import { getDeskDictionary } from "@/lib/desk/i18n";
import { isSalon } from "@/lib/desk/server";
import { signOutApp } from "../actions";
import { switchLanguage } from "../desk-actions";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { workspace, member, user, status, subscription, isAdmin, locale, customRoles } = await requireMember();
  const t = getWorkspaceDictionary(locale).app;
  const desk = isSalon(workspace.industry) ? getDeskDictionary(locale) : null;
  const language = desk && (
    <form action={switchLanguage} className="shrink-0">
      <button type="submit" lang={locale === "ar" ? "en" : "ar"} className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:border-white/30 hover:text-white">{desk.otherLanguage}</button>
    </form>
  );
  const days = trialDaysLeft(subscription.trialEndsAt);

  return (
    <div className="lg:flex">
      <aside className="border-b print:hidden border-white/10 bg-navy-800/60 p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-e">
        <div className="mb-4 flex items-center justify-between gap-3 lg:mb-6">
          <Link href="/app" className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="h-8 w-8 shrink-0" />
            <span className="min-w-0">
              <span dir="auto" className="block truncate font-bold rtl:text-right">{workspace.name}</span>
              <span className="block truncate text-xs text-slate-500">{desk ? desk.product : "SmartNexera AI Assistant"}</span>
            </span>
          </Link>
          {/* Phones and tablets: the sidebar footer with Sign out is hidden, so keep it in the header. */}
          <div className="flex shrink-0 gap-2 lg:hidden">
          {language}
          <form action={signOutApp}>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:border-white/30 hover:text-white"
            >
              <LogOut className="h-4 w-4 rtl:-scale-x-100" /> {t.nav.signOut}
            </button>
          </form>
          </div>
        </div>
        <div className="min-h-0 lg:flex-1 lg:overflow-y-auto">
          <AppNav labels={t.nav} desk={desk?.nav} isAdmin={isAdmin} />
        </div>
        <div className="mt-4 hidden border-t border-white/10 pt-4 lg:block">
          <p className="truncate text-sm">{member.fullName || user.email}</p>
          <p className="mb-3 truncate text-xs text-slate-500">{jobRoleLabel(member.jobRole, locale, customRoles)}</p>
          {language && <div className="mb-3">{language}</div>}
          <form action={signOutApp}>
            <button type="submit" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white">
              <LogOut className="h-4 w-4" /> {t.nav.signOut}
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-8 print:p-0">
        {status === "trialing" && (
          <div className="mb-6 flex flex-wrap items-center justify-between print:hidden gap-2 rounded-xl border border-cyan/20 bg-cyan/5 px-4 py-2.5 text-sm text-cyan">
            <span>{t.trialBanner(days)}</span>
            {isAdmin && <Link href="/app/billing" className="font-semibold underline-offset-4 hover:underline">{t.upgrade}</Link>}
          </div>
        )}
        {status === "expired" && (
          <div className="mb-6 rounded-xl border print:hidden border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            {desk ? desk.readOnly : t.expiredBanner} {isAdmin && <Link href="/app/billing" className="font-semibold underline">{t.upgrade}</Link>}
          </div>
        )}
        {status === "suspended" && (
          <div className="mb-6 rounded-xl border print:hidden border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{t.suspendedBanner}</div>
        )}
        {children}
      </main>
    </div>
  );
}
