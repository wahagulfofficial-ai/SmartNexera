import { requirePermission } from "@/lib/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { Importer } from "./importer";

export default async function ImportPage() {
  const { supabase } = await requirePermission("crm.import");
  const { data } = await supabase.from("lead_sources").select("key, label, is_inbound").eq("is_active", true).order("label");
  const sources = (data ?? []).filter((s) => !s.is_inbound).map((s) => ({ key: s.key as string, label: s.label as string }));
  return (
    <>
      <PageHeader title="Import leads from CSV" />
      <Importer sources={sources} />
    </>
  );
}
