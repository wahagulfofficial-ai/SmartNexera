import type { Localized } from "../i18n/config";
import type { WhatsAppTopic } from "../whatsapp";

export type ServiceIcon =
  | "globe"
  | "message"
  | "users"
  | "utensils"
  | "phone"
  | "headset"
  | "share"
  | "workflow"
  | "bot";

export type ServiceText = {
  title: string;
  short: string;
  description: string;
  benefits: string[];
  features: string[];
};

export type Service = {
  slug: string;
  icon: ServiceIcon;
  whatsappTopic: WhatsAppTopic;
  /** Key used to match rows in the pricing table */
  pricingKey?: string;
  sortOrder: number;
  isActive: boolean;
  content: Localized<ServiceText>;
};

export const serviceSlugs = [
  "website-development",
  "ai-chatbots",
  "ai-digital-employees",
  "restaurant-ai-agent",
  "ai-receptionist",
  "ai-helpdesk",
  "social-media-ai",
  "business-automation",
] as const;

export const defaultServices: Service[] = [
  {
    slug: "website-development",
    icon: "globe",
    whatsappTopic: "website",
    pricingKey: "website-development",
    sortOrder: 1,
    isActive: true,
    content: {
      en: {
        title: "Website Development",
        short: "Fast, modern and SEO-ready websites for business, restaurants, e-commerce and more.",
        description:
          "We design and build professional websites that load fast, look great on every device and turn visitors into customers. From a single landing page to a full corporate or e-commerce site, every build is responsive, secure and ready to grow with your business.",
        benefits: [
          "A professional online presence that builds trust",
          "Mobile-first design that works on every screen",
          "SEO-ready structure so customers can find you",
          "Easy to connect with AI chatbots and WhatsApp",
        ],
        features: [
          "Business and corporate websites",
          "Restaurant websites with menus",
          "E-commerce stores",
          "Landing pages for campaigns",
          "Custom web applications",
          "English and Arabic (RTL) support",
        ],
      },
      ar: {
        title: "تطوير المواقع الإلكترونية",
        short: "مواقع حديثة وسريعة وجاهزة لمحركات البحث للشركات والمطاعم والمتاجر الإلكترونية.",
        description:
          "نصمم ونطور مواقع احترافية سريعة التحميل وجذابة على جميع الأجهزة وتحوّل الزوار إلى عملاء. من صفحة هبوط واحدة إلى موقع شركة متكامل أو متجر إلكتروني، كل موقع متجاوب وآمن وجاهز للنمو مع أعمالك.",
        benefits: [
          "حضور رقمي احترافي يبني الثقة",
          "تصميم يبدأ من الجوال ويعمل على كل الشاشات",
          "بنية جاهزة لمحركات البحث ليجدك العملاء",
          "سهولة الربط مع روبوتات المحادثة وواتساب",
        ],
        features: [
          "مواقع الشركات والأعمال",
          "مواقع المطاعم مع قوائم الطعام",
          "المتاجر الإلكترونية",
          "صفحات الهبوط للحملات",
          "تطبيقات ويب مخصصة",
          "دعم العربية والإنجليزية",
        ],
      },
    },
  },
  {
    slug: "ai-chatbots",
    icon: "message",
    whatsappTopic: "chatbot",
    pricingKey: "ai-chatbots",
    sortOrder: 2,
    isActive: true,
    content: {
      en: {
        title: "AI Chatbots",
        short: "Answer customer FAQs, collect leads and automate conversations around the clock.",
        description:
          "Our AI chatbots are trained on your business information so they can answer questions accurately, qualify leads and hand conversations to your team when needed. They work on your website and can be connected to other channels where available.",
        benefits: [
          "Reply to customers instantly, 24/7",
          "Capture leads even outside working hours",
          "Reduce repetitive questions for your team",
          "Consistent, on-brand answers",
        ],
        features: [
          "Customer FAQ answering",
          "Lead collection and qualification",
          "Automated conversation flows",
          "Hand-off to WhatsApp or a human",
          "Multilingual conversations",
          "Conversation history for review",
        ],
      },
      ar: {
        title: "روبوتات المحادثة الذكية",
        short: "الإجابة على أسئلة العملاء وجمع العملاء المحتملين وأتمتة المحادثات على مدار الساعة.",
        description:
          "يتم تدريب روبوتات المحادثة لدينا على معلومات عملك لتجيب بدقة وتؤهل العملاء المحتملين وتحوّل المحادثة إلى فريقك عند الحاجة. تعمل على موقعك ويمكن ربطها بقنوات أخرى حسب التوفر.",
        benefits: [
          "رد فوري على العملاء على مدار الساعة",
          "جمع العملاء المحتملين حتى خارج أوقات العمل",
          "تقليل الأسئلة المتكررة على فريقك",
          "إجابات متسقة تعكس هوية علامتك",
        ],
        features: [
          "الإجابة على الأسئلة الشائعة",
          "جمع وتأهيل العملاء المحتملين",
          "مسارات محادثة مؤتمتة",
          "التحويل إلى واتساب أو موظف",
          "محادثات متعددة اللغات",
          "سجل المحادثات للمراجعة",
        ],
      },
    },
  },
  {
    slug: "ai-digital-employees",
    icon: "users",
    whatsappTopic: "digital-employee",
    pricingKey: "ai-digital-employees",
    sortOrder: 3,
    isActive: true,
    content: {
      en: {
        title: "AI Digital Employees",
        short: "Virtual business assistants that handle everyday tasks for your team.",
        description:
          "AI digital employees are virtual assistants configured for specific roles in your business, such as answering inquiries, organising requests, drafting replies or preparing reports. They work alongside your team so people can focus on higher-value work.",
        benefits: [
          "Extra capacity without extra headcount",
          "Tasks handled consistently every time",
          "Available outside office hours",
          "Configured around your own processes",
        ],
        features: [
          "Role-based assistants (sales, support, admin)",
          "Task and request handling",
          "Drafting replies and documents",
          "Data entry and summaries",
          "Integration with your tools where available",
          "Human review where it matters",
        ],
      },
      ar: {
        title: "الموظفون الرقميون بالذكاء الاصطناعي",
        short: "مساعدون افتراضيون ينجزون المهام اليومية لفريقك.",
        description:
          "الموظفون الرقميون هم مساعدون افتراضيون يتم إعدادهم لأدوار محددة في عملك، مثل الرد على الاستفسارات وتنظيم الطلبات وصياغة الردود وإعداد التقارير. يعملون جنباً إلى جنب مع فريقك ليتفرغ الأشخاص للأعمال الأهم.",
        benefits: [
          "طاقة عمل إضافية دون توظيف إضافي",
          "إنجاز المهام بشكل متسق في كل مرة",
          "متاحون خارج أوقات الدوام",
          "مصممون وفق إجراءات عملك",
        ],
        features: [
          "مساعدون حسب الدور (مبيعات، دعم، إدارة)",
          "معالجة المهام والطلبات",
          "صياغة الردود والمستندات",
          "إدخال البيانات والملخصات",
          "الربط مع أدواتك حسب التوفر",
          "مراجعة بشرية عند الحاجة",
        ],
      },
    },
  },
  {
    slug: "restaurant-ai-agent",
    icon: "utensils",
    whatsappTopic: "restaurant",
    pricingKey: "restaurant-ai-agent",
    sortOrder: 4,
    isActive: true,
    content: {
      en: {
        title: "Restaurant AI Agent",
        short: "Menu assistance, orders, totals, pickup and delivery inquiries and reservations.",
        description:
          "A dedicated AI agent for restaurants that helps guests explore your menu, build their order, see order totals based on your configured prices, ask about pickup or delivery and request reservations, so your staff can focus on the kitchen and the guests in front of them.",
        benefits: [
          "Never miss an order or reservation request",
          "Faster answers during busy hours",
          "Accurate totals from your own menu prices",
          "Less time on the phone for your staff",
        ],
        features: [
          "Menu questions and recommendations",
          "Order taking with order totals",
          "Pickup and delivery inquiries",
          "Table reservation requests",
          "Opening hours and location info",
          "English and Arabic conversations",
        ],
      },
      ar: {
        title: "وكيل الذكاء الاصطناعي للمطاعم",
        short: "مساعدة في قائمة الطعام والطلبات وحساب الإجمالي واستفسارات الاستلام والتوصيل والحجوزات.",
        description:
          "وكيل ذكاء اصطناعي مخصص للمطاعم يساعد الضيوف على استكشاف قائمتك وتكوين طلبهم ومعرفة إجمالي الطلب بناءً على أسعارك المحددة والاستفسار عن الاستلام أو التوصيل وطلب الحجوزات، ليتفرغ فريقك للمطبخ والضيوف.",
        benefits: [
          "لا تفوّت أي طلب أو حجز",
          "إجابات أسرع في أوقات الذروة",
          "حساب دقيق للإجمالي من أسعار قائمتك",
          "وقت أقل على الهاتف لموظفيك",
        ],
        features: [
          "أسئلة القائمة والتوصيات",
          "استقبال الطلبات مع حساب الإجمالي",
          "استفسارات الاستلام والتوصيل",
          "طلبات حجز الطاولات",
          "معلومات ساعات العمل والموقع",
          "محادثات بالعربية والإنجليزية",
        ],
      },
    },
  },
  {
    slug: "ai-receptionist",
    icon: "phone",
    whatsappTopic: "receptionist",
    pricingKey: "ai-receptionist",
    sortOrder: 5,
    isActive: true,
    content: {
      en: {
        title: "AI Receptionist",
        short: "Handle customer inquiries, appointment requests and business information.",
        description:
          "Your AI receptionist greets every customer, answers common questions about your business, collects appointment requests and passes the details to your team, so no inquiry goes unanswered.",
        benefits: [
          "Every inquiry answered, day or night",
          "Organised appointment requests",
          "Professional first impression",
          "Frees your front desk for in-person guests",
        ],
        features: [
          "Business information and FAQs",
          "Appointment request collection",
          "Service and location details",
          "Message taking for your team",
          "WhatsApp hand-off",
          "Multilingual greetings",
        ],
      },
      ar: {
        title: "موظف الاستقبال الذكي",
        short: "التعامل مع استفسارات العملاء وطلبات المواعيد ومعلومات العمل.",
        description:
          "يستقبل موظف الاستقبال الذكي كل عميل ويجيب على الأسئلة الشائعة عن عملك ويجمع طلبات المواعيد وينقل التفاصيل إلى فريقك، فلا يبقى أي استفسار دون رد.",
        benefits: [
          "الرد على كل استفسار ليلاً ونهاراً",
          "طلبات مواعيد منظمة",
          "انطباع أول احترافي",
          "تفريغ مكتب الاستقبال للضيوف الحاضرين",
        ],
        features: [
          "معلومات العمل والأسئلة الشائعة",
          "جمع طلبات المواعيد",
          "تفاصيل الخدمات والموقع",
          "تسجيل الرسائل لفريقك",
          "التحويل إلى واتساب",
          "ترحيب متعدد اللغات",
        ],
      },
    },
  },
  {
    slug: "ai-helpdesk",
    icon: "headset",
    whatsappTopic: "helpdesk",
    pricingKey: "ai-helpdesk",
    sortOrder: 6,
    isActive: true,
    content: {
      en: {
        title: "AI Helpdesk",
        short: "Customer support, FAQs and ticket integration where available.",
        description:
          "An AI helpdesk that resolves common support questions instantly, guides customers through troubleshooting and creates or updates tickets in your support system where an integration is available.",
        benefits: [
          "Shorter waiting times for customers",
          "Support team focuses on complex cases",
          "Consistent answers from your knowledge base",
          "Clear hand-off when a human is needed",
        ],
        features: [
          "Knowledge-base powered answers",
          "Step-by-step troubleshooting",
          "Ticket creation where integrated",
          "Escalation to your team",
          "Customer satisfaction follow-up",
          "Conversation logs",
        ],
      },
      ar: {
        title: "مكتب الدعم الذكي",
        short: "دعم العملاء والأسئلة الشائعة والربط مع أنظمة التذاكر حسب التوفر.",
        description:
          "مكتب دعم ذكي يحل أسئلة الدعم الشائعة فوراً ويرشد العملاء خلال خطوات حل المشكلات وينشئ أو يحدّث التذاكر في نظام الدعم لديك عند توفر الربط.",
        benefits: [
          "وقت انتظار أقل للعملاء",
          "تركيز فريق الدعم على الحالات المعقدة",
          "إجابات متسقة من قاعدة معرفتك",
          "تحويل واضح عند الحاجة إلى موظف",
        ],
        features: [
          "إجابات مبنية على قاعدة المعرفة",
          "حل المشكلات خطوة بخطوة",
          "إنشاء التذاكر عند توفر الربط",
          "التصعيد إلى فريقك",
          "متابعة رضا العملاء",
          "سجلات المحادثات",
        ],
      },
    },
  },
  {
    slug: "social-media-ai",
    icon: "share",
    whatsappTopic: "social",
    pricingKey: "social-media-ai",
    sortOrder: 7,
    isActive: true,
    content: {
      en: {
        title: "Social Media AI",
        short: "Content, captions, scheduling and customer engagement where connected.",
        description:
          "Social Media AI helps you plan and create posts, write captions in your brand voice, schedule content and respond to comments and messages on connected accounts, so your brand stays active without taking over your day.",
        benefits: [
          "Consistent posting without the stress",
          "Captions that match your brand voice",
          "Faster replies to comments and messages",
          "More time for running your business",
        ],
        features: [
          "Content ideas and post drafts",
          "Caption and hashtag writing",
          "Scheduling on connected accounts",
          "Comment and message replies where connected",
          "Bilingual content (English and Arabic)",
          "Monthly content planning",
        ],
      },
      ar: {
        title: "الذكاء الاصطناعي لوسائل التواصل",
        short: "المحتوى والتعليقات والجدولة والتفاعل مع العملاء على الحسابات المرتبطة.",
        description:
          "يساعدك الذكاء الاصطناعي لوسائل التواصل في تخطيط المنشورات وإنشائها وكتابة النصوص بأسلوب علامتك وجدولة المحتوى والرد على التعليقات والرسائل في الحسابات المرتبطة، لتبقى علامتك نشطة دون أن تستهلك يومك.",
        benefits: [
          "نشر منتظم دون ضغط",
          "نصوص تعكس أسلوب علامتك",
          "ردود أسرع على التعليقات والرسائل",
          "وقت أكثر لإدارة عملك",
        ],
        features: [
          "أفكار المحتوى ومسودات المنشورات",
          "كتابة النصوص والوسوم",
          "الجدولة على الحسابات المرتبطة",
          "الرد على التعليقات والرسائل عند الربط",
          "محتوى ثنائي اللغة",
          "تخطيط المحتوى الشهري",
        ],
      },
    },
  },
  {
    slug: "business-automation",
    icon: "workflow",
    whatsappTopic: "automation",
    pricingKey: "business-automation",
    sortOrder: 8,
    isActive: true,
    content: {
      en: {
        title: "Business Automation",
        short: "Workflows, notifications, integrations and lead management.",
        description:
          "We connect your tools and automate repetitive work: new leads flow into the right place, your team gets notified instantly, data syncs between systems and follow-ups happen on time.",
        benefits: [
          "Hours saved every week on manual tasks",
          "Fewer errors from copy and paste",
          "Faster response to every lead",
          "Clear visibility of your pipeline",
        ],
        features: [
          "Custom workflow automation",
          "Email and WhatsApp notifications",
          "Integrations between your tools",
          "Lead capture and routing",
          "Automatic follow-ups",
          "Reports and dashboards",
        ],
      },
      ar: {
        title: "أتمتة الأعمال",
        short: "سير العمل والإشعارات والتكاملات وإدارة العملاء المحتملين.",
        description:
          "نربط أدواتك ونؤتمت الأعمال المتكررة: يصل العملاء المحتملون إلى المكان الصحيح ويتلقى فريقك الإشعارات فوراً وتتزامن البيانات بين الأنظمة وتتم المتابعات في وقتها.",
        benefits: [
          "توفير ساعات أسبوعياً من المهام اليدوية",
          "أخطاء أقل من النسخ واللصق",
          "استجابة أسرع لكل عميل محتمل",
          "رؤية واضحة لمسار المبيعات",
        ],
        features: [
          "أتمتة سير عمل مخصصة",
          "إشعارات البريد وواتساب",
          "تكامل بين أدواتك",
          "جمع العملاء المحتملين وتوجيههم",
          "متابعات تلقائية",
          "تقارير ولوحات متابعة",
        ],
      },
    },
  },
];
