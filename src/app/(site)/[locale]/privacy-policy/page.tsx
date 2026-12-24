import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/sections/page-hero";
import { Container } from "@/components/ui/container";
import { getDictionary } from "@/lib/i18n/get-dictionary";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getSettings } from "@/lib/content";
import { formatWhatsAppDisplay } from "@/lib/whatsapp";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/privacy-policy">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).privacyPage;
  return pageMetadata({ locale, path: "/privacy-policy", title: t.title, description: t.description });
}

const sections: Record<Locale, { h: string; p: string[] }[]> = {
  en: [
    { h: "Information we collect", p: ["When you fill in a form or chat with our AI assistant, we may collect your name, business name, WhatsApp number, email, industry, the service you are interested in and your message.", "We also collect limited technical information such as the page you came from, campaign parameters (UTM), browser type and a one-way hashed version of your IP address for security and spam prevention."] },
    { h: "How we use your information", p: ["To respond to your inquiry, prepare quotations and provide the services you request.", "To improve our website, services and AI assistant.", "To protect our website against spam and abuse."] },
    { h: "AI chatbot", p: ["Messages you send to the SmartNexera AI Assistant are processed by a third-party AI provider to generate replies and are stored so our team can follow up and improve the service. Please do not share sensitive information such as passwords or payment details in the chat."] },
    { h: "Voice translator", p: ["When you use the voice translator, your recording and its text are sent through our server to a third-party AI provider to translate them and create the voice. We do not save your recordings or translations, and the conversation disappears when you leave or reload the page.", "While the translator is offered as a free test, the provider is Google. Google may use recordings to improve its products and people may review them, so please do not say private, financial or medical information."] },
    { h: "Sharing", p: ["We do not sell your personal information. We share it only with service providers that help us operate the website (such as hosting, database and AI providers) under appropriate confidentiality obligations, or when required by law."] },
    { h: "Data retention and security", p: ["We keep inquiry data only as long as needed for the purposes above. Data is stored with access controls, encryption in transit and role-based permissions."] },
    { h: "Your rights", p: ["You can ask us to access, correct or delete your personal information at any time by contacting us."] },
    { h: "Changes", p: ["We may update this policy from time to time. The latest version is always available on this page."] },
  ],
  ar: [
    { h: "المعلومات التي نجمعها", p: ["عند تعبئة نموذج أو التحدث مع مساعدنا الذكي، قد نجمع اسمك واسم نشاطك التجاري ورقم واتساب والبريد الإلكتروني والقطاع والخدمة التي تهمك ورسالتك.", "كما نجمع معلومات تقنية محدودة مثل الصفحة التي أتيت منها ومعايير الحملات (UTM) ونوع المتصفح ونسخة مشفرة باتجاه واحد من عنوان IP لأغراض الأمان ومنع الرسائل المزعجة."] },
    { h: "كيف نستخدم معلوماتك", p: ["للرد على استفسارك وإعداد عروض الأسعار وتقديم الخدمات التي تطلبها.", "لتحسين موقعنا وخدماتنا ومساعدنا الذكي.", "لحماية موقعنا من الرسائل المزعجة وسوء الاستخدام."] },
    { h: "روبوت المحادثة الذكي", p: ["تتم معالجة الرسائل التي ترسلها إلى مساعد SmartNexera الذكي عبر مزود ذكاء اصطناعي خارجي لتوليد الردود، ويتم حفظها ليتمكن فريقنا من المتابعة وتحسين الخدمة. يرجى عدم مشاركة معلومات حساسة مثل كلمات المرور أو بيانات الدفع في المحادثة."] },
    { h: "المترجم الصوتي", p: ["عند استخدام المترجم الصوتي، يُرسل تسجيلك ونصه عبر خادمنا إلى مزود ذكاء اصطناعي خارجي لترجمته وإنشاء الصوت. لا نحفظ تسجيلاتك أو ترجماتك، وتختفي المحادثة عند مغادرة الصفحة أو إعادة تحميلها.", "أثناء إتاحة المترجم كنسخة تجريبية مجانية، يكون المزود هو Google. قد تستخدم Google التسجيلات لتحسين منتجاتها وقد يراجعها أشخاص، لذا يرجى عدم ذكر معلومات خاصة أو مالية أو طبية."] },
    { h: "المشاركة", p: ["لا نبيع معلوماتك الشخصية. نشاركها فقط مع مزودي الخدمات الذين يساعدوننا في تشغيل الموقع (مثل الاستضافة وقواعد البيانات ومزودي الذكاء الاصطناعي) وفق التزامات سرية مناسبة، أو عندما يتطلب القانون ذلك."] },
    { h: "الاحتفاظ بالبيانات وأمنها", p: ["نحتفظ ببيانات الاستفسارات فقط للمدة اللازمة للأغراض المذكورة. يتم تخزين البيانات مع ضوابط وصول وتشفير أثناء النقل وصلاحيات حسب الأدوار."] },
    { h: "حقوقك", p: ["يمكنك أن تطلب منا الوصول إلى معلوماتك الشخصية أو تصحيحها أو حذفها في أي وقت عبر التواصل معنا."] },
    { h: "التغييرات", p: ["قد نحدّث هذه السياسة من وقت لآخر، وتتوفر أحدث نسخة دائماً في هذه الصفحة."] },
  ],
};

export default async function PrivacyPage({ params }: PageProps<"/[locale]/privacy-policy">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const settings = await getSettings();
  return (
    <>
      <PageHero title={dict.privacyPage.title} text={dict.privacyPage.description} />
      <section className="py-16">
        <Container className="max-w-3xl space-y-10">
          {sections[locale].map((s) => (
            <div key={s.h}>
              <h2 className="text-xl font-semibold text-white">{s.h}</h2>
              {s.p.map((p) => (
                <p key={p} className="mt-3 leading-relaxed text-slate-300">{p}</p>
              ))}
            </div>
          ))}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-slate-300">
            <h2 className="mb-2 text-xl font-semibold text-white">{dict.nav.contact}</h2>
            <p dir="ltr" className="text-start">WhatsApp: {formatWhatsAppDisplay(settings.whatsappNumber)}</p>
            {settings.contactEmail && <p>Email: {settings.contactEmail}</p>}
          </div>
        </Container>
      </section>
    </>
  );
}
