"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { normalizePhone } from "@/lib/crm/normalize";
import { sendRequestAlert } from "@/lib/desk/email";
import { formatWhen } from "@/lib/desk/messages";
import { getPublicPage } from "@/lib/desk/public";
import { isLocale } from "@/lib/i18n/config";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { getServerClient } from "@/lib/supabase/server";
import { zonedLocalToUtc } from "@/lib/workspace/time";

type Values = Record<"service" | "day" | "time" | "name" | "phone" | "note", string>;
export type BookState = { reference?: string; error?: string; values?: Values };

const schema = z.object({
  service: z.string().uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  name: z.string().min(2).max(120),
  note: z.string().max(500),
});

export async function submitRequest(slug: string, locale: string, _prev: BookState, formData: FormData): Promise<BookState> {
  const result = await save(slug, locale, formData);
  if (!result.error) return result;
  // Sent back so a form posted before the page finished loading keeps what was typed.
  const str = (k: string) => String(formData.get(k) ?? "").slice(0, 500);
  return { ...result, values: { service: str("service"), day: str("day"), time: str("time"), name: str("name"), phone: str("phone"), note: str("note") } };
}

async function save(slug: string, locale: string, formData: FormData): Promise<BookState> {
  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const h = await headers();
  // A hidden field that only automated senders fill in.
  if (str("website")) return { reference: "------" };
  const parsed = schema.safeParse({ service: str("service"), day: str("day"), time: str("time"), name: str("name"), note: str("note") });
  if (!parsed.success) return { error: "validation" };
  const v = parsed.data;
  const page = await getPublicPage(String(slug));
  if (!page) return { error: "page_closed" };
  const phone = normalizePhone(str("phone"), page.country);
  if (!phone) return { error: "phone" };
  const startsAt = zonedLocalToUtc(`${v.day}T${v.time}`, page.timeZone);
  if (!startsAt) return { error: "validation" };

  // Per salon and address, after the checks: phones on one mobile network can share an address,
  // and a typing mistake should not count. The database has its own limits as well.
  if (!rateLimit(`book:${slug.toLowerCase()}:${getClientIp(h)}`, 10, 10 * 60 * 1000).ok) return { error: "too_many" };

  const supabase = await getServerClient();
  if (!supabase) return { error: "error" };
  const lang = isLocale(locale) ? locale : "en";
  const { data, error } = await supabase.rpc("fd_submit_request", {
    p_slug: slug, p_service: v.service, p_starts_at: startsAt.toISOString(), p_name: v.name, p_phone: phone, p_note: v.note, p_locale: lang,
  });
  if (error || typeof data !== "string") {
    const known = ["time_unavailable", "too_many", "page_closed", "validation"].find((k) => error?.message.includes(k));
    if (!known) console.error("[book] request failed:", error?.message);
    return { error: known ?? "error" };
  }
  await sendRequestAlert(slug, {
    reference: data, name: v.name, service: page.services.find((s) => s.id === v.service)?.en ?? "", when: formatWhen(startsAt, "en", page.timeZone),
    link: `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}/app/desk/requests`,
  });
  return { reference: data };
}
