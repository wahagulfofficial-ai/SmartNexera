import type { Localized } from "../i18n/config";

export type AgentText = {
  name: string;
  description: string;
  features: string[];
};

export type Agent = {
  id?: string;
  slug: string;
  /** Lucide icon name used for the generated illustration when no image is uploaded */
  icon: string;
  imageUrl?: string | null;
  sortOrder: number;
  isActive: boolean;
  content: Localized<AgentText>;
};

type Seed = [slug: string, icon: string, en: AgentText, ar: AgentText];

const seeds: Seed[] = [
  [
    "customer-support",
    "headset",
    { name: "Customer Support Agent", description: "Answers customer questions instantly and resolves common issues around the clock.", features: ["24/7 instant replies", "FAQ and policy answers", "Escalation to your team"] },
    { name: "وكيل خدمة العملاء", description: "يجيب على أسئلة العملاء فوراً ويحل المشكلات الشائعة على مدار الساعة.", features: ["ردود فورية 24/7", "إجابات الأسئلة والسياسات", "التصعيد إلى فريقك"] },
  ],
  [
    "receptionist",
    "phone",
    { name: "Receptionist Agent", description: "Greets visitors, shares business information and collects appointment requests.", features: ["Business info and hours", "Appointment requests", "Message taking"] },
    { name: "وكيل الاستقبال", description: "يرحب بالزوار ويشارك معلومات العمل ويجمع طلبات المواعيد.", features: ["معلومات العمل وساعات الدوام", "طلبات المواعيد", "تسجيل الرسائل"] },
  ],
  [
    "restaurant-order-taking",
    "utensils",
    { name: "Restaurant Order Taking Agent", description: "Takes orders from your menu, calculates totals and handles pickup or delivery questions.", features: ["Menu guidance", "Order totals from your prices", "Pickup, delivery and reservations"] },
    { name: "وكيل طلبات المطاعم", description: "يستقبل الطلبات من قائمتك ويحسب الإجمالي ويجيب عن الاستلام والتوصيل.", features: ["إرشاد في القائمة", "حساب الإجمالي من أسعارك", "الاستلام والتوصيل والحجوزات"] },
  ],
  [
    "sales",
    "trending-up",
    { name: "Sales Agent", description: "Explains your products, answers objections and moves prospects towards a purchase.", features: ["Product recommendations", "Quote requests", "Follow-up reminders"] },
    { name: "وكيل المبيعات", description: "يشرح منتجاتك ويرد على الاعتراضات ويقود العملاء نحو الشراء.", features: ["توصيات المنتجات", "طلبات عروض الأسعار", "تذكيرات المتابعة"] },
  ],
  [
    "lead-generation",
    "magnet",
    { name: "Lead Generation Agent", description: "Engages website visitors, qualifies them and captures contact details for your team.", features: ["Visitor qualification", "Contact capture", "CRM-ready lead data"] },
    { name: "وكيل جذب العملاء", description: "يتفاعل مع زوار الموقع ويؤهلهم ويجمع بيانات التواصل لفريقك.", features: ["تأهيل الزوار", "جمع بيانات التواصل", "بيانات جاهزة لنظام العملاء"] },
  ],
  [
    "social-media",
    "share-2",
    { name: "Social Media Agent", description: "Drafts posts and captions and replies to comments on connected accounts.", features: ["Post and caption drafts", "Content calendar", "Comment replies where connected"] },
    { name: "وكيل وسائل التواصل", description: "يكتب المنشورات والنصوص ويرد على التعليقات في الحسابات المرتبطة.", features: ["مسودات المنشورات والنصوص", "تقويم المحتوى", "الرد على التعليقات عند الربط"] },
  ],
  [
    "marketing",
    "megaphone",
    { name: "Marketing Agent", description: "Helps plan campaigns, write marketing copy and organise promotions.", features: ["Campaign ideas", "Ad and email copy", "Promotion planning"] },
    { name: "وكيل التسويق", description: "يساعد في تخطيط الحملات وكتابة النصوص التسويقية وتنظيم العروض.", features: ["أفكار الحملات", "نصوص الإعلانات والبريد", "تخطيط العروض"] },
  ],
  [
    "hr-assistant",
    "id-card",
    { name: "HR Assistant Agent", description: "Answers employee questions about policies, leave and onboarding.", features: ["Policy questions", "Leave request guidance", "Onboarding checklists"] },
    { name: "وكيل الموارد البشرية", description: "يجيب على أسئلة الموظفين حول السياسات والإجازات والتهيئة.", features: ["أسئلة السياسات", "إرشاد طلبات الإجازة", "قوائم التهيئة"] },
  ],
  [
    "recruitment",
    "user-search",
    { name: "Recruitment Agent", description: "Screens applicants, answers candidate questions and organises interview requests.", features: ["Candidate screening questions", "Job information", "Interview scheduling requests"] },
    { name: "وكيل التوظيف", description: "يفرز المتقدمين ويجيب على أسئلة المرشحين وينظم طلبات المقابلات.", features: ["أسئلة فرز المرشحين", "معلومات الوظائف", "طلبات جدولة المقابلات"] },
  ],
  [
    "helpdesk",
    "life-buoy",
    { name: "Helpdesk Agent", description: "Guides users through troubleshooting and creates tickets where integrated.", features: ["Step-by-step troubleshooting", "Knowledge-base answers", "Ticket creation where available"] },
    { name: "وكيل مكتب الدعم", description: "يرشد المستخدمين في حل المشكلات وينشئ التذاكر عند توفر الربط.", features: ["حل المشكلات خطوة بخطوة", "إجابات من قاعدة المعرفة", "إنشاء التذاكر حسب التوفر"] },
  ],
  [
    "appointment-booking",
    "calendar-check",
    { name: "Appointment Booking Agent", description: "Collects appointment requests with preferred dates and sends them to your team.", features: ["Preferred date and time capture", "Service selection", "Confirmation messages"] },
    { name: "وكيل حجز المواعيد", description: "يجمع طلبات المواعيد مع التواريخ المفضلة ويرسلها إلى فريقك.", features: ["تحديد التاريخ والوقت المفضل", "اختيار الخدمة", "رسائل التأكيد"] },
  ],
  [
    "e-commerce",
    "shopping-cart",
    { name: "E-commerce Agent", description: "Helps shoppers find products, answers order questions and reduces abandoned carts.", features: ["Product search and comparison", "Order and shipping questions", "Upsell suggestions"] },
    { name: "وكيل التجارة الإلكترونية", description: "يساعد المتسوقين في إيجاد المنتجات ويجيب على أسئلة الطلبات ويقلل السلات المتروكة.", features: ["البحث عن المنتجات ومقارنتها", "أسئلة الطلب والشحن", "اقتراحات منتجات إضافية"] },
  ],
  [
    "travel-assistant",
    "plane",
    { name: "Travel Assistant Agent", description: "Suggests trips and packages and collects travel inquiry details.", features: ["Destination suggestions", "Package information", "Inquiry collection"] },
    { name: "وكيل المساعد السياحي", description: "يقترح الرحلات والباقات ويجمع تفاصيل استفسارات السفر.", features: ["اقتراح الوجهات", "معلومات الباقات", "جمع الاستفسارات"] },
  ],
  [
    "real-estate",
    "building-2",
    { name: "Real Estate Agent", description: "Answers property questions, shares listings and books viewing requests.", features: ["Property information", "Buyer and tenant qualification", "Viewing requests"] },
    { name: "وكيل العقارات", description: "يجيب على أسئلة العقارات ويشارك العروض ويحجز طلبات المعاينة.", features: ["معلومات العقارات", "تأهيل المشترين والمستأجرين", "طلبات المعاينة"] },
  ],
  [
    "finance-assistant",
    "wallet",
    { name: "Finance Assistant Agent", description: "Helps organise invoices, expense questions and payment reminders.", features: ["Invoice and expense questions", "Payment reminders", "Simple financial summaries"] },
    { name: "وكيل المساعد المالي", description: "يساعد في تنظيم الفواتير وأسئلة المصروفات وتذكيرات الدفع.", features: ["أسئلة الفواتير والمصروفات", "تذكيرات الدفع", "ملخصات مالية مبسطة"] },
  ],
  [
    "data-analysis",
    "bar-chart-3",
    { name: "Data Analysis Agent", description: "Turns your business data into clear summaries and insights.", features: ["Report summaries", "Trend highlights", "Plain-language insights"] },
    { name: "وكيل تحليل البيانات", description: "يحوّل بيانات عملك إلى ملخصات ورؤى واضحة.", features: ["ملخصات التقارير", "إبراز الاتجاهات", "رؤى بلغة واضحة"] },
  ],
  [
    "hotel-booking",
    "bed-double",
    { name: "Hotel Booking Agent", description: "Answers guest questions and collects room booking requests.", features: ["Room and amenity info", "Booking requests", "Guest FAQs"] },
    { name: "وكيل حجز الفنادق", description: "يجيب على أسئلة النزلاء ويجمع طلبات حجز الغرف.", features: ["معلومات الغرف والمرافق", "طلبات الحجز", "أسئلة النزلاء"] },
  ],
  [
    "logistics",
    "truck",
    { name: "Logistics Agent", description: "Handles shipment inquiries, delivery updates and pickup requests.", features: ["Shipment inquiries", "Delivery status updates where integrated", "Pickup requests"] },
    { name: "وكيل الخدمات اللوجستية", description: "يتعامل مع استفسارات الشحن وتحديثات التوصيل وطلبات الاستلام.", features: ["استفسارات الشحنات", "تحديثات التوصيل عند الربط", "طلبات الاستلام"] },
  ],
  [
    "education",
    "graduation-cap",
    { name: "Education Agent", description: "Answers student and parent questions about courses, schedules and enrolment.", features: ["Course information", "Enrolment questions", "Learning support"] },
    { name: "وكيل التعليم", description: "يجيب على أسئلة الطلاب وأولياء الأمور حول الدورات والجداول والتسجيل.", features: ["معلومات الدورات", "أسئلة التسجيل", "دعم التعلم"] },
  ],
  [
    "personal-assistant",
    "sparkles",
    { name: "Personal Assistant Agent", description: "Keeps you organised with reminders, drafts and daily summaries.", features: ["Reminders and to-dos", "Email and message drafts", "Daily summaries"] },
    { name: "وكيل المساعد الشخصي", description: "يبقيك منظماً بالتذكيرات والمسودات والملخصات اليومية.", features: ["التذكيرات والمهام", "مسودات البريد والرسائل", "ملخصات يومية"] },
  ],
];

export const defaultAgents: Agent[] = seeds.map(([slug, icon, en, ar], i) => ({
  slug,
  icon,
  imageUrl: null,
  sortOrder: i + 1,
  isActive: true,
  content: { en, ar },
}));
