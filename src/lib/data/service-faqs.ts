import type { Localized } from "../i18n/config";

export type FaqItem = { q: string; a: string };

/**
 * Questions people search for about each service, shown on the service page
 * with FAQPage structured data. Keyed by service slug; a service without an
 * entry simply shows no FAQ section. Keep answers factual: no prices or
 * delivery times that are not confirmed in a written quotation.
 */
export const serviceFaqs: Record<string, Localized<FaqItem[]>> = {
  "website-development": {
    en: [
      { q: "Do you build websites in English and Arabic?", a: "Yes. Every website we build can work in English and Arabic, with a proper right-to-left layout for Arabic and separate pages for each language so both can rank on Google." },
      { q: "Will my website be optimised for Google?", a: "Yes. We set up page titles, descriptions, a sitemap, structured data and fast mobile pages from the start, so search engines can find and understand your business in Qatar and the GCC." },
      { q: "How much does a website cost in Qatar?", a: "It depends on the number of pages, languages and features such as online ordering or booking. Tell us what you need and we will send a clear written quotation." },
      { q: "Can you add a WhatsApp button and an AI chatbot to my website?", a: "Yes. We can connect WhatsApp and add an AI chatbot trained on your business, so visitors get answers and can contact your team in one tap." },
    ],
    ar: [
      { q: "هل تصممون مواقع بالعربية والإنجليزية؟", a: "نعم. كل موقع نبنيه يمكن أن يعمل بالعربية والإنجليزية، مع تخطيط صحيح من اليمين إلى اليسار للعربية وصفحات منفصلة لكل لغة حتى تظهر اللغتان في نتائج Google." },
      { q: "هل سيكون موقعي مهيأً لمحركات البحث؟", a: "نعم. نضبط عناوين الصفحات والأوصاف وخريطة الموقع والبيانات المنظمة وسرعة الصفحات على الجوال من البداية، ليجد Google عملك في قطر ودول الخليج ويفهمه." },
      { q: "كم تكلفة تصميم موقع في قطر؟", a: "تعتمد التكلفة على عدد الصفحات واللغات والمزايا مثل الطلب أو الحجز عبر الإنترنت. أخبرنا بما تحتاجه وسنرسل لك عرض سعر مكتوباً وواضحاً." },
      { q: "هل يمكن إضافة زر واتساب وروبوت محادثة ذكي إلى موقعي؟", a: "نعم. نربط واتساب ونضيف روبوت محادثة مدرّباً على معلومات عملك، ليحصل الزوار على إجابات ويتواصلوا مع فريقك بلمسة واحدة." },
    ],
  },
  "ai-chatbots": {
    en: [
      { q: "What is an AI chatbot for business?", a: "It is an assistant on your website or WhatsApp that answers customer questions using your own business information, collects contact details from interested customers and passes conversations to your team when needed." },
      { q: "Can the chatbot reply in Arabic?", a: "Yes. Our chatbots understand and reply in English and Arabic, so customers across Qatar and the GCC can write in the language they prefer." },
      { q: "Can the chatbot work on WhatsApp?", a: "Yes. The chatbot can work on your website and can be connected to WhatsApp, where many customers in the Gulf prefer to message businesses." },
      { q: "What happens when the chatbot cannot answer?", a: "It hands the conversation to your team, for example by sending the customer to WhatsApp or collecting their details so a person can follow up." },
    ],
    ar: [
      { q: "ما هو روبوت المحادثة الذكي للشركات؟", a: "هو مساعد على موقعك أو واتساب يجيب على أسئلة العملاء من معلومات عملك، ويجمع بيانات العملاء المهتمين، ويحوّل المحادثة إلى فريقك عند الحاجة." },
      { q: "هل يرد روبوت المحادثة بالعربية؟", a: "نعم. روبوتات المحادثة لدينا تفهم وترد بالعربية والإنجليزية، ليكتب العملاء في قطر ودول الخليج باللغة التي يفضلونها." },
      { q: "هل يعمل روبوت المحادثة على واتساب؟", a: "نعم. يعمل الروبوت على موقعك ويمكن ربطه بواتساب، حيث يفضل كثير من العملاء في الخليج مراسلة الشركات." },
      { q: "ماذا يحدث عندما لا يعرف الروبوت الإجابة؟", a: "يحوّل المحادثة إلى فريقك، مثلاً بتوجيه العميل إلى واتساب أو بجمع بياناته ليتابع معه أحد الموظفين." },
    ],
  },
  "ai-digital-employees": {
    en: [
      { q: "What is an AI digital employee?", a: "It is an AI assistant set up for a specific job, such as answering inquiries, qualifying leads or handling routine requests, so your team can focus on work that needs a person." },
      { q: "Will an AI digital employee replace my staff?", a: "No. It handles repetitive questions and tasks around the clock and passes anything complex to your team, so your staff spend their time where they add the most value." },
      { q: "Which tasks can an AI digital employee handle?", a: "Common tasks include answering customer questions, taking appointment or order requests, following up with leads and collecting information. We agree the exact tasks with you before we build." },
      { q: "Does it work in Arabic and English?", a: "Yes. AI digital employees can work in English and Arabic for businesses in Qatar and across the GCC." },
    ],
    ar: [
      { q: "ما هو الموظف الرقمي بالذكاء الاصطناعي؟", a: "هو مساعد ذكي مُعد لمهمة محددة مثل الرد على الاستفسارات أو تأهيل العملاء المحتملين أو معالجة الطلبات المتكررة، ليتفرغ فريقك للأعمال التي تحتاج إلى شخص." },
      { q: "هل سيحل الموظف الرقمي محل موظفيّ؟", a: "لا. يتولى الأسئلة والمهام المتكررة على مدار الساعة ويحوّل الحالات المعقدة إلى فريقك، ليقضي موظفوك وقتهم فيما يضيف أكبر قيمة." },
      { q: "ما المهام التي يمكن للموظف الرقمي القيام بها؟", a: "من المهام الشائعة: الرد على أسئلة العملاء، واستلام طلبات المواعيد أو الطلبات، ومتابعة العملاء المحتملين، وجمع المعلومات. نتفق معك على المهام بدقة قبل البناء." },
      { q: "هل يعمل بالعربية والإنجليزية؟", a: "نعم. يعمل الموظفون الرقميون بالعربية والإنجليزية للشركات في قطر وجميع دول الخليج." },
    ],
  },
  "restaurant-ai-agent": {
    en: [
      { q: "Can an AI agent take restaurant orders on WhatsApp?", a: "Yes. Guests can ask for the menu, build an order, see the total from your prices and choose pickup or delivery. Your team receives the full order to confirm." },
      { q: "Does the restaurant AI agent speak Arabic?", a: "Yes. It understands and replies in Arabic and English, which suits restaurants and cafes in Qatar and the GCC." },
      { q: "Can it handle table reservation requests?", a: "Yes. It can collect reservation details such as date, time and number of guests and send the request to your team." },
      { q: "How does the agent know my menu and prices?", a: "We set it up with your menu, prices and opening hours, and update them when your menu changes." },
    ],
    ar: [
      { q: "هل يمكن لوكيل ذكي استلام طلبات المطعم عبر واتساب؟", a: "نعم. يطلب الضيف القائمة ويكوّن طلبه ويرى المجموع حسب أسعارك ويختار الاستلام أو التوصيل، ويصل الطلب كاملاً إلى فريقك لتأكيده." },
      { q: "هل يتحدث وكيل المطعم الذكي العربية؟", a: "نعم. يفهم ويرد بالعربية والإنجليزية، وهو مناسب للمطاعم والمقاهي في قطر ودول الخليج." },
      { q: "هل يمكنه استلام طلبات حجز الطاولات؟", a: "نعم. يجمع تفاصيل الحجز مثل التاريخ والوقت وعدد الضيوف ويرسل الطلب إلى فريقك." },
      { q: "كيف يعرف الوكيل قائمتي وأسعاري؟", a: "نعدّه بقائمتك وأسعارك وساعات العمل، ونحدّثها عندما تتغير القائمة." },
    ],
  },
  "ai-receptionist": {
    en: [
      { q: "What does an AI receptionist do?", a: "It answers common questions about your business, takes appointment requests and messages, and passes them to your team, at any hour." },
      { q: "Is an AI receptionist suitable for clinics?", a: "Yes. A clinic can use it to answer patient questions about services and timings and to collect appointment requests for the front desk to confirm." },
      { q: "Can it answer after business hours?", a: "Yes. It replies instantly at night and on weekends, and your team picks up the requests when they are back." },
      { q: "Which languages does it support?", a: "It works in English and Arabic, and can support other languages when your customers need them." },
    ],
    ar: [
      { q: "ماذا يفعل موظف الاستقبال الذكي؟", a: "يجيب على الأسئلة الشائعة عن عملك، ويستلم طلبات المواعيد والرسائل، ويحوّلها إلى فريقك في أي وقت." },
      { q: "هل يناسب موظف الاستقبال الذكي العيادات؟", a: "نعم. يمكن للعيادات استخدامه للرد على أسئلة المرضى عن الخدمات والمواعيد وجمع طلبات الحجز ليؤكدها مكتب الاستقبال." },
      { q: "هل يرد بعد ساعات العمل؟", a: "نعم. يرد فوراً في الليل وعطلات نهاية الأسبوع، ويتابع فريقك الطلبات عند عودته." },
      { q: "ما اللغات التي يدعمها؟", a: "يعمل بالعربية والإنجليزية، ويمكن أن يدعم لغات أخرى إذا احتاجها عملاؤك." },
    ],
  },
  "ai-helpdesk": {
    en: [
      { q: "What is an AI helpdesk?", a: "It is a support assistant that answers customer or staff questions from your own help content and passes complex cases to your support team." },
      { q: "Can the AI helpdesk create support tickets?", a: "It can collect the details of an issue and pass them to your team, so nothing gets lost and customers do not have to repeat themselves." },
      { q: "Does it reduce support workload?", a: "It answers repeated questions instantly, around the clock, so your team spends less time on routine requests and more on cases that need a person." },
      { q: "Can it answer in Arabic and English?", a: "Yes. The AI helpdesk supports English and Arabic for businesses in Qatar and the GCC." },
    ],
    ar: [
      { q: "ما هو مكتب الدعم الذكي؟", a: "هو مساعد دعم يجيب على أسئلة العملاء أو الموظفين من محتوى المساعدة الخاص بك، ويحوّل الحالات المعقدة إلى فريق الدعم." },
      { q: "هل يمكن لمكتب الدعم الذكي إنشاء تذاكر دعم؟", a: "يجمع تفاصيل المشكلة ويحوّلها إلى فريقك، فلا يضيع شيء ولا يضطر العميل إلى تكرار كلامه." },
      { q: "هل يخفف ضغط العمل على فريق الدعم؟", a: "يجيب على الأسئلة المتكررة فوراً وعلى مدار الساعة، فيقضي فريقك وقتاً أقل في الطلبات الروتينية ووقتاً أكثر في الحالات التي تحتاج إلى شخص." },
      { q: "هل يجيب بالعربية والإنجليزية؟", a: "نعم. يدعم مكتب الدعم الذكي العربية والإنجليزية للشركات في قطر ودول الخليج." },
    ],
  },
  "social-media-ai": {
    en: [
      { q: "How can AI help with social media?", a: "AI can help plan and draft posts, suggest captions in English and Arabic and reply to common questions in comments and messages, so your accounts stay active with less effort." },
      { q: "Will posts be published without my approval?", a: "We agree the workflow with you. Many businesses review and approve content before it goes live." },
      { q: "Can it reply to Instagram and Facebook messages?", a: "It can help answer common questions in messages and pass sales or complaints to your team." },
      { q: "Does it create content in Arabic?", a: "Yes. It can draft content in Arabic and English for audiences in Qatar and the GCC." },
    ],
    ar: [
      { q: "كيف يساعد الذكاء الاصطناعي في وسائل التواصل الاجتماعي؟", a: "يساعد في تخطيط المنشورات وكتابتها واقتراح التعليقات بالعربية والإنجليزية والرد على الأسئلة الشائعة في التعليقات والرسائل، لتبقى حساباتك نشطة بجهد أقل." },
      { q: "هل تُنشر المنشورات دون موافقتي؟", a: "نتفق معك على طريقة العمل. كثير من الشركات تراجع المحتوى وتوافق عليه قبل نشره." },
      { q: "هل يمكنه الرد على رسائل إنستغرام وفيسبوك؟", a: "يساعد في الرد على الأسئلة الشائعة في الرسائل ويحوّل طلبات الشراء أو الشكاوى إلى فريقك." },
      { q: "هل يكتب محتوى بالعربية؟", a: "نعم. يكتب محتوى بالعربية والإنجليزية للجمهور في قطر ودول الخليج." },
    ],
  },
  "business-automation": {
    en: [
      { q: "What is business automation?", a: "It connects the tools you already use so routine steps happen automatically, for example sending new leads to your team, sending follow-up messages or updating a spreadsheet." },
      { q: "Which tools can you connect?", a: "We commonly connect WhatsApp, email, spreadsheets, CRMs and website forms. Tell us what you use and we will confirm what is possible." },
      { q: "Do I need technical staff to use it?", a: "No. We build and test the automation for you and show your team how it works." },
      { q: "How do I know which tasks to automate?", a: "We start with a free consultation to find the repetitive tasks that take the most time, then recommend where automation will help most." },
    ],
    ar: [
      { q: "ما هي أتمتة الأعمال؟", a: "هي ربط الأدوات التي تستخدمها لتتم الخطوات الروتينية تلقائياً، مثل إرسال العملاء المحتملين الجدد إلى فريقك أو إرسال رسائل المتابعة أو تحديث جدول بيانات." },
      { q: "ما الأدوات التي يمكنكم ربطها؟", a: "نربط عادةً واتساب والبريد الإلكتروني وجداول البيانات وأنظمة إدارة العملاء ونماذج المواقع. أخبرنا بما تستخدمه وسنؤكد ما يمكن تنفيذه." },
      { q: "هل أحتاج إلى فريق تقني لاستخدامها؟", a: "لا. نبني الأتمتة ونختبرها لك ونشرح لفريقك طريقة عملها." },
      { q: "كيف أعرف المهام التي يجب أتمتتها؟", a: "نبدأ باستشارة مجانية لتحديد المهام المتكررة التي تستهلك أكثر وقت، ثم نوصي بالمواضع التي تفيد فيها الأتمتة أكثر." },
    ],
  },
};
