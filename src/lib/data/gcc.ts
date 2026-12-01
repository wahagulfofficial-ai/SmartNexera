import type { Localized } from "../i18n/config";

export type GccCountry = {
  slug: string;
  /** ISO 3166-1 alpha-2 */
  code: string;
  flag: string;
  dialCode: string;
  currency: string;
  name: Localized<string>;
  cities: Localized<string[]>;
  /** Short, original positioning line for the country page */
  intro: Localized<string>;
  /** Sectors we highlight for this market */
  focus: Localized<string[]>;
};

export const gccCountries: GccCountry[] = [
  {
    slug: "qatar",
    code: "QA",
    flag: "🇶🇦",
    dialCode: "+974",
    currency: "QAR",
    name: { en: "Qatar", ar: "قطر" },
    cities: { en: ["Doha", "Lusail", "Al Wakrah", "Al Khor"], ar: ["الدوحة", "لوسيل", "الوكرة", "الخور"] },
    intro: {
      en: "Our home market. We help Qatari businesses launch bilingual websites, AI assistants and automation that serve customers in Arabic and English around the clock.",
      ar: "سوقنا الأساسي. نساعد الشركات في قطر على إطلاق مواقع ثنائية اللغة ومساعدين أذكياء وأنظمة أتمتة تخدم العملاء بالعربية والإنجليزية على مدار الساعة.",
    },
    focus: {
      en: ["Restaurants and cafes", "Clinics", "Real estate", "Contracting and services"],
      ar: ["المطاعم والمقاهي", "العيادات", "العقارات", "المقاولات والخدمات"],
    },
  },
  {
    slug: "uae",
    code: "AE",
    flag: "🇦🇪",
    dialCode: "+971",
    currency: "AED",
    name: { en: "United Arab Emirates", ar: "الإمارات العربية المتحدة" },
    cities: { en: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman"], ar: ["دبي", "أبوظبي", "الشارقة", "عجمان"] },
    intro: {
      en: "For fast-moving UAE businesses, we build conversion-focused websites, AI sales and support agents, and WhatsApp-first customer journeys.",
      ar: "للشركات سريعة النمو في الإمارات، نبني مواقع تركّز على التحويل ووكلاء ذكاء اصطناعي للمبيعات والدعم ورحلات عملاء تبدأ من واتساب.",
    },
    focus: {
      en: ["E-commerce", "Hospitality and travel", "Real estate", "Professional services"],
      ar: ["التجارة الإلكترونية", "الضيافة والسفر", "العقارات", "الخدمات المهنية"],
    },
  },
  {
    slug: "saudi-arabia",
    code: "SA",
    flag: "🇸🇦",
    dialCode: "+966",
    currency: "SAR",
    name: { en: "Saudi Arabia", ar: "المملكة العربية السعودية" },
    cities: { en: ["Riyadh", "Jeddah", "Dammam", "Khobar"], ar: ["الرياض", "جدة", "الدمام", "الخبر"] },
    intro: {
      en: "Supporting the Kingdom's digital growth with Arabic-first AI assistants, scalable websites and automation for growing teams.",
      ar: "ندعم التحول الرقمي في المملكة بمساعدين أذكياء يتحدثون العربية أولاً ومواقع قابلة للتوسع وأتمتة للفرق المتنامية.",
    },
    focus: {
      en: ["Retail", "Healthcare", "Education", "Logistics"],
      ar: ["التجزئة", "الرعاية الصحية", "التعليم", "الخدمات اللوجستية"],
    },
  },
  {
    slug: "kuwait",
    code: "KW",
    flag: "🇰🇼",
    dialCode: "+965",
    currency: "KWD",
    name: { en: "Kuwait", ar: "الكويت" },
    cities: { en: ["Kuwait City", "Hawalli", "Salmiya", "Farwaniya"], ar: ["مدينة الكويت", "حولي", "السالمية", "الفروانية"] },
    intro: {
      en: "Helping Kuwaiti businesses answer every inquiry instantly, take orders online and keep customers engaged on WhatsApp and social media.",
      ar: "نساعد الشركات في الكويت على الرد الفوري على كل استفسار واستقبال الطلبات أونلاين والتفاعل مع العملاء عبر واتساب ووسائل التواصل.",
    },
    focus: {
      en: ["Restaurants and delivery", "Retail", "Salons and beauty", "Clinics"],
      ar: ["المطاعم والتوصيل", "التجزئة", "الصالونات والتجميل", "العيادات"],
    },
  },
  {
    slug: "bahrain",
    code: "BH",
    flag: "🇧🇭",
    dialCode: "+973",
    currency: "BHD",
    name: { en: "Bahrain", ar: "البحرين" },
    cities: { en: ["Manama", "Muharraq", "Riffa", "Hamad Town"], ar: ["المنامة", "المحرق", "الرفاع", "مدينة حمد"] },
    intro: {
      en: "From startups to established firms, we give Bahraini businesses modern websites and AI employees that work around the clock.",
      ar: "من الشركات الناشئة إلى الشركات الراسخة، نقدم للشركات في البحرين مواقع حديثة وموظفين أذكياء يعملون على مدار الساعة.",
    },
    focus: {
      en: ["Financial and professional services", "Hospitality", "Retail", "Education"],
      ar: ["الخدمات المالية والمهنية", "الضيافة", "التجزئة", "التعليم"],
    },
  },
  {
    slug: "oman",
    code: "OM",
    flag: "🇴🇲",
    dialCode: "+968",
    currency: "OMR",
    name: { en: "Oman", ar: "عُمان" },
    cities: { en: ["Muscat", "Salalah", "Sohar", "Nizwa"], ar: ["مسقط", "صلالة", "صحار", "نزوى"] },
    intro: {
      en: "We help Omani businesses get online professionally and automate customer service, bookings and follow-ups.",
      ar: "نساعد الشركات في عُمان على الحضور الرقمي باحترافية وأتمتة خدمة العملاء والحجوزات والمتابعات.",
    },
    focus: {
      en: ["Tourism and hotels", "Restaurants", "Logistics", "Real estate"],
      ar: ["السياحة والفنادق", "المطاعم", "الخدمات اللوجستية", "العقارات"],
    },
  },
];

export const gccCountryNamesEn = gccCountries.map((c) => c.name.en);
