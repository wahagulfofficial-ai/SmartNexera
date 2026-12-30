/** Strings for the salon front desk and the public booking page. English is the reference. */
import type { Locale } from "@/lib/i18n/config";

const en = {
  product: "Salon dashboard",
  otherLanguage: "العربية",
  nav: { home: "Home", requests: "Requests", enquiries: "Enquiries", followUps: "Follow-ups", customers: "Customers", settings: "Settings", team: "Staff logins", billing: "Billing", account: "Account" },
  readOnly: "Your trial has ended, so you can read everything but not change it.",
  errors: {
    already_answered: "Someone has already answered this request. The page now shows the latest status.",
    time_passed: "That time has already passed. Choose a later time.",
    phone: "Check the phone number. Include the country code if it is not a local number.",
    hours: "Closing time must be after opening time.",
    slug_taken: "Another business already uses this link. Choose a different one.",
    slug: "Use 3 to 50 small English letters, numbers or dashes for the link.",
    service_first: "Add at least one service before you switch on the booking page.",
  } as Record<string, string>,
  home: {
    newRequests: "New requests", unanswered: "Unanswered enquiries", due: "Follow-ups due", today: "Confirmed today",
    todayTitle: "Today's confirmed appointments", none: "No confirmed appointments today.",
    waitingTitle: "Waiting for your answer", noneWaiting: "No requests are waiting.", seeAll: "See all requests",
    setupTitle: "Finish setting up", setupServices: "Add your services", setupHours: "Check your opening hours", setupPage: "Switch on your booking page and share the link",
  },
  requests: {
    title: "Appointment requests", waiting: "Waiting", confirmed: "Confirmed", past: "Past and declined",
    empty: "Nothing here yet.", emptyWaiting: "No requests are waiting. New ones appear here when a customer uses your booking page.",
    asked: "Asked for", suggestedTime: "You suggested", confirm: "Confirm", confirmSuggested: "Customer agreed, confirm", decline: "Decline", cancel: "Cancel appointment", suggest: "Suggest another time", send: "Save suggestion",
    whatsapp: "Send reply on WhatsApp", whatsappAsk: "Message on WhatsApp", tellCustomer: "The customer is not told automatically. Send the reply on WhatsApp.",
    late: "This time has passed", newTime: "New date and time",
    status: { new: "New", suggested: "Time suggested", confirmed: "Confirmed", declined: "Declined" },
  },
  enquiries: {
    title: "Enquiries", add: "Add an enquiry", question: "What did they ask?", channel: "How did they contact you?", open: "Open", closed: "Closed", empty: "No enquiries here.",
    markReplied: "Mark as replied", close: "Close", reopen: "Reopen", save: "Save enquiry",
    status: { new: "New", replied: "Replied", closed: "Closed" },
    channels: { phone: "Phone", whatsapp: "WhatsApp", instagram: "Instagram", walk_in: "Walk-in", other: "Other" },
  },
  followUps: {
    title: "Follow-ups", add: "Add a follow-up", reason: "What to follow up", due: "Date", assignee: "Staff member", anyone: "Anyone", open: "Open", done: "Done", empty: "No follow-ups here.",
    markDone: "Done", reopen: "Reopen", late: "Late", today: "Today", save: "Save follow-up",
  },
  customers: {
    title: "Customers", search: "Search by name or phone", find: "Search", empty: "No customers found.", limited: "Showing the first 50. Search to find someone else.",
    notes: "Notes", saveNotes: "Save", history: "History", noHistory: "Nothing yet.", back: "All customers",
    delete: "Delete customer", deleteSure: "Delete this customer and all their requests, enquiries and follow-ups?", deleteYes: "Yes, delete", keep: "Keep",
    request: "Appointment request", enquiry: "Enquiry", followUp: "Follow-up",
  },
  name: "Name", phone: "Phone",
  settings: {
    title: "Settings", page: "Booking page", pageHint: "Share this link on Instagram, your website or WhatsApp.", open: "Open page", copy: "Copy link", copied: "Copied",
    on: "Booking page is on", link: "Link name", whatsapp: "Salon WhatsApp number", alert: "Email for new request alerts", alertHint: "Leave empty for no emails.",
    introEn: "Welcome text in English", introAr: "Welcome text in Arabic", save: "Save",
    services: "Services", nameEn: "Name in English", nameAr: "Name in Arabic", addService: "Add service", shown: "Shown", remove: "Remove", noServices: "No services yet.",
    hours: "Opening hours", closed: "Closed", from: "Opens", to: "Closes", business: "Business name and details", staff: "Staff logins",
  },
  onboarding: { title: "Set up your salon dashboard", subtitle: "Your 30-day free trial starts now. No payment card required.", salon: "Salon name", create: "Create my dashboard", switchTo: "Do you own a salon? Set up the salon dashboard", switchBack: "Not a salon? Set up the AI assistant instead" },
  book: {
    title: (n: string) => `Request an appointment at ${n}`, intro: "Choose a service and a time. The salon will confirm with you on WhatsApp or by phone.",
    service: "Service", choose: "Choose a service", day: "Day", time: "Time", name: "Your name", phone: "Your phone or WhatsApp number", note: "Anything the salon should know? (optional)",
    send: "Send request", sending: "Sending…", privacy: (n: string) => `Your name, number and message go to ${n} so they can answer you.`,
    doneTitle: "Your request was sent", done: (n: string) => `This is not a confirmed appointment yet. ${n} will contact you to confirm.`, reference: "Your reference", another: "Send another request", whatsapp: "WhatsApp the salon",
    closed: "This booking page is not available right now.", noTimes: "No times are open for booking right now. Please contact the salon.", powered: "Booking page by SmartNexera",
    errors: {
      validation: "Please check your details and try again.", phone: "Please check your phone number. Include the country code if it is not a local number.",
      time_unavailable: "That time is no longer available. Please choose another.", too_many: "Too many requests were sent. Please contact the salon directly.",
      page_closed: "This booking page is not available right now.", error: "Your request was not sent. Please try again.",
    } as Record<string, string>,
  },
};

export type DeskDictionary = typeof en;

const ar: DeskDictionary = {
  product: "لوحة تحكم الصالون",
  otherLanguage: "English",
  nav: { home: "الرئيسية", requests: "الطلبات", enquiries: "الاستفسارات", followUps: "المتابعات", customers: "العملاء", settings: "الإعدادات", team: "حسابات الموظفين", billing: "الفوترة", account: "الحساب" },
  readOnly: "انتهت الفترة التجريبية، لذلك يمكنك قراءة كل شيء دون تعديله.",
  errors: {
    already_answered: "تم الرد على هذا الطلب من قبل. تعرض الصفحة الآن آخر حالة.",
    time_passed: "هذا الوقت مضى. اختر وقتاً لاحقاً.",
    phone: "تحقق من رقم الهاتف. أضف رمز الدولة إذا لم يكن الرقم محلياً.",
    hours: "يجب أن يكون وقت الإغلاق بعد وقت الافتتاح.",
    slug_taken: "هذا الرابط مستخدم لدى نشاط آخر. اختر رابطاً مختلفاً.",
    slug: "استخدم من 3 إلى 50 حرفاً إنجليزياً صغيراً أو رقماً أو شرطة للرابط.",
    service_first: "أضف خدمة واحدة على الأقل قبل تشغيل صفحة الحجز.",
  },
  home: {
    newRequests: "طلبات جديدة", unanswered: "استفسارات بلا رد", due: "متابعات مستحقة", today: "مواعيد اليوم المؤكدة",
    todayTitle: "مواعيد اليوم المؤكدة", none: "لا توجد مواعيد مؤكدة اليوم.",
    waitingTitle: "بانتظار ردك", noneWaiting: "لا توجد طلبات بانتظار الرد.", seeAll: "عرض كل الطلبات",
    setupTitle: "أكمل الإعداد", setupServices: "أضف خدماتك", setupHours: "راجع ساعات العمل", setupPage: "شغّل صفحة الحجز وشارك الرابط",
  },
  requests: {
    title: "طلبات المواعيد", waiting: "بانتظار الرد", confirmed: "مؤكدة", past: "السابقة والمرفوضة",
    empty: "لا يوجد شيء هنا بعد.", emptyWaiting: "لا توجد طلبات بانتظار الرد. تظهر الطلبات الجديدة هنا عندما يستخدم العميل صفحة الحجز.",
    asked: "الوقت المطلوب", suggestedTime: "الوقت المقترح", confirm: "تأكيد", confirmSuggested: "وافق العميل، تأكيد", decline: "رفض", cancel: "إلغاء الموعد", suggest: "اقتراح وقت آخر", send: "حفظ الاقتراح",
    whatsapp: "إرسال الرد عبر واتساب", whatsappAsk: "مراسلة عبر واتساب", tellCustomer: "لا يتم إبلاغ العميل تلقائياً. أرسل الرد عبر واتساب.",
    late: "مضى هذا الوقت", newTime: "التاريخ والوقت الجديد",
    status: { new: "جديد", suggested: "تم اقتراح وقت", confirmed: "مؤكد", declined: "مرفوض" },
  },
  enquiries: {
    title: "الاستفسارات", add: "إضافة استفسار", question: "ما السؤال؟", channel: "كيف تواصل معكم؟", open: "مفتوحة", closed: "مغلقة", empty: "لا توجد استفسارات هنا.",
    markReplied: "تم الرد", close: "إغلاق", reopen: "إعادة فتح", save: "حفظ الاستفسار",
    status: { new: "جديد", replied: "تم الرد", closed: "مغلق" },
    channels: { phone: "هاتف", whatsapp: "واتساب", instagram: "إنستغرام", walk_in: "زيارة", other: "أخرى" },
  },
  followUps: {
    title: "المتابعات", add: "إضافة متابعة", reason: "ما المطلوب متابعته", due: "التاريخ", assignee: "الموظف", anyone: "أي موظف", open: "مفتوحة", done: "منجزة", empty: "لا توجد متابعات هنا.",
    markDone: "تم", reopen: "إعادة فتح", late: "متأخرة", today: "اليوم", save: "حفظ المتابعة",
  },
  customers: {
    title: "العملاء", search: "ابحث بالاسم أو الهاتف", find: "بحث", empty: "لم يتم العثور على عملاء.", limited: "يتم عرض أول 50. استخدم البحث للعثور على غيرهم.",
    notes: "ملاحظات", saveNotes: "حفظ", history: "السجل", noHistory: "لا يوجد شيء بعد.", back: "كل العملاء",
    delete: "حذف العميل", deleteSure: "هل تريد حذف هذا العميل وكل طلباته واستفساراته ومتابعاته؟", deleteYes: "نعم، احذف", keep: "إبقاء",
    request: "طلب موعد", enquiry: "استفسار", followUp: "متابعة",
  },
  name: "الاسم", phone: "الهاتف",
  settings: {
    title: "الإعدادات", page: "صفحة الحجز", pageHint: "شارك هذا الرابط على إنستغرام أو موقعك أو واتساب.", open: "فتح الصفحة", copy: "نسخ الرابط", copied: "تم النسخ",
    on: "صفحة الحجز تعمل", link: "اسم الرابط", whatsapp: "رقم واتساب الصالون", alert: "البريد الإلكتروني لتنبيهات الطلبات", alertHint: "اتركه فارغاً إذا كنت لا تريد رسائل.",
    introEn: "نص الترحيب بالإنجليزية", introAr: "نص الترحيب بالعربية", save: "حفظ",
    services: "الخدمات", nameEn: "الاسم بالإنجليزية", nameAr: "الاسم بالعربية", addService: "إضافة خدمة", shown: "ظاهرة", remove: "حذف", noServices: "لا توجد خدمات بعد.",
    hours: "ساعات العمل", closed: "مغلق", from: "يفتح", to: "يغلق", business: "اسم النشاط وبياناته", staff: "حسابات الموظفين",
  },
  onboarding: { title: "إعداد لوحة تحكم صالونك", subtitle: "تبدأ تجربتك المجانية لمدة 30 يوماً الآن. لا حاجة إلى بطاقة دفع.", salon: "اسم الصالون", create: "إنشاء لوحة التحكم", switchTo: "هل تملك صالوناً؟ أنشئ لوحة تحكم الصالون", switchBack: "ليس صالوناً؟ أنشئ مساعد الذكاء الاصطناعي بدلاً من ذلك" },
  book: {
    title: (n) => `طلب موعد في ${n}`, intro: "اختر الخدمة والوقت، وسيؤكد الصالون الموعد معك عبر واتساب أو الهاتف.",
    service: "الخدمة", choose: "اختر الخدمة", day: "اليوم", time: "الوقت", name: "اسمك", phone: "رقم هاتفك أو واتساب", note: "هل هناك ما يجب أن يعرفه الصالون؟ (اختياري)",
    send: "إرسال الطلب", sending: "جارٍ الإرسال…", privacy: (n) => `يصل اسمك ورقمك ورسالتك إلى ${n} للرد عليك.`,
    doneTitle: "تم إرسال طلبك", done: (n) => `هذا ليس موعداً مؤكداً بعد. سيتواصل معك ${n} للتأكيد.`, reference: "رقم الطلب", another: "إرسال طلب آخر", whatsapp: "مراسلة الصالون عبر واتساب",
    closed: "صفحة الحجز غير متاحة حالياً.", noTimes: "لا توجد أوقات متاحة للحجز حالياً. يرجى التواصل مع الصالون.", powered: "صفحة الحجز من SmartNexera",
    errors: {
      validation: "يرجى التحقق من بياناتك والمحاولة مرة أخرى.", phone: "يرجى التحقق من رقم هاتفك. أضف رمز الدولة إذا لم يكن الرقم محلياً.",
      time_unavailable: "لم يعد هذا الوقت متاحاً. يرجى اختيار وقت آخر.", too_many: "تم إرسال طلبات كثيرة. يرجى التواصل مع الصالون مباشرة.",
      page_closed: "صفحة الحجز غير متاحة حالياً.", error: "لم يتم إرسال طلبك. يرجى المحاولة مرة أخرى.",
    },
  },
};

export const getDeskDictionary = (locale: Locale): DeskDictionary => (locale === "ar" ? ar : en);
