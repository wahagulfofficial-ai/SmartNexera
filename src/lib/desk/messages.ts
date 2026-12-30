import type { Locale } from "@/lib/i18n/config";

export type RequestStatus = "new" | "suggested" | "confirmed" | "declined";

export function formatWhen(at: string | Date, locale: Locale, timeZone: string) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", {
    weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone,
  }).format(new Date(at));
}

/** The WhatsApp reply in the customer's language. Staff press Send themselves. */
export function replyText(r: { name: string; salon: string; service: string; status: RequestStatus; when: string; suggested?: string | null }, locale: Locale) {
  if (locale === "ar") {
    const hi = `مرحباً ${r.name}، معك ${r.salon}.`;
    if (r.status === "confirmed") return `${hi} تم تأكيد موعدك: ${r.service}، ${r.when}. نراك قريباً.`;
    if (r.status === "suggested") return `${hi} بخصوص طلبك (${r.service})، الوقت المطلوب غير متاح. هل يناسبك ${r.suggested}؟`;
    if (r.status === "declined") return `${hi} نعتذر، لا يمكننا استقبالك في ${r.when} (${r.service}). راسلنا لاختيار وقت آخر.`;
    return `${hi} استلمنا طلبك: ${r.service}، ${r.when}.`;
  }
  const hi = `Hello ${r.name}, this is ${r.salon}.`;
  if (r.status === "confirmed") return `${hi} Your appointment is confirmed: ${r.service}, ${r.when}. See you then.`;
  if (r.status === "suggested") return `${hi} About your request for ${r.service}: the time you asked for is not available. Would ${r.suggested} suit you?`;
  if (r.status === "declined") return `${hi} Sorry, we cannot see you on ${r.when} for ${r.service}. Message us to find another time.`;
  return `${hi} We received your request for ${r.service}, ${r.when}.`;
}

export const waUrl = (phone: string, text?: string) => `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
