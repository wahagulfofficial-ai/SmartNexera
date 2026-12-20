/** Reply-language choices for the AI SEO chat. "auto" answers in the language the user writes in. */
export const CHAT_LANGUAGES: Record<string, { label: string; name: string; rtl?: boolean }> = {
  auto: { label: "Auto (my language)", name: "" },
  en: { label: "English", name: "English" },
  ar: { label: "العربية", name: "Arabic", rtl: true },
  ur: { label: "اردو", name: "Urdu", rtl: true },
  hi: { label: "हिन्दी", name: "Hindi" },
  fr: { label: "Français", name: "French" },
  es: { label: "Español", name: "Spanish" },
  de: { label: "Deutsch", name: "German" },
  tr: { label: "Türkçe", name: "Turkish" },
  fa: { label: "فارسی", name: "Persian", rtl: true },
  bn: { label: "বাংলা", name: "Bengali" },
};

export function languageInstruction(code: string | undefined): string {
  const l = code ? CHAT_LANGUAGES[code] : undefined;
  if (!l || !l.name) return "";
  return `\n\nThe user chose ${l.name} as the reply language: answer in ${l.name} whatever language the question is in. Keep URLs, code, keywords the website targets and metric names unchanged.`;
}

/** The example questions from the brief, in the interface languages. */
export const CHAT_STARTERS: Record<"en" | "ar" | "ur" | "hi", string[]> = {
  en: [
    "What should I do today to improve Google visibility?",
    "Why is my website not ranking on Google?",
    "Which keywords should I target?",
    "Why is my organic traffic decreasing?",
    "Which pages need improvement?",
    "Find my competitors.",
    "Create an SEO strategy for this month.",
    "Improve my homepage SEO.",
    "Find technical errors.",
    "Create a blog article.",
    "Analyze my backlinks.",
    "Check website security.",
    "Compare two websites.",
    "Prepare a monthly SEO report.",
  ],
  ar: [
    "ماذا أفعل اليوم لتحسين ظهوري في Google؟",
    "لماذا لا يظهر موقعي في نتائج Google؟",
    "ما الكلمات المفتاحية التي يجب أن أستهدفها؟",
    "لماذا تنخفض الزيارات العضوية لموقعي؟",
    "ما الصفحات التي تحتاج إلى تحسين؟",
    "ابحث عن منافسيّ.",
    "أنشئ استراتيجية SEO لهذا الشهر.",
    "حسّن SEO الصفحة الرئيسية.",
    "اعثر على الأخطاء التقنية.",
    "اكتب مقالة للمدونة.",
    "حلّل الروابط الخلفية لموقعي.",
    "افحص أمان الموقع.",
    "قارن بين موقعين.",
    "جهّز تقرير SEO الشهري.",
  ],
  ur: [
    "Google پر نمایاں ہونے کے لیے آج مجھے کیا کرنا چاہیے؟",
    "میری ویب سائٹ Google پر رینک کیوں نہیں کر رہی؟",
    "مجھے کن کی ورڈز کو ہدف بنانا چاہیے؟",
    "میری آرگینک ٹریفک کیوں کم ہو رہی ہے؟",
    "کن صفحات میں بہتری کی ضرورت ہے؟",
    "میرے حریف تلاش کریں۔",
    "اس مہینے کی SEO حکمتِ عملی بنائیں۔",
    "میرے ہوم پیج کی SEO بہتر کریں۔",
    "تکنیکی غلطیاں تلاش کریں۔",
    "بلاگ مضمون لکھیں۔",
    "میرے بیک لنکس کا تجزیہ کریں۔",
    "ویب سائٹ کی سیکیورٹی چیک کریں۔",
    "دو ویب سائٹس کا موازنہ کریں۔",
    "ماہانہ SEO رپورٹ تیار کریں۔",
  ],
  hi: [
    "Google पर दिखने के लिए आज मुझे क्या करना चाहिए?",
    "मेरी वेबसाइट Google पर रैंक क्यों नहीं कर रही?",
    "मुझे किन कीवर्ड्स को टारगेट करना चाहिए?",
    "मेरा ऑर्गेनिक ट्रैफ़िक क्यों घट रहा है?",
    "किन पेजों में सुधार की ज़रूरत है?",
    "मेरे प्रतिस्पर्धी खोजें।",
    "इस महीने की SEO रणनीति बनाएं।",
    "मेरे होमपेज का SEO सुधारें।",
    "तकनीकी त्रुटियाँ खोजें।",
    "एक ब्लॉग लेख लिखें।",
    "मेरे बैकलिंक्स का विश्लेषण करें।",
    "वेबसाइट की सुरक्षा जाँचें।",
    "दो वेबसाइटों की तुलना करें।",
    "मासिक SEO रिपोर्ट तैयार करें।",
  ],
};
