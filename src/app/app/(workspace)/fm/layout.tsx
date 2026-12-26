import type { Metadata } from "next";
import { FmTabs } from "@/components/fm/tabs";
import { requireFm } from "@/lib/fm/server";

export const metadata: Metadata = { title: "Facility management" };

export default async function FmLayout({ children }: { children: React.ReactNode }) {
  const { f, isManager, departments } = await requireFm();
  const t = f.tabs;
  const items = [
    { href: "/app/fm", label: t.overview },
    { href: "/app/fm/maintenance", label: t.maintenance },
    { href: "/app/fm/documents", label: t.documents },
    { href: "/app/fm/contractors", label: t.contractors },
    { href: "/app/fm/checklists", label: t.checklists },
    { href: "/app/fm/observations", label: t.observations },
    { href: "/app/fm/equipment", label: t.equipment },
    ...(isManager ? [{ href: "/app/fm/reports", label: t.reports }, { href: "/app/fm/settings", label: t.settings }] : []),
  ];
  return (
    <div>
      <FmTabs items={items} />
      {departments.length === 0 && <p className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{f.access.noDepartments}</p>}
      {children}
    </div>
  );
}
