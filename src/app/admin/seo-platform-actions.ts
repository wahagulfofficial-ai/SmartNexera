"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/auth";

const BACK = "/admin/seo-platform";

const schema = z.object({
  orgId: z.string().uuid(),
  status: z.enum(["active", "suspended"]),
  reason: z.string().trim().max(300).optional(),
});

/**
 * Super Admin: suspend or reactivate an SEO Manager organization.
 * The database function checks is_admin() again and writes the activity log;
 * suspension blocks every member's access without exposing tenant data.
 */
export async function setSeoOrgStatus(formData: FormData) {
  const { supabase } = await requireAdmin();
  const parsed = schema.safeParse({
    orgId: formData.get("orgId"),
    status: formData.get("status"),
    reason: (formData.get("reason") as string | null) ?? undefined,
  });
  if (!parsed.success) redirect(`${BACK}?error=${encodeURIComponent("Invalid request.")}`);
  const { orgId, status, reason } = parsed.data;
  if (status === "suspended" && !reason) redirect(`${BACK}?error=${encodeURIComponent("Give a reason for the suspension.")}`);
  const { error } = await supabase.rpc("seo_admin_set_org_status", { p_org: orgId, p_status: status, p_reason: reason ?? null });
  if (error) redirect(`${BACK}?error=${encodeURIComponent(error.message === "forbidden" ? "Super Admin access required." : "Could not update the organization.")}`);
  revalidatePath(BACK);
  redirect(`${BACK}?saved=1`);
}
