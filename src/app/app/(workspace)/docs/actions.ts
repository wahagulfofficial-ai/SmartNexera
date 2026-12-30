"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/workspace/context";
import { canUseAssistant } from "@/lib/workspace/billing";
import { DM_BUCKET, removeFiles, service } from "@/lib/docmaster/engine";
import { log } from "@/lib/docmaster/server";
import { isUuid } from "@/lib/fm/server";
import { plainNumber } from "@/lib/docmaster/templates";

const FONTS = ["", "Arial", "Calibri", "Times New Roman", "Noto Sans"];

export async function saveBrand(fd: FormData) {
  const { workspace, user, isAdmin, status, supabase } = await requireMember();
  const back = (q: string): never => redirect(`/app/docs/brand?${q}`);
  if (!isAdmin || !canUseAssistant(status)) back("error=forbidden");
  const s = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
  const vat = plainNumber(s("vat_rate", 10));
  const currency = s("currency", 3).toUpperCase();
  const color = s("color", 7);
  if ((vat && !(Number(vat) >= 0 && Number(vat) <= 100)) || !/^([A-Z]{3})?$/.test(currency) || !/^(#[0-9a-fA-F]{6})?$/.test(color)) back("error=validation");
  const { data: old } = await supabase.from("dm_brand").select("logo_path").eq("workspace_id", workspace.id).maybeSingle();
  let logo: string | null = old?.logo_path ?? null;
  const file = fd.get("logo");
  if (file instanceof File && file.size > 0) {
    const data = new Uint8Array(await file.arrayBuffer());
    const png = data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
    const jpg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    if (file.size > 2 * 1024 * 1024 || (!png && !jpg)) back("error=logo");
    logo = `${workspace.id}/brand/${randomUUID()}.${png ? "png" : "jpg"}`;
    const { error } = await service().storage.from(DM_BUCKET).upload(logo, data, { contentType: png ? "image/png" : "image/jpeg" });
    if (error) back("error=error");
  } else if (fd.get("remove_logo")) logo = null;
  const { error } = await service().from("dm_brand").upsert({
    workspace_id: workspace.id, company_name: s("company_name", 160), address: s("address", 400), phone: s("phone", 60), email: s("email", 160), website: s("website", 160), tax_number: s("tax_number", 60),
    currency, vat_rate: vat ? Number(vat) : null, color, font: FONTS.includes(s("font", 60)) ? s("font", 60) : "", logo_path: logo, updated_by: user.id, updated_at: new Date().toISOString(),
  });
  if (error) { console.error("[docmaster] brand", error.message); back("error=error"); }
  if (old?.logo_path && old.logo_path !== logo) await removeFiles([old.logo_path]);
  revalidatePath("/app/docs", "layout");
  back("saved=1");
}

export async function removeTemplate(fd: FormData) {
  const { workspace, user, isAdmin, supabase } = await requireMember();
  const id = fd.get("id");
  if (!isUuid(id)) redirect("/app/docs/new");
  const { data } = await supabase.from("dm_templates").select("id, name, file_path, created_by").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (data && (isAdmin || data.created_by === user.id)) {
    await service().from("dm_templates").delete().eq("id", data.id);
    await removeFiles([data.file_path]);
    await log({ ws: workspace.id, userId: user.id }, "remove_template", null, { name: data.name });
  }
  redirect("/app/docs/new");
}
