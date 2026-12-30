/** Copy for the public salon page. It describes only what the salon dashboard does today. */
import type { Locale } from "@/lib/i18n/config";

export const SALON_SIGN_UP = "sign-up?next=%2Fapp%2Fonboarding%3Ftype%3Dsalon";

const en = {
  metaTitle: "Salon Dashboard and Booking Page in Qatar",
  metaDescription: "A booking page and owner dashboard for salons. See appointment requests, enquiries and follow-ups in one place, in English and Arabic. 30-day free trial.",
  eyebrow: "For salons",
  title: "Every appointment request, in one place",
  text: "Share one booking link. Customers choose a service and a time, and your team confirms on WhatsApp. No more searching through chats, notebooks and staff phones.",
  start: "Start your 30-day free trial",
  whatsapp: "Ask us on WhatsApp",
  noCard: "No payment card needed. In English and Arabic.",
  signIn: "Already have an account? Sign in",
  example: "Example",
  sample: { name: "Sara", service: "Haircut", when: "Saturday 2 January at 11:00 am", second: "Maria", secondService: "Manicure", secondWhen: "Sunday 3 January at 5:30 pm" },
  featuresTitle: "What you and your team get",
  features: [
    { title: "Your own booking page", body: "Put the link on Instagram, WhatsApp or your website. It shows your services and only offers times inside your opening hours." },
    { title: "Appointment requests", body: "Confirm, suggest another time or decline. The WhatsApp reply is written for you, and your team presses Send." },
    { title: "Enquiries", body: "Note questions that come by phone, WhatsApp, Instagram or at the door, and see which ones still need an answer." },
    { title: "Follow-ups", body: "Set a date and a staff member. Anything late is marked, so nobody is forgotten." },
    { title: "Customers", body: "Find anyone by name or phone, with their requests, enquiries, follow-ups and your notes together." },
    { title: "Staff logins", body: "Your staff handle the daily work with their own login. Settings and billing stay with you." },
  ],
  stepsTitle: "How to start",
  steps: [
    { title: "Create your dashboard", body: "Sign up with your email and your salon's name." },
    { title: "Add your services and hours", body: "Write each service name in English, add the Arabic name, and set the days you are closed." },
    { title: "Share your booking link", body: "Switch the page on and copy the link. New requests appear on your Home screen." },
  ],
  trialTitle: "Free trial",
  trialLength: "Free for 30 days",
  trialNote: "After that you need a paid plan to continue. Ask us on WhatsApp for the price. Nothing is charged automatically. If you don't continue, you can still read your records but not change them, and your booking page closes.",
  moreTitle: "More for your salon, built to order",
  moreText: "These are separate services. Tell us what you need, and we agree the price and timing with you first.",
  more: [
    { title: "Salon website", body: "Your services, photos, offers and location, made for phones, in English and Arabic." },
    { title: "Website chatbot", body: "Answers questions about your services from the information you give it, and takes a name and number for your team." },
    { title: "WhatsApp assistant", body: "Answers common questions and collects appointment requests for your team to confirm. Setup needs WhatsApp's own business approval." },
    { title: "Customer support agent", body: "Answers routine questions and passes anything unusual to your staff." },
  ],
  moreButton: "Ask for a free consultation",
  faqTitle: "Questions salon owners ask",
  faq: [
    { q: "Is a request already a booking?", a: "No. The customer is told that it is a request. It becomes an appointment when your team confirms it." },
    { q: "Does it send WhatsApp messages by itself?", a: "No. The dashboard writes the reply and opens WhatsApp. Your team reads it and presses Send." },
    { q: "Do my customers need an app or an account?", a: "No. They open your link in any phone browser and enter their name and number." },
    { q: "Can other salons see my customers?", a: "No. Each salon has its own private records. Only people you invite can open yours." },
    { q: "Does it stop two people asking for the same time?", a: "No. Two customers can ask for the same time, because you may have more than one chair. You decide which requests to confirm." },
  ],
  endTitle: "Try it with your own salon",
  endText: "Set it up with your services and send yourself a test request before you share the link.",
};

export type SalonPageCopy = typeof en;

const ar: SalonPageCopy = {
  metaTitle: "لوحة تحكم وصفحة حجز للصالونات في قطر",
  metaDescription: "صفحة حجز ولوحة تحكم لأصحاب الصالونات. تابع طلبات المواعيد والاستفسارات والمتابعات في مكان واحد، بالعربية والإنجليزية. تجربة مجانية لمدة 30 يوماً.",
  eyebrow: "للصالونات",
  title: "كل طلبات المواعيد في مكان واحد",
  text: "شارك رابط حجز واحداً. يختار العميل الخدمة والوقت، ويؤكد فريقك الموعد عبر واتساب. لا حاجة بعد اليوم إلى البحث بين المحادثات والدفاتر وهواتف الموظفين.",
  start: "ابدأ تجربتك المجانية لمدة 30 يوماً",
  whatsapp: "اسألنا عبر واتساب",
  noCard: "لا حاجة إلى بطاقة دفع. بالعربية والإنجليزية.",
  signIn: "لديك حساب؟ سجّل الدخول",
  example: "مثال",
  sample: { name: "سارة", service: "قص شعر", when: "السبت، ٢ يناير في ١١:٠٠ ص", second: "ماريا", secondService: "مانيكير", secondWhen: "الأحد، ٣ يناير في ٥:٣٠ م" },
  featuresTitle: "ما الذي تحصل عليه أنت وفريقك",
  features: [
    { title: "صفحة حجز خاصة بصالونك", body: "ضع الرابط على إنستغرام أو واتساب أو موقعك. تعرض الصفحة خدماتك، ولا تتيح إلا الأوقات ضمن ساعات عملك." },
    { title: "طلبات المواعيد", body: "أكّد الطلب أو اقترح وقتاً آخر أو ارفضه. نص الرد على واتساب جاهز، وفريقك يضغط على زر الإرسال." },
    { title: "الاستفسارات", body: "سجّل الأسئلة التي تصل عبر الهاتف أو واتساب أو إنستغرام أو في الصالون، واعرف ما الذي ما زال ينتظر الرد." },
    { title: "المتابعات", body: "حدد التاريخ والموظف المسؤول. تظهر علامة على كل متابعة متأخرة حتى لا يُنسى أحد." },
    { title: "العملاء", body: "ابحث بالاسم أو رقم الهاتف، واطّلع على الطلبات والاستفسارات والمتابعات وملاحظاتك معاً." },
    { title: "حسابات الموظفين", body: "ينجز موظفوك العمل اليومي بحساباتهم الخاصة، وتبقى الإعدادات والفوترة لديك." },
  ],
  stepsTitle: "كيف تبدأ",
  steps: [
    { title: "أنشئ لوحة التحكم", body: "سجّل ببريدك الإلكتروني واسم صالونك." },
    { title: "أضف خدماتك وساعات العمل", body: "اكتب أسماء الخدمات بالإنجليزية، وأضف الاسم العربي، وحدد أيام الإغلاق." },
    { title: "شارك رابط الحجز", body: "شغّل الصفحة وانسخ الرابط. تظهر الطلبات الجديدة في الشاشة الرئيسية." },
  ],
  trialTitle: "التجربة المجانية",
  trialLength: "مجاناً لمدة 30 يوماً",
  trialNote: "بعد ذلك تحتاج إلى اشتراك مدفوع للمتابعة. اسألنا عن السعر عبر واتساب. لا يتم خصم أي مبلغ تلقائياً. إذا لم تتابع الاشتراك، يمكنك قراءة سجلاتك دون تعديلها، وتُغلق صفحة الحجز.",
  moreTitle: "خدمات أخرى لصالونك حسب الطلب",
  moreText: "هذه خدمات منفصلة. أخبرنا بما تحتاج إليه، ونتفق معك على السعر والموعد أولاً.",
  more: [
    { title: "موقع للصالون", body: "خدماتك وصورك وعروضك وموقعك، مناسب للجوال، بالعربية والإنجليزية." },
    { title: "روبوت محادثة للموقع", body: "يجيب عن الأسئلة حول خدماتك من المعلومات التي تقدمها، ويأخذ الاسم ورقم الهاتف لفريقك." },
    { title: "مساعد واتساب", body: "يجيب عن الأسئلة المتكررة ويجمع طلبات المواعيد ليؤكدها فريقك. يحتاج الإعداد إلى موافقة واتساب للأعمال." },
    { title: "وكيل خدمة العملاء", body: "يجيب عن الأسئلة المعتادة، ويحوّل أي أمر غير معتاد إلى موظفيك." },
  ],
  moreButton: "اطلب استشارة مجانية",
  faqTitle: "أسئلة أصحاب الصالونات",
  faq: [
    { q: "هل الطلب حجز مؤكد؟", a: "لا. نوضح للعميل أنه طلب فقط، ويصبح موعداً عندما يؤكده فريقك." },
    { q: "هل ترسل اللوحة رسائل واتساب تلقائياً؟", a: "لا. تكتب اللوحة الرد وتفتح واتساب، ثم يقرأه فريقك ويضغط على زر الإرسال." },
    { q: "هل يحتاج عملائي إلى تطبيق أو حساب؟", a: "لا. يفتحون الرابط من متصفح الهاتف ويكتبون الاسم ورقم الهاتف." },
    { q: "هل يمكن لصالونات أخرى رؤية عملائي؟", a: "لا. لكل صالون سجلاته الخاصة، ولا يفتحها إلا من تدعوه أنت." },
    { q: "هل تمنع الصفحة طلبين في الوقت نفسه؟", a: "لا. يمكن لعميلين طلب الوقت نفسه، فقد يكون لديك أكثر من كرسي. أنت تقرر أي الطلبات تؤكد." },
  ],
  endTitle: "جرّبها مع صالونك",
  endText: "أضف خدماتك وأرسل لنفسك طلباً تجريبياً قبل مشاركة الرابط.",
};

export function getSalonPageCopy(locale: Locale): SalonPageCopy {
  return locale === "ar" ? ar : en;
}
