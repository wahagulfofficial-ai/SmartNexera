"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/auth";
import { bool, int, readLocalized, slugify, str } from "@/lib/admin/form-utils";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import { iconNames } from "@/lib/icons";

const LEAD_STATUSES = ["new", "contacted", "interested", "quotation_sent", "converted", "lost"] as const;
const uuid = z.string().uuid();

function refreshSite() {
  revalidatePath("/", "layout");
}

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

async function uploadImage(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"], file: File | null, folder: string) {
  if (!file || file.size === 0) return null;
  if (file.size > 2 * 1024 * 1024) throw new Error("Image must be 2 MB or smaller");
  const allowed: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };
  const ext = allowed[file.type];
  if (!ext) throw new Error("Image must be PNG, JPG, WEBP or SVG");
  const path = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const { error } = await supabase.storage.from("public-assets").upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  return supabase.storage.from("public-assets").getPublicUrl(path).data.publicUrl;
}

/* ------------------------------- Auth ------------------------------- */

export async function signOut() {
  const { supabase } = await requireAdmin();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

/* ------------------------------- Leads ------------------------------ */

export async function updateLead(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = uuid.parse(str(formData, "id"));
  const status = z.enum(LEAD_STATUSES).parse(str(formData, "status"));
  const notes = str(formData, "notes", 8000);
  const { error } = await supabase.from("leads").update({ status, notes }).eq("id", id);
  if (error) fail(`/admin/leads/${id}`, error.message);
  revalidatePath("/admin/leads");
  redirect(`/admin/leads/${id}?saved=1`);
}

export async function updateLeadStatus(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = uuid.parse(str(formData, "id"));
  const status = z.enum(LEAD_STATUSES).parse(str(formData, "status"));
  await supabase.from("leads").update({ status }).eq("id", id);
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}

export async function deleteLead(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = uuid.parse(str(formData, "id"));
  await supabase.from("leads").delete().eq("id", id);
  revalidatePath("/admin/leads");
  redirect("/admin/leads?deleted=1");
}

/* ------------------------------- Agents ----------------------------- */

export async function saveAgent(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = `/admin/agents/${id || "new"}`;
  const content = readLocalized(formData, ["name", "description"], ["features"]);
  if (!content.en?.name) fail(back, "English name is required");
  const slug = slugify(str(formData, "slug") || String(content.en.name));
  const icon = str(formData, "icon");
  let imageUrl: string | null = str(formData, "image_url", 500) || null;
  try {
    const uploaded = await uploadImage(supabase, formData.get("image") as File | null, "agents");
    if (uploaded) imageUrl = uploaded;
  } catch (e) {
    fail(back, (e as Error).message);
  }
  if (bool(formData, "remove_image")) imageUrl = null;
  const row = {
    slug,
    icon: iconNames.includes(icon) ? icon : "bot",
    image_url: imageUrl,
    sort_order: int(formData, "sort_order"),
    is_active: bool(formData, "is_active"),
    content,
  };
  const { error } = id
    ? await supabase.from("ai_agents").update(row).eq("id", uuid.parse(id))
    : await supabase.from("ai_agents").insert(row);
  if (error) fail(back, error.message);
  refreshSite();
  redirect("/admin/agents?saved=1");
}

export async function deleteAgent(formData: FormData) {
  const { supabase } = await requireAdmin();
  await supabase.from("ai_agents").delete().eq("id", uuid.parse(str(formData, "id")));
  refreshSite();
  redirect("/admin/agents?deleted=1");
}

/* ------------------------------ Services ---------------------------- */

export async function saveService(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = `/admin/services/${id || "new"}`;
  const content = readLocalized(formData, ["title", "short", "description"], ["benefits", "features"]);
  if (!content.en?.title) fail(back, "English title is required");
  const icon = str(formData, "icon");
  const row = {
    slug: slugify(str(formData, "slug") || String(content.en.title)),
    icon: iconNames.includes(icon) ? icon : "bot",
    whatsapp_topic: str(formData, "whatsapp_topic", 40) || "general",
    pricing_key: str(formData, "pricing_key", 80) || null,
    sort_order: int(formData, "sort_order"),
    is_active: bool(formData, "is_active"),
    content,
  };
  const { error } = id
    ? await supabase.from("services").update(row).eq("id", uuid.parse(id))
    : await supabase.from("services").insert(row);
  if (error) fail(back, error.message);
  refreshSite();
  redirect("/admin/services?saved=1");
}

export async function deleteService(formData: FormData) {
  const { supabase } = await requireAdmin();
  await supabase.from("services").delete().eq("id", uuid.parse(str(formData, "id")));
  refreshSite();
  redirect("/admin/services?deleted=1");
}

/* ------------------------------ Pricing ----------------------------- */

export async function savePricing(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = `/admin/pricing/${id || "new"}`;
  const content = readLocalized(formData, ["name", "period", "description"], ["features"]);
  if (!content.en?.name) fail(back, "English name is required");
  const rawPrice = str(formData, "price", 20).replace(/,/g, "");
  let price: number | null = null;
  if (rawPrice) {
    price = Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) fail(back, "Price must be a positive number, or empty for Contact for Pricing");
  }
  const row = {
    service_key: slugify(str(formData, "service_key")) || "custom",
    price,
    currency: (str(formData, "currency", 3) || "QAR").toUpperCase(),
    sort_order: int(formData, "sort_order"),
    is_featured: bool(formData, "is_featured"),
    is_active: bool(formData, "is_active"),
    content,
  };
  const { error } = id
    ? await supabase.from("pricing").update(row).eq("id", uuid.parse(id))
    : await supabase.from("pricing").insert(row);
  if (error) fail(back, error.message);
  refreshSite();
  redirect("/admin/pricing?saved=1");
}

export async function deletePricing(formData: FormData) {
  const { supabase } = await requireAdmin();
  await supabase.from("pricing").delete().eq("id", uuid.parse(str(formData, "id")));
  refreshSite();
  redirect("/admin/pricing?deleted=1");
}

/* ---------------------------- Testimonials -------------------------- */

export async function saveTestimonial(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const back = `/admin/testimonials/${id || "new"}`;
  const content = Object.fromEntries(
    Object.entries(readLocalized(formData, ["quote"])).map(([l, v]) => [l, String(v.quote ?? "")]),
  );
  if (!content.en) fail(back, "English quote is required");
  const name = str(formData, "author_name", 120);
  if (!name) fail(back, "Author name is required");
  const rating = int(formData, "rating", 0);
  const row = {
    author_name: name,
    author_role: str(formData, "author_role", 120) || null,
    company: str(formData, "company", 160) || null,
    rating: rating >= 1 && rating <= 5 ? rating : null,
    sort_order: int(formData, "sort_order"),
    is_published: bool(formData, "is_published"),
    content,
  };
  const { error } = id
    ? await supabase.from("testimonials").update(row).eq("id", uuid.parse(id))
    : await supabase.from("testimonials").insert(row);
  if (error) fail(back, error.message);
  refreshSite();
  redirect("/admin/testimonials?saved=1");
}

export async function deleteTestimonial(formData: FormData) {
  const { supabase } = await requireAdmin();
  await supabase.from("testimonials").delete().eq("id", uuid.parse(str(formData, "id")));
  refreshSite();
  redirect("/admin/testimonials?deleted=1");
}

/* ----------------------------- Conversations ------------------------ */

export async function deleteConversation(formData: FormData) {
  const { supabase } = await requireAdmin();
  await supabase.from("conversations").delete().eq("id", uuid.parse(str(formData, "id")));
  revalidatePath("/admin/conversations");
  redirect("/admin/conversations?deleted=1");
}

/* ------------------------------ Settings ---------------------------- */

export async function saveSettings(formData: FormData) {
  const { supabase } = await requireAdmin();
  const whatsapp = normalizeWhatsAppNumber(str(formData, "whatsappNumber", 40));
  if (whatsapp.length < 8 || whatsapp.length > 15) fail("/admin/settings", "Enter the WhatsApp number in international format, e.g. 974 5006 3073");
  const email = str(formData, "contactEmail", 200);
  if (email && !z.string().email().safeParse(email).success) fail("/admin/settings", "Invalid contact email");

  let logoUrl: string | null = str(formData, "logoUrl", 500) || null;
  try {
    const uploaded = await uploadImage(supabase, formData.get("logo") as File | null, "branding");
    if (uploaded) logoUrl = uploaded;
  } catch (e) {
    fail("/admin/settings", (e as Error).message);
  }
  if (bool(formData, "removeLogo")) logoUrl = null;

  const address = Object.fromEntries(
    Object.entries(readLocalized(formData, ["address"])).map(([l, v]) => [l, String(v.address ?? "")]),
  );
  const heroTitle = Object.fromEntries(
    Object.entries(readLocalized(formData, ["heroTitle"])).map(([l, v]) => [l, String(v.heroTitle ?? "")]).filter(([, v]) => v),
  );
  const heroDescription = Object.fromEntries(
    Object.entries(readLocalized(formData, ["heroDescription"])).map(([l, v]) => [l, String(v.heroDescription ?? "")]).filter(([, v]) => v),
  );
  const socials = Object.fromEntries(
    ["instagram", "facebook", "linkedin", "x", "tiktok"]
      .map((k) => [k, str(formData, `social.${k}`, 300)])
      .filter(([, v]) => v && /^https:\/\//.test(v)),
  );

  const rows = [
    { key: "siteName", value: str(formData, "siteName", 80) || "SmartNexera" },
    { key: "whatsappNumber", value: whatsapp },
    { key: "contactEmail", value: email },
    { key: "logoUrl", value: logoUrl },
    { key: "address", value: address },
    { key: "socials", value: socials },
    { key: "heroTitle", value: heroTitle.en ? heroTitle : null },
    { key: "heroDescription", value: heroDescription.en ? heroDescription : null },
  ];
  const notificationEmail = str(formData, "notificationEmail", 200);
  if (notificationEmail && !z.string().email().safeParse(notificationEmail).success) fail("/admin/settings", "Invalid notification email");

  const { error } = await supabase.from("site_settings").upsert(rows, { onConflict: "key" });
  if (error) fail("/admin/settings", error.message);
  const { error: privError } = notificationEmail
    ? await supabase.from("private_settings").upsert({ key: "notificationEmail", value: notificationEmail }, { onConflict: "key" })
    : await supabase.from("private_settings").delete().eq("key", "notificationEmail");
  if (privError) fail("/admin/settings", privError.message);
  refreshSite();
  redirect("/admin/settings?saved=1");
}
