import type { Locale } from "./i18n/config";

export type WhatsAppTopic =
  | "general"
  | "website"
  | "chatbot"
  | "digital-employee"
  | "restaurant"
  | "custom"
  | "receptionist"
  | "helpdesk"
  | "automation"
  | "social"
  | "agent";

const messages: Record<WhatsAppTopic, Record<Locale, string>> = {
  general: {
    en: "Hello SmartNexera, I would like to know more about your services.",
    ar: "مرحباً SmartNexera، أود معرفة المزيد عن خدماتكم.",
  },
  website: {
    en: "Hello SmartNexera, I am interested in website development for my business.",
    ar: "مرحباً SmartNexera، أنا مهتم بتطوير موقع إلكتروني لعملي.",
  },
  chatbot: {
    en: "Hello SmartNexera, I am interested in an AI chatbot for my business.",
    ar: "مرحباً SmartNexera، أنا مهتم بروبوت محادثة ذكي لعملي.",
  },
  "digital-employee": {
    en: "Hello SmartNexera, I would like to learn about AI digital employees.",
    ar: "مرحباً SmartNexera، أود التعرف على الموظفين الرقميين بالذكاء الاصطناعي.",
  },
  restaurant: {
    en: "Hello SmartNexera, I am interested in the Restaurant AI Agent.",
    ar: "مرحباً SmartNexera، أنا مهتم بوكيل الذكاء الاصطناعي للمطاعم.",
  },
  custom: {
    en: "Hello SmartNexera, I would like to discuss a custom AI solution.",
    ar: "مرحباً SmartNexera، أود مناقشة حل ذكاء اصطناعي مخصص.",
  },
  receptionist: {
    en: "Hello SmartNexera, I am interested in the AI Receptionist.",
    ar: "مرحباً SmartNexera، أنا مهتم بموظف الاستقبال الذكي.",
  },
  helpdesk: {
    en: "Hello SmartNexera, I am interested in the AI Helpdesk.",
    ar: "مرحباً SmartNexera، أنا مهتم بمكتب الدعم الذكي.",
  },
  automation: {
    en: "Hello SmartNexera, I would like to automate my business workflows.",
    ar: "مرحباً SmartNexera، أود أتمتة سير العمل في شركتي.",
  },
  social: {
    en: "Hello SmartNexera, I am interested in Social Media AI.",
    ar: "مرحباً SmartNexera، أنا مهتم بالذكاء الاصطناعي لوسائل التواصل الاجتماعي.",
  },
  agent: {
    en: "Hello SmartNexera, I am interested in an AI agent.",
    ar: "مرحباً SmartNexera، أنا مهتم بوكيل ذكاء اصطناعي.",
  },
};

/** Normalise any user-entered number (e.g. "00974 5006 3073", "+974...") to digits for wa.me. */
export function normalizeWhatsAppNumber(input: string): string {
  let digits = (input || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  return digits;
}

export function whatsappMessage(topic: WhatsAppTopic, locale: Locale, extra?: string) {
  const base = messages[topic]?.[locale] ?? messages.general[locale];
  return extra ? `${base} (${extra})` : base;
}

export function whatsappLink(number: string, topic: WhatsAppTopic = "general", locale: Locale = "en", extra?: string) {
  const n = normalizeWhatsAppNumber(number);
  return `https://wa.me/${n}?text=${encodeURIComponent(whatsappMessage(topic, locale, extra))}`;
}

/** Human friendly display: +974 5006 3073 */
export function formatWhatsAppDisplay(number: string) {
  const n = normalizeWhatsAppNumber(number);
  if (n.startsWith("974") && n.length === 11) return `+974 ${n.slice(3, 7)} ${n.slice(7)}`;
  return `+${n}`;
}
