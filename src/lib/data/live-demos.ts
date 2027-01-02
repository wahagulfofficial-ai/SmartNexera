import type { Locale } from "@/lib/i18n/config";

/** Agents visitors can try right now. They run as separate projects, so the site only links to them. */
export const liveDemos: { slug: string; icon: string; url: string; content: Record<Locale, { name: string; description: string; features: string[] }> }[] = [
  {
    slug: "cheap-flight-agent",
    icon: "plane",
    url: "https://cheap-flight-agent.vercel.app",
    content: {
      en: {
        name: "Cheap Flight Agent",
        description: "Helps travellers flying from Doha search for low fares, by form or by chat.",
        features: ["One-way, return and multi-city", "Chat assistant for flight questions", "English, Arabic, Urdu and Hindi"],
      },
      ar: {
        name: "وكيل الرحلات الرخيصة",
        description: "يساعد المسافرين من الدوحة في البحث عن أسعار منخفضة، بالنموذج أو بالمحادثة.",
        features: ["ذهاب فقط وذهاب وعودة ووجهات متعددة", "مساعد محادثة لأسئلة الرحلات", "العربية والإنجليزية والأردية والهندية"],
      },
    },
  },
];
