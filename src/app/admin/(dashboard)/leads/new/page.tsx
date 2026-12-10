import { requirePermission } from "@/lib/admin/auth";
import { getServices } from "@/lib/content";
import { PageHeader } from "@/components/admin/ui";
import { NewLeadForm } from "./new-lead-form";

export default async function NewLeadPage() {
  const { supabase } = await requirePermission("crm.write");
  const [services, staff, sources] = await Promise.all([
    getServices(),
    supabase.from("user_roles").select("user_id, full_name, role"),
    supabase.from("lead_sources").select("key, label").eq("is_active", true).order("label"),
  ]);
  return (
    <>
      <PageHeader title="New lead" />
      <NewLeadForm
        services={[...services.map((s) => s.content.en.title), "Custom AI Integration"]}
        staff={staff.data ?? []}
        sources={(sources.data ?? []) as { key: string; label: string }[]}
      />
    </>
  );
}
