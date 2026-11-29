import type { Localized } from "../i18n/config";

export type PricingPlan = {
  id?: string;
  serviceKey: string;
  /** null or undefined means "Contact for Pricing" */
  price: number | null;
  currency: string;
  sortOrder: number;
  isFeatured: boolean;
  isActive: boolean;
  content: Localized<{ name: string; period?: string; description?: string; features: string[] }>;
};

/**
 * Default plans have NO price on purpose. Prices are configured from the
 * admin dashboard; until then the site shows "Contact for Pricing".
 */
export const defaultPricing: PricingPlan[] = [
  {
    serviceKey: "website-development", price: null, currency: "QAR", sortOrder: 1, isFeatured: false, isActive: true,
    content: {
      en: { name: "Website Development", description: "Business, restaurant, e-commerce, landing page and custom websites.", features: ["Responsive, mobile-first design", "SEO-ready structure", "English and Arabic support", "WhatsApp integration"] },
      ar: { name: "تطوير المواقع", description: "مواقع الأعمال والمطاعم والمتاجر وصفحات الهبوط والمواقع المخصصة.", features: ["تصميم متجاوب يبدأ من الجوال", "بنية جاهزة لمحركات البحث", "دعم العربية والإنجليزية", "ربط مع واتساب"] },
    },
  },
  {
    serviceKey: "ai-chatbots", price: null, currency: "QAR", sortOrder: 2, isFeatured: true, isActive: true,
    content: {
      en: { name: "AI Chatbot", description: "A website chatbot trained on your business.", features: ["FAQ answering", "Lead collection", "WhatsApp hand-off", "Conversation history"] },
      ar: { name: "روبوت المحادثة الذكي", description: "روبوت محادثة لموقعك مدرّب على معلومات عملك.", features: ["الإجابة على الأسئلة الشائعة", "جمع العملاء المحتملين", "التحويل إلى واتساب", "سجل المحادثات"] },
    },
  },
  {
    serviceKey: "ai-receptionist", price: null, currency: "QAR", sortOrder: 3, isFeatured: false, isActive: true,
    content: {
      en: { name: "AI Receptionist", description: "Inquiries, appointment requests and business information.", features: ["Business information", "Appointment requests", "Message taking", "Multilingual"] },
      ar: { name: "موظف الاستقبال الذكي", description: "الاستفسارات وطلبات المواعيد ومعلومات العمل.", features: ["معلومات العمل", "طلبات المواعيد", "تسجيل الرسائل", "متعدد اللغات"] },
    },
  },
  {
    serviceKey: "restaurant-ai-agent", price: null, currency: "QAR", sortOrder: 4, isFeatured: false, isActive: true,
    content: {
      en: { name: "Restaurant AI Agent", description: "Menu help, orders, totals, pickup, delivery and reservations.", features: ["Menu assistance", "Orders with totals", "Pickup and delivery inquiries", "Reservation requests"] },
      ar: { name: "وكيل المطاعم الذكي", description: "مساعدة القائمة والطلبات والإجمالي والاستلام والتوصيل والحجوزات.", features: ["مساعدة في القائمة", "طلبات مع الإجمالي", "استفسارات الاستلام والتوصيل", "طلبات الحجز"] },
    },
  },
  {
    serviceKey: "ai-digital-employees", price: null, currency: "QAR", sortOrder: 5, isFeatured: false, isActive: true,
    content: {
      en: { name: "AI Digital Employee", description: "A virtual assistant configured for a role in your business.", features: ["Role-based setup", "Task handling", "Drafts and summaries", "Human review options"] },
      ar: { name: "الموظف الرقمي", description: "مساعد افتراضي مُعدّ لدور محدد في عملك.", features: ["إعداد حسب الدور", "معالجة المهام", "مسودات وملخصات", "خيارات المراجعة البشرية"] },
    },
  },
  {
    serviceKey: "business-automation", price: null, currency: "QAR", sortOrder: 6, isFeatured: false, isActive: true,
    content: {
      en: { name: "Business Automation", description: "Workflows, notifications, integrations and lead management.", features: ["Workflow design", "Notifications", "Tool integrations", "Lead routing"] },
      ar: { name: "أتمتة الأعمال", description: "سير العمل والإشعارات والتكاملات وإدارة العملاء المحتملين.", features: ["تصميم سير العمل", "الإشعارات", "تكامل الأدوات", "توجيه العملاء المحتملين"] },
    },
  },
];
