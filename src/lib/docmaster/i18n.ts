/** Strings for the DocMaster screens (EN and AR). */
import type { Locale } from "@/lib/i18n/config";

const en = {
  nav: "DocMaster",
  title: "DocMaster AI",
  subtitle: "Create, edit, convert and check business documents by saying what you need.",
  tabs: { home: "Overview", all: "My documents", templates: "Create new", compare: "Compare", brand: "Company details", plan: "Plan" },
  actions: {
    create: "Create new document", upload: "Upload document", edit: "Edit existing file", invoice: "Create invoice", quotation: "Create quotation", catalogue: "Create product catalogue",
    convert: "Convert document", extract: "Extract data", compare: "Compare documents", translate: "Translate document",
  },
  asks: {
    convert: "Convert this document to Word",
    extract: "Copy all tables from this document into an Excel file",
    translate: "Translate this document to Arabic and keep the layout",
  } as Record<string, string>,
  stats: { total: "Documents", created: "Created this month", edited: "Edits this month", storage: "Storage", ai: "AI use this month", jobs: "Documents processed this month", of: (a: string, b: string) => `${a} of ${b}`, unlimited: "no limit", nearLimit: "Almost used up" },
  home: {
    ask: "What do you need?", askPlaceholder: "For example: write a maintenance contract for a cooling system, or a leave policy for 20 staff", start: "Start",
    recent: "Recent documents", activity: "Recent activity", downloads: "Recent downloads", favourites: "Favourites", saved: "Saved templates", running: "In progress", none: "Nothing here yet.",
    empty: "Upload a file or start a new document. Your files stay private to you until you share them.", viewAll: "See all",
  },
  upload: {
    title: "Upload documents", drop: "Drop files here or choose them", choose: "Choose files", limit: (mb: number) => `Up to ${mb} MB each. Word, Excel, PowerPoint, PDF, OpenDocument, text, CSV, pictures and ZIP.`,
    uploading: "Uploading", reading: "Reading the document", unsupported: "This type of file is not supported.", scan: "Files are checked for macros, scripts and unsafe archives. This is not a full virus scan.",
  },
  list: { search: "Search by name", all: "All", mine: "Mine", team: "Shared with the team", favourites: "Favourites", trash: "Bin", draft: "Not finished", open: "Open", restore: "Put back", destroy: "Delete forever", destroyAsk: "Delete this document and all its versions forever? This can't be undone.", trashNote: "Documents in the bin still use storage. Only their owner sees them.", shared: "Team", previous: "Previous", next: "Next" },
  doc: {
    files: "Details", document: "Document", chat: "Assistant", versions: "Versions", sections: "Sections", check: "Quality check", back: "My documents",
    version: (n: number) => `Version ${n}`, original: "Original", current: "In use", viewing: (n: number) => `You are looking at version ${n}. New requests start from this version.`, use: "Use this version", latest: "Go to the version in use",
    undo: "Undo", redo: "Redo", download: "Download", as: (x: string) => `Download as ${x.toUpperCase()}`, preparing: "Preparing", page: "Page", pageOf: (n: number) => `of ${n}`, zoomIn: "Zoom in", zoomOut: "Zoom out", fit: "Fit width",
    noPreview: "There is no page view for this file.", previewFailed: "The page view could not be loaded.", blank: "Tell the assistant what this document should be. It shows you a plan first.",
    more: "More", rename: "Rename", share: "Share with the team", unshare: "Make private", copy: "Make a copy", saveTemplate: "Save as template", templateName: "Template name", trash: "Move to bin", trashAsk: "Move this document to the bin?", favourite: "Favourite", unfavourite: "Remove from favourites", saved: "Saved.",
    compareWith: "Compare with the version before", type: "Kind", language: "Language", words: "Words", pages: "Pages", archive: "Files in this archive", warnings: "Please note", retry: "Upload it again",
    failedTitle: "This file could not be opened",
  },
  chat: {
    placeholder: "Say what you want to change…", send: "Send", empty: "Ask a question about the document or say what to change. You see a plan before anything happens.",
    planTitle: "Plan", approve: "Do it", reject: "Don't do this", running: "Working on it", done: "Done", failed: "Not done", rejected: "Not used", replaced: "Not used", again: "Try again", details: "Details",
    figures: "These figures are not in your documents or messages:", confirm: "I checked these figures and they are right.", thinking: "Reading your request", analyze: "Reading the document", execute: "Making the changes",
    with: "Use other documents too", withNone: "You have no other documents.", suggestions: "Suggestions",
    legal: "AI text is not legal advice. Have contracts checked by a professional.",
  },
  suggest: {
    fix: "Correct the spelling and grammar", pro: "Make the wording more professional", ar: "Translate this document to Arabic", en: "Translate this document to English", pdf: "Convert it to PDF", word: "Convert it to Word", logo: "Add our logo and page numbers",
    sums: "Check all amounts and totals", dupes: "Remove duplicate rows", chart: "Add a chart of the totals", summary: "Summarise this document in five points", tables: "Copy the tables into Excel", invoice: "Write a quotation for a customer", report: "Write a monthly maintenance report", contract: "Write a service agreement",
  },
  quality: { good: "All checks passed", check: "Please look at these points", changes: "What changed", figuresChanged: "Figures changed", none: "The text is the same.", before: "Before", after: "After", added: "Added", removed: "Removed", changed: "Changed", calculation: "How it was worked out", more: "Only the first changes are shown.", ocr: (n: number) => `Read from a scan with ${n}% confidence. Check these words:` },
  calc: { subtotal: "Subtotal", discount: "Discount", vat: "VAT", vat_rate: "VAT %", total: "Total", taxable: "Amount before VAT", lines: "Line amounts" } as Record<string, string>,
  templates: { title: "Create a new document", subtitle: "Choose a template, or describe what you need.", blank: "Describe it to the assistant", mine: "Saved from your documents", mineEmpty: "Open a document and choose “Save as template” to use it again here.", language: "Document language", english: "English", arabic: "Arabic", make: "Make the document", addRow: "Add a row", removeRow: "Remove row", required: "Please fill in the marked fields.", legal: "This is a starting point and not legal advice. Have it checked before you sign.", use: "Use", remove: "Remove", removeAsk: "Remove this template? Documents made from it stay.", translateNote: "The document is in English. You can ask the assistant to translate it afterwards.", brandNote: "Your company details and logo are added.", brandMissing: "Add your company details first, so they appear in the document.", total: "The amounts are worked out when the document is made." },
  compare: { title: "Compare two documents", subtitle: "See every line that is different. Changed figures are marked.", first: "First document", second: "Second document", go: "Compare", choose: "Choose…", same: "The text of both documents is the same." },
  brand: { title: "Company details", subtitle: "Used in every new document of your workspace.", admin: "Only the workspace owner or an admin can change these.", company_name: "Company name", address: "Address", phone: "Phone", email: "Email", website: "Website", tax_number: "Tax number", currency: "Currency (for example QAR)", vat_rate: "Usual VAT %", vatHint: "Leave empty when you don't charge VAT.", color: "Main colour", font: "Font", fontDefault: "Standard", logo: "Logo", logoHint: "PNG or JPG, up to 2 MB.", removeLogo: "Remove the logo", save: "Save", logoBad: "Please use a PNG or JPG picture up to 2 MB." },
  plan: { title: "Your plan", current: "Your plan", perMonth: "per month", contact: "Contact us for the price", free: "Free", any: { jobs: "No limit on documents", ai: "No limit on AI use", storage: "No limit on storage" }, change: "To change your plan, contact us.", jobs: (n: string) => `${n} documents processed a month`, ai: (n: string) => `${n} AI tokens a month`, storage: (n: string) => `${n} storage`, file: (n: number) => `Files up to ${n} MB`, ocr: "Reads scans and pictures", team: "Sharing with the team" },
  activity: { upload: "uploaded", create: "created", edit: "changed", approve: "approved changes to", download: "downloaded", rename: "renamed", share: "shared", unshare: "made private", trash: "moved to the bin", untrash: "put back", destroy: "deleted", restore: "changed the version of", compare: "compared", save_template: "saved a template", someone: "Someone", you: "You" } as Record<string, string>,
  types: { invoice: "Invoice", quotation: "Quotation", purchase_order: "Purchase order", delivery_note: "Delivery note", receipt: "Receipt", boq: "Bill of quantities", contract: "Contract", payslip: "Salary document", minutes: "Minutes", method_statement: "Method statement", price_list: "Price list", resume: "CV", report: "Report", letter: "Letter", document: "Document", archive: "Archive" } as Record<string, string>,
  languages: { en: "English", ar: "Arabic", ur: "Urdu", hi: "Hindi" } as Record<string, string>,
  readOnly: "Your trial or subscription has ended. You can still open and download your documents.",
  notConnected: "The document engine is not connected yet, so documents can't be opened or changed.",
  errors: {
    error: "Something went wrong. Please try again.", unauthorized: "Please sign in again.", forbidden: "You do not have permission for that.", rate_limited: "Too many requests. Please wait a few minutes.", validation: "Please check the fields and try again.",
    read_only: "Your trial or subscription has ended, so this is paused.", document_busy: "This document is still being worked on. Please wait a moment.", too_many_running: "Several documents are being worked on. Please wait until one is done.",
    limit_jobs: "Your plan's documents for this month are used up.", limit_ai: "Your plan's AI use for this month is used up.", limit_storage: "Your storage is full. Delete documents from the bin or change your plan.", limit_file_size: "This file is too large for your plan.", limit_team: "Sharing with the team is not part of your plan.",
    not_found: "This was not found.", not_configured: "The document engine is not connected yet.", engine_down: "The document engine did not answer. Nothing was changed. Please try again.", timeout: "This took too long and was stopped. Nothing was changed.",
    no_ai: "The AI is not set up yet. An administrator needs to add the AI key.", ai_credit: "The AI account has run out of credit. An administrator needs to top it up.", ai_key: "The AI key was not accepted. An administrator needs to check it.", confirm_figures: "Please confirm the new figures first.",
  } as Record<string, string>,
};

export type DmDictionary = typeof en;

const ar: DmDictionary = {
  nav: "DocMaster",
  title: "DocMaster AI",
  subtitle: "أنشئ مستندات أعمالك وعدّلها وحوّلها ودققها بمجرد أن تصف ما تحتاجه.",
  tabs: { home: "نظرة عامة", all: "مستنداتي", templates: "إنشاء جديد", compare: "مقارنة", brand: "بيانات الشركة", plan: "الباقة" },
  actions: {
    create: "إنشاء مستند جديد", upload: "رفع مستند", edit: "تعديل ملف موجود", invoice: "إنشاء فاتورة", quotation: "إنشاء عرض سعر", catalogue: "إنشاء كتالوج منتجات",
    convert: "تحويل مستند", extract: "استخراج البيانات", compare: "مقارنة المستندات", translate: "ترجمة مستند",
  },
  asks: { convert: "حوّل هذا المستند إلى Word", extract: "انسخ كل الجداول من هذا المستند إلى ملف Excel", translate: "ترجم هذا المستند إلى الإنجليزية مع الحفاظ على التنسيق" },
  stats: { total: "المستندات", created: "أُنشئت هذا الشهر", edited: "تعديلات هذا الشهر", storage: "التخزين", ai: "استخدام الذكاء الاصطناعي هذا الشهر", jobs: "المستندات المعالجة هذا الشهر", of: (a, b) => `${a} من ${b}`, unlimited: "بلا حد", nearLimit: "أوشك على النفاد" },
  home: {
    ask: "ماذا تحتاج؟", askPlaceholder: "مثال: اكتب عقد صيانة لنظام تبريد، أو سياسة إجازات لعشرين موظفاً", start: "ابدأ",
    recent: "أحدث المستندات", activity: "آخر النشاطات", downloads: "آخر التنزيلات", favourites: "المفضلة", saved: "القوالب المحفوظة", running: "قيد التنفيذ", none: "لا يوجد شيء بعد.",
    empty: "ارفع ملفاً أو ابدأ مستنداً جديداً. تبقى ملفاتك خاصة بك حتى تشاركها.", viewAll: "عرض الكل",
  },
  upload: {
    title: "رفع المستندات", drop: "أفلت الملفات هنا أو اخترها", choose: "اختيار الملفات", limit: (mb) => `حتى ${mb} ميغابايت لكل ملف. Word وExcel وPowerPoint وPDF وOpenDocument والنصوص وCSV والصور وZIP.`,
    uploading: "جارٍ الرفع", reading: "جارٍ قراءة المستند", unsupported: "هذا النوع من الملفات غير مدعوم.", scan: "تُفحص الملفات بحثاً عن وحدات الماكرو والبرامج النصية والأرشيفات غير الآمنة. هذا ليس فحصاً كاملاً للفيروسات.",
  },
  list: { search: "البحث بالاسم", all: "الكل", mine: "الخاصة بي", team: "المشتركة مع الفريق", favourites: "المفضلة", trash: "المحذوفات", draft: "غير مكتمل", open: "فتح", restore: "استعادة", destroy: "حذف نهائي", destroyAsk: "حذف هذا المستند وكل نسخه نهائياً؟ لا يمكن التراجع.", trashNote: "المستندات في المحذوفات ما زالت تستخدم مساحة التخزين، ولا يراها إلا مالكها.", shared: "الفريق", previous: "السابق", next: "التالي" },
  doc: {
    files: "التفاصيل", document: "المستند", chat: "المساعد", versions: "النسخ", sections: "الأقسام", check: "فحص الجودة", back: "مستنداتي",
    version: (n) => `النسخة ${n}`, original: "الأصل", current: "المستخدمة", viewing: (n) => `أنت تعرض النسخة ${n}. تبدأ الطلبات الجديدة من هذه النسخة.`, use: "استخدام هذه النسخة", latest: "الانتقال إلى النسخة المستخدمة",
    undo: "تراجع", redo: "إعادة", download: "تنزيل", as: (x) => `تنزيل بصيغة ${x.toUpperCase()}`, preparing: "جارٍ التحضير", page: "صفحة", pageOf: (n) => `من ${n}`, zoomIn: "تكبير", zoomOut: "تصغير", fit: "ملاءمة العرض",
    noPreview: "لا يوجد عرض صفحات لهذا الملف.", previewFailed: "تعذر تحميل عرض الصفحات.", blank: "أخبر المساعد كيف يجب أن يكون هذا المستند. سيعرض عليك خطة أولاً.",
    more: "المزيد", rename: "إعادة التسمية", share: "مشاركة مع الفريق", unshare: "جعله خاصاً", copy: "إنشاء نسخة", saveTemplate: "حفظ كقالب", templateName: "اسم القالب", trash: "نقل إلى المحذوفات", trashAsk: "نقل هذا المستند إلى المحذوفات؟", favourite: "إضافة إلى المفضلة", unfavourite: "إزالة من المفضلة", saved: "تم الحفظ.",
    compareWith: "مقارنة بالنسخة السابقة", type: "النوع", language: "اللغة", words: "الكلمات", pages: "الصفحات", archive: "الملفات في هذا الأرشيف", warnings: "يرجى الانتباه", retry: "ارفعه مرة أخرى",
    failedTitle: "تعذر فتح هذا الملف",
  },
  chat: {
    placeholder: "اكتب ما تريد تغييره…", send: "إرسال", empty: "اسأل عن المستند أو اكتب ما تريد تغييره. ترى الخطة قبل تنفيذ أي شيء.",
    planTitle: "الخطة", approve: "نفّذ", reject: "لا تنفّذ", running: "جارٍ التنفيذ", done: "تم", failed: "لم يُنفّذ", rejected: "لم تُستخدم", replaced: "لم تُستخدم", again: "حاول مرة أخرى", details: "التفاصيل",
    figures: "هذه الأرقام غير موجودة في مستنداتك أو رسائلك:", confirm: "راجعت هذه الأرقام وهي صحيحة.", thinking: "جارٍ قراءة طلبك", analyze: "جارٍ قراءة المستند", execute: "جارٍ تنفيذ التغييرات",
    with: "استخدام مستندات أخرى أيضاً", withNone: "ليس لديك مستندات أخرى.", suggestions: "اقتراحات",
    legal: "نص الذكاء الاصطناعي ليس استشارة قانونية. اعرض العقود على مختص.",
  },
  suggest: {
    fix: "صحّح الإملاء والقواعد", pro: "اجعل الصياغة أكثر احترافية", ar: "ترجم هذا المستند إلى العربية", en: "ترجم هذا المستند إلى الإنجليزية", pdf: "حوّله إلى PDF", word: "حوّله إلى Word", logo: "أضف شعارنا وأرقام الصفحات",
    sums: "تحقق من كل المبالغ والمجاميع", dupes: "احذف الصفوف المكررة", chart: "أضف رسماً بيانياً للمجاميع", summary: "لخّص هذا المستند في خمس نقاط", tables: "انسخ الجداول إلى Excel", invoice: "اكتب عرض سعر لعميل", report: "اكتب تقرير صيانة شهرياً", contract: "اكتب اتفاقية خدمات",
  },
  quality: { good: "اجتاز كل الفحوصات", check: "يرجى مراجعة هذه النقاط", changes: "ما الذي تغيّر", figuresChanged: "تغيّرت أرقام", none: "النص لم يتغير.", before: "قبل", after: "بعد", added: "أُضيف", removed: "حُذف", changed: "تغيّر", calculation: "طريقة الحساب", more: "تظهر التغييرات الأولى فقط.", ocr: (n) => `قُرئ من صورة بدقة ${n}%. تحقق من هذه الكلمات:` },
  calc: { subtotal: "المجموع الفرعي", discount: "الخصم", vat: "الضريبة", vat_rate: "نسبة الضريبة %", total: "الإجمالي", taxable: "المبلغ قبل الضريبة", lines: "مبالغ البنود" },
  templates: { title: "إنشاء مستند جديد", subtitle: "اختر قالباً أو صف ما تحتاجه.", blank: "صفه للمساعد", mine: "محفوظة من مستنداتك", mineEmpty: "افتح مستنداً واختر «حفظ كقالب» لاستخدامه هنا مرة أخرى.", language: "لغة المستند", english: "الإنجليزية", arabic: "العربية", make: "إنشاء المستند", addRow: "إضافة صف", removeRow: "حذف الصف", required: "يرجى تعبئة الحقول المحددة.", legal: "هذه نقطة بداية وليست استشارة قانونية. راجعها قبل التوقيع.", use: "استخدام", remove: "إزالة", removeAsk: "إزالة هذا القالب؟ تبقى المستندات التي أُنشئت منه.", translateNote: "المستند بالإنجليزية. يمكنك أن تطلب من المساعد ترجمته بعد ذلك.", brandNote: "تُضاف بيانات شركتك وشعارها.", brandMissing: "أضف بيانات شركتك أولاً لتظهر في المستند.", total: "تُحسب المبالغ عند إنشاء المستند." },
  compare: { title: "مقارنة مستندين", subtitle: "شاهد كل سطر مختلف. الأرقام المتغيرة مميزة.", first: "المستند الأول", second: "المستند الثاني", go: "قارن", choose: "اختر…", same: "نص المستندين متطابق." },
  brand: { title: "بيانات الشركة", subtitle: "تُستخدم في كل مستند جديد في مساحة العمل.", admin: "يمكن للمالك أو المسؤول فقط تغييرها.", company_name: "اسم الشركة", address: "العنوان", phone: "الهاتف", email: "البريد الإلكتروني", website: "الموقع الإلكتروني", tax_number: "الرقم الضريبي", currency: "العملة (مثل QAR)", vat_rate: "نسبة الضريبة المعتادة %", vatHint: "اتركه فارغاً إذا لا تفرض ضريبة.", color: "اللون الرئيسي", font: "الخط", fontDefault: "قياسي", logo: "الشعار", logoHint: "PNG أو JPG حتى 2 ميغابايت.", removeLogo: "إزالة الشعار", save: "حفظ", logoBad: "يرجى استخدام صورة PNG أو JPG حتى 2 ميغابايت." },
  plan: { title: "باقتك", current: "باقتك", perMonth: "شهرياً", contact: "تواصل معنا لمعرفة السعر", free: "مجاناً", any: { jobs: "بلا حد لعدد المستندات", ai: "بلا حد لاستخدام الذكاء الاصطناعي", storage: "بلا حد للتخزين" }, change: "لتغيير الباقة، تواصل معنا.", jobs: (n) => `معالجة ${n} مستند شهرياً`, ai: (n) => `${n} رمز ذكاء اصطناعي شهرياً`, storage: (n) => `تخزين ${n}`, file: (n) => `ملفات حتى ${n} ميغابايت`, ocr: "قراءة المستندات الممسوحة والصور", team: "المشاركة مع الفريق" },
  activity: { upload: "رفع", create: "أنشأ", edit: "عدّل", approve: "وافق على تغييرات في", download: "نزّل", rename: "أعاد تسمية", share: "شارك", unshare: "جعل خاصاً", trash: "نقل إلى المحذوفات", untrash: "استعاد", destroy: "حذف", restore: "غيّر نسخة", compare: "قارن", save_template: "حفظ قالباً", someone: "شخص", you: "أنت" },
  types: { invoice: "فاتورة", quotation: "عرض سعر", purchase_order: "أمر شراء", delivery_note: "إشعار تسليم", receipt: "سند قبض", boq: "جدول كميات", contract: "عقد", payslip: "مستند راتب", minutes: "محضر", method_statement: "بيان طريقة عمل", price_list: "قائمة أسعار", resume: "سيرة ذاتية", report: "تقرير", letter: "خطاب", document: "مستند", archive: "أرشيف" },
  languages: { en: "الإنجليزية", ar: "العربية", ur: "الأردية", hi: "الهندية" },
  readOnly: "انتهت الفترة التجريبية أو الاشتراك. ما زال بإمكانك فتح مستنداتك وتنزيلها.",
  notConnected: "محرك المستندات غير متصل بعد، لذلك لا يمكن فتح المستندات أو تغييرها.",
  errors: {
    error: "حدث خطأ. يرجى المحاولة مرة أخرى.", unauthorized: "يرجى تسجيل الدخول مرة أخرى.", forbidden: "ليست لديك صلاحية لذلك.", rate_limited: "طلبات كثيرة. يرجى الانتظار بضع دقائق.", validation: "يرجى التحقق من الحقول والمحاولة مرة أخرى.",
    read_only: "انتهت الفترة التجريبية أو الاشتراك، لذلك هذا متوقف.", document_busy: "ما زال العمل جارياً على هذا المستند. يرجى الانتظار قليلاً.", too_many_running: "يجري العمل على عدة مستندات. يرجى الانتظار حتى ينتهي أحدها.",
    limit_jobs: "استُنفدت مستندات باقتك لهذا الشهر.", limit_ai: "استُنفد استخدام الذكاء الاصطناعي في باقتك لهذا الشهر.", limit_storage: "امتلأت مساحة التخزين. احذف مستندات من المحذوفات أو غيّر باقتك.", limit_file_size: "هذا الملف أكبر مما تسمح به باقتك.", limit_team: "المشاركة مع الفريق ليست ضمن باقتك.",
    not_found: "لم يتم العثور عليه.", not_configured: "محرك المستندات غير متصل بعد.", engine_down: "لم يستجب محرك المستندات. لم يتغير شيء. يرجى المحاولة مرة أخرى.", timeout: "استغرق هذا وقتاً طويلاً وتم إيقافه. لم يتغير شيء.",
    no_ai: "لم يتم إعداد الذكاء الاصطناعي بعد. يجب على المسؤول إضافة المفتاح.", ai_credit: "نفد رصيد حساب الذكاء الاصطناعي. يجب على المسؤول شحنه.", ai_key: "لم يُقبل مفتاح الذكاء الاصطناعي. يجب على المسؤول التحقق منه.", confirm_figures: "يرجى تأكيد الأرقام الجديدة أولاً.",
    unsupported: "هذا النوع من الملفات غير مدعوم.", corrupt: "هذا الملف تالف ولا يمكن فتحه.", password: "هذا الملف محمي بكلمة مرور. أزلها ثم ارفعه مرة أخرى.", zip_bomb: "يفك هذا الملف إلى حجم غير آمن، لذلك لم يُفتح.", empty: "هذا الملف فارغ.", ai_busy: "الذكاء الاصطناعي مشغول الآن. يرجى المحاولة بعد دقيقة.",
  },
};

const dictionaries: Record<"en" | "ar", DmDictionary> = { en, ar };
export const getDmDictionary = (locale: Locale | string): DmDictionary => (locale === "ar" ? dictionaries.ar : dictionaries.en);

/** The text for an error the server sent back. The engine's own sentence is used where there is no translation. */
export const errorText = (t: DmDictionary, e: { error?: string; message?: string }) => t.errors[e.error ?? ""] ?? (e.message && e.message !== e.error ? e.message : t.errors.error);
