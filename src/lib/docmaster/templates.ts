/**
 * The built-in templates. Each one is a form plus a recipe that turns the
 * answers into a single engine step, so no AI is needed and nothing is made up:
 * an empty answer becomes a visible [blank] in the document, never a guess.
 *
 * Invoices and quotations exist in English and Arabic. The text templates are in
 * English; the assistant can translate the finished document.
 */
import type { Step } from "./types";

type L = { en: string; ar: string };
export type Column = { key: string; label: L; numeric?: boolean };
export type Field = { name: string; label: L; type: "text" | "date" | "long" | "number" | "rows"; columns?: Column[]; required?: boolean; hint?: L; start?: Record<string, string>[] };
export type Category = "business" | "accounting" | "sales" | "engineering" | "hr";
type Block = Record<string, unknown>;
type V = { t: (name: string) => string; rows: (name: string) => Record<string, string>[]; raw: (name: string) => string | null };
export type Template = {
  key: string;
  category: Category;
  kind: "finance" | "document" | "sheet";
  name: L;
  about: L;
  fields: Field[];
  legal?: boolean;
  finance?: "invoice" | "quotation" | "purchase_order" | "receipt" | "delivery_note";
  title?: string;
  landscape?: boolean;
  blocks?: (v: V) => Block[];
  sheets?: (v: V) => { name: string; rows: string[][]; total_columns?: string[] }[];
};

export const CATEGORIES: Record<Category, L> = {
  business: { en: "Business", ar: "الأعمال" },
  accounting: { en: "Accounting", ar: "المحاسبة" },
  sales: { en: "Sales", ar: "المبيعات" },
  engineering: { en: "Engineering", ar: "الهندسة" },
  hr: { en: "HR", ar: "الموارد البشرية" },
};

const f = (name: string, en: string, ar: string, type: Field["type"] = "text", more: Partial<Field> = {}): Field => ({ name, label: { en, ar }, type, ...more });
const c = (key: string, en: string, ar: string, numeric = false): Column => ({ key, label: { en, ar }, numeric });
const LINES: L = { en: "One per line", ar: "عنصر في كل سطر" };
const lines = (name: string, en: string, ar: string, more: Partial<Field> = {}) => f(name, en, ar, "long", { hint: LINES, ...more });

const h = (text: string, level = 1): Block => ({ type: "heading", text, level });
const p = (text: string): Block => ({ type: "paragraph", text });
const facts = (...items: [string, string][]): Block => ({ type: "fields", items });
const sign = (...items: string[]): Block => ({ type: "signature", items });
const list = (type: "bullets" | "numbered", text: string): Block => {
  const items = text.split("\n").map((x) => x.replace(/^[-•*\d.)\s]+(?=\S)/, "").trim()).filter(Boolean);
  return items.length ? { type, items } : p(text);
};
/** A table from form rows. Empty forms still give a table to fill in. */
const table = (field: Field, rows: Record<string, string>[], blank = 3): Block => ({
  type: "table",
  rows: [field.columns!.map((x) => x.label.en), ...(rows.length ? rows : Array.from({ length: blank }, () => ({}) as Record<string, string>)).map((r) => field.columns!.map((x) => r[x.key] ?? ""))],
});

const customer = [
  f("customer_name", "Customer name", "اسم العميل", "text", { required: true }),
  f("customer_address", "Customer address", "عنوان العميل"),
  f("customer_phone", "Customer phone", "هاتف العميل"),
  f("customer_tax", "Customer tax number", "الرقم الضريبي للعميل"),
];
const supplier = customer.map((x) => ({ ...x, label: { en: x.label.en.replace("Customer", "Supplier"), ar: x.label.ar.replace("العميل", "المورّد").replace("للعميل", "للمورّد") } }));
const items = f("items", "Items", "البنود", "rows", {
  required: true,
  columns: [c("description", "Description", "الوصف"), c("unit", "Unit", "الوحدة"), c("quantity", "Quantity", "الكمية", true), c("unit_price", "Unit price", "سعر الوحدة", true)],
});
const goods = { ...items, columns: items.columns!.filter((x) => x.key !== "unit_price") };
const money = [
  f("currency", "Currency", "العملة", "text", { hint: { en: "For example QAR. Empty uses your company details.", ar: "مثل QAR. إن تُرك فارغاً تُستخدم بيانات شركتك." } }),
  f("discount_percent", "Discount %", "الخصم %", "number"),
  f("vat_rate", "VAT %", "ضريبة القيمة المضافة %", "number", { hint: { en: "Leave empty when no VAT applies.", ar: "اتركه فارغاً إذا لم تنطبق الضريبة." } }),
];
const closing = [f("notes", "Notes", "ملاحظات", "long"), f("terms", "Terms", "الشروط", "long")];
const number = (en: string, ar: string) => f("number", en, ar, "text", { hint: { en: "Empty is marked as “to be completed”. It is never made up.", ar: "إن تُرك فارغاً يُوضع عليه علامة للاستكمال، ولا يُخترع رقم." } });
const date = f("date", "Date", "التاريخ", "date");

const T = (t: Template) => t;
const finance = (key: string, kind: NonNullable<Template["finance"]>, name: L, about: L, fields: Field[], category: Category = "accounting") => T({ key, category, kind: "finance", finance: kind, name, about, fields });

export const TEMPLATES: Template[] = [
  /* ------------------------------- Business ------------------------------ */
  T({
    key: "company_profile", category: "business", kind: "document", title: "Company Profile",
    name: { en: "Company profile", ar: "ملف تعريف الشركة" }, about: { en: "Who you are, what you do and why customers choose you.", ar: "من أنتم وماذا تقدمون ولماذا يختاركم العملاء." },
    fields: [f("about", "About the company", "نبذة عن الشركة", "long", { required: true }), f("vision", "Vision", "الرؤية", "long"), f("mission", "Mission", "الرسالة", "long"), lines("services", "Services", "الخدمات"), lines("strengths", "Why customers choose us", "لماذا يختارنا العملاء"), lines("clients", "Main clients or projects", "أهم العملاء أو المشاريع")],
    blocks: (v) => [h("About us"), p(v.t("about")), h("Vision"), p(v.t("vision")), h("Mission"), p(v.t("mission")), h("Our services"), list("bullets", v.t("services")), h("Why customers choose us"), list("bullets", v.t("strengths")), h("Clients and projects"), list("bullets", v.t("clients")), h("Contact"), facts(["Company", "{{company}}"], ["Address", "{{address}}"], ["Phone", "{{phone}}"], ["Email", "{{email}}"], ["Website", "{{website}}"])],
  }),
  T({
    key: "business_proposal", category: "business", kind: "document", title: "Business Proposal",
    name: { en: "Business proposal", ar: "عرض عمل" }, about: { en: "A full proposal with scope, timeline and investment.", ar: "عرض متكامل يشمل النطاق والجدول الزمني والتكلفة." },
    fields: [f("client", "Prepared for", "مُعد لـ", "text", { required: true }), f("subject", "Subject", "الموضوع", "text", { required: true }), date, f("summary", "Summary", "الملخص", "long"), f("need", "What the client needs", "احتياج العميل", "long"), lines("scope", "Scope of work", "نطاق العمل"), f("timeline", "Timeline", "الجدول الزمني", "rows", { columns: [c("stage", "Stage", "المرحلة"), c("work", "Work", "العمل"), c("time", "Duration", "المدة")] }), f("price", "Price and payment terms", "السعر وشروط الدفع", "long")],
    blocks: (v) => [facts(["Prepared for", v.t("client")], ["Subject", v.t("subject")], ["Date", v.t("date")], ["Prepared by", "{{company}}"]), h("Summary"), p(v.t("summary")), h("Your need"), p(v.t("need")), h("Scope of work"), list("numbered", v.t("scope")), h("Timeline"), table(templateField("business_proposal", "timeline"), v.rows("timeline")), h("Investment"), p(v.t("price")), h("Acceptance"), p("Please sign below to accept this proposal."), sign("For {{company}}", `For ${v.t("client")}`)],
  }),
  T({
    key: "company_letter", category: "business", kind: "document",
    name: { en: "Company letter", ar: "خطاب رسمي" }, about: { en: "A formal letter on your letterhead.", ar: "خطاب رسمي على ورق الشركة." },
    fields: [f("to", "To", "إلى", "text", { required: true }), f("to_address", "Address", "العنوان"), date, f("reference", "Our reference", "المرجع"), f("subject", "Subject", "الموضوع", "text", { required: true }), f("greeting", "Greeting", "التحية", "text", { hint: { en: "For example Dear Mr. Ahmed,", ar: "مثل: السيد أحمد المحترم،" } }), f("body", "Letter text", "نص الخطاب", "long", { required: true }), f("signatory", "Signed by (name and title)", "الموقّع (الاسم والمنصب)")],
    blocks: (v) => [facts(["Date", v.t("date")], ["Reference", v.raw("reference") ?? "-"], ["To", v.t("to")], ["Address", v.raw("to_address") ?? "-"]), p(`**Subject: ${v.t("subject")}**`), p(v.raw("greeting") ?? "Dear Sir or Madam,"), ...v.t("body").split(/\n+/).map(p), p("Yours faithfully,"), sign(v.t("signatory"))],
  }),
  T({
    key: "agreement", category: "business", kind: "document", title: "Service Agreement", legal: true,
    name: { en: "Agreement", ar: "اتفاقية خدمات" }, about: { en: "A service agreement between two parties. A starting point, not legal advice.", ar: "اتفاقية خدمات بين طرفين. نقطة بداية وليست استشارة قانونية." },
    fields: [f("second_party", "Second party", "الطرف الثاني", "text", { required: true }), f("second_address", "Second party address", "عنوان الطرف الثاني"), f("start", "Start date", "تاريخ البدء", "date"), f("end", "End date", "تاريخ الانتهاء", "date"), lines("services", "Services", "الخدمات", { required: true }), f("fees", "Fees and payment", "الأتعاب والدفع", "long"), f("notice", "Notice period to end the agreement", "مدة الإشعار للإنهاء"), f("law", "Governing law", "القانون الحاكم")],
    blocks: (v) => [p(`This agreement is made between **{{company}}**, of {{address}} (the "First Party"), and **${v.t("second_party")}**, of ${v.t("second_address")} (the "Second Party").`), h("1. Services"), p("The First Party will provide these services to the Second Party:"), list("bullets", v.t("services")), h("2. Term"), p(`This agreement starts on ${v.t("start")} and ends on ${v.t("end")}, unless it is ended earlier under clause 6.`), h("3. Fees and payment"), p(v.t("fees")), h("4. Responsibilities"), p("The Second Party gives the First Party the access, information and approvals that the services need, in good time. The First Party carries out the services with reasonable skill and care."), h("5. Confidentiality"), p("Each party keeps the other party's confidential information private and uses it only for this agreement. This continues after the agreement ends."), h("6. Ending the agreement"), p(`Either party may end this agreement with ${v.t("notice")} of written notice. Fees for services already provided remain payable.`), h("7. Changes"), p("A change to this agreement is valid only when it is in writing and signed by both parties."), h("8. Governing law"), p(`This agreement is governed by the laws of ${v.t("law")}.`), sign("For the First Party", "For the Second Party")],
  }),
  T({
    key: "meeting_minutes", category: "business", kind: "document", title: "Minutes of Meeting",
    name: { en: "Meeting minutes", ar: "محضر اجتماع" }, about: { en: "Attendees, discussion and an action list with owners.", ar: "الحضور والنقاش وقائمة المهام مع المسؤولين." },
    fields: [f("subject", "Meeting subject", "موضوع الاجتماع", "text", { required: true }), date, f("time", "Time", "الوقت"), f("place", "Place", "المكان"), lines("attendees", "Attendees", "الحضور"), lines("discussion", "Discussion", "النقاش"), lines("decisions", "Decisions", "القرارات"), f("actions", "Actions", "المهام", "rows", { columns: [c("action", "Action", "المهمة"), c("owner", "Owner", "المسؤول"), c("due", "Due date", "تاريخ الاستحقاق")] }), f("next", "Next meeting", "الاجتماع القادم")],
    blocks: (v) => [facts(["Subject", v.t("subject")], ["Date", v.t("date")], ["Time", v.t("time")], ["Place", v.t("place")]), h("Attendees"), list("bullets", v.t("attendees")), h("Discussion"), list("numbered", v.t("discussion")), h("Decisions"), list("bullets", v.t("decisions")), h("Actions"), table(templateField("meeting_minutes", "actions"), v.rows("actions")), h("Next meeting"), p(v.t("next"))],
  }),
  T({
    key: "project_report", category: "business", kind: "document", title: "Project Report",
    name: { en: "Project report", ar: "تقرير مشروع" }, about: { en: "Progress, risks and next steps for a project.", ar: "التقدم والمخاطر والخطوات القادمة للمشروع." },
    fields: [f("project", "Project", "المشروع", "text", { required: true }), f("period", "Reporting period", "فترة التقرير"), f("prepared_by", "Prepared by", "إعداد"), f("summary", "Summary", "الملخص", "long", { required: true }), f("progress", "Progress", "التقدم", "rows", { columns: [c("work", "Work", "العمل"), c("planned", "Planned", "المخطط"), c("actual", "Actual", "الفعلي"), c("status", "Status", "الحالة")] }), f("risks", "Risks and issues", "المخاطر والمشكلات", "rows", { columns: [c("risk", "Risk or issue", "الخطر أو المشكلة"), c("effect", "Effect", "الأثر"), c("action", "Action", "الإجراء")] }), lines("next", "Next steps", "الخطوات القادمة")],
    blocks: (v) => [facts(["Project", v.t("project")], ["Period", v.t("period")], ["Prepared by", v.t("prepared_by")]), h("Summary"), p(v.t("summary")), h("Progress"), table(templateField("project_report", "progress"), v.rows("progress")), h("Risks and issues"), table(templateField("project_report", "risks"), v.rows("risks")), h("Next steps"), list("numbered", v.t("next"))],
  }),

  /* ------------------------------ Accounting ----------------------------- */
  finance("sales_invoice", "invoice", { en: "Sales invoice", ar: "فاتورة مبيعات" }, { en: "Totals, discount and VAT are worked out exactly.", ar: "تُحسب المجاميع والخصم والضريبة بدقة." }, [...customer, number("Invoice number", "رقم الفاتورة"), date, f("due_date", "Due date", "تاريخ الاستحقاق", "date"), f("reference", "Reference or PO number", "المرجع أو رقم أمر الشراء"), items, ...money, ...closing]),
  T({
    key: "purchase_invoice", category: "accounting", kind: "sheet",
    name: { en: "Purchase invoice record", ar: "سجل فواتير المشتريات" }, about: { en: "A register of the invoices you receive, with totals.", ar: "سجل للفواتير الواردة مع المجاميع." },
    fields: [f("rows", "Invoices", "الفواتير", "rows", { columns: [c("date", "Date", "التاريخ"), c("supplier", "Supplier", "المورّد"), c("number", "Invoice no.", "رقم الفاتورة"), c("net", "Net amount", "المبلغ الصافي", true), c("vat", "VAT", "الضريبة", true), c("due", "Due date", "تاريخ الاستحقاق"), c("status", "Status", "الحالة")] })],
    sheets: (v) => [{ name: "Purchase invoices", rows: [["Date", "Supplier", "Invoice no.", "Net amount", "VAT", "Total", "Due date", "Status"], ...pad(v.rows("rows"), 5).map((r, i) => [r.date ?? "", r.supplier ?? "", r.number ?? "", r.net ?? "", r.vat ?? "", `=D${i + 2}+E${i + 2}`, r.due ?? "", r.status ?? ""])], total_columns: ["D", "E", "F"] }],
  }),
  finance("quotation", "quotation", { en: "Quotation", ar: "عرض سعر" }, { en: "A clear price offer with validity and terms.", ar: "عرض سعر واضح مع مدة الصلاحية والشروط." }, [...customer, number("Quotation number", "رقم العرض"), date, f("valid_until", "Valid until", "صالح حتى", "date"), items, ...money, ...closing]),
  finance("receipt", "receipt", { en: "Receipt", ar: "سند قبض" }, { en: "Confirms a payment you received.", ar: "يؤكد دفعة استلمتموها." }, [...customer, number("Receipt number", "رقم السند"), date, f("reference", "Payment for / reference", "مقابل / المرجع"), items, ...money, f("notes", "Notes", "ملاحظات", "long")]),
  finance("purchase_order", "purchase_order", { en: "Purchase order", ar: "أمر شراء" }, { en: "Order goods or services from a supplier.", ar: "لطلب بضائع أو خدمات من مورّد." }, [...supplier, number("PO number", "رقم أمر الشراء"), date, f("reference", "Reference", "المرجع"), items, ...money, ...closing]),
  finance("delivery_note", "delivery_note", { en: "Delivery note", ar: "إشعار تسليم" }, { en: "Goods delivered, without prices, ready to sign.", ar: "البضائع المسلّمة دون أسعار، جاهز للتوقيع." }, [...customer, number("Delivery note number", "رقم إشعار التسليم"), date, f("reference", "Order or invoice number", "رقم الطلب أو الفاتورة"), goods, f("notes", "Notes", "ملاحظات", "long")]),
  T({
    key: "expense_report", category: "accounting", kind: "sheet",
    name: { en: "Expense report", ar: "تقرير مصروفات" }, about: { en: "Expenses by date and category, totalled by formula.", ar: "المصروفات حسب التاريخ والفئة مع مجموع بالمعادلات." },
    fields: [f("employee", "Employee", "الموظف"), f("period", "Period", "الفترة"), f("rows", "Expenses", "المصروفات", "rows", { columns: [c("date", "Date", "التاريخ"), c("category", "Category", "الفئة"), c("description", "Description", "الوصف"), c("amount", "Amount", "المبلغ", true)] })],
    sheets: (v) => {
      const rows = pad(v.rows("rows"), 6);
      const cats = [...new Set(rows.map((r) => r.category).filter(Boolean))] as string[];
      const end = rows.length + 1;
      return [{ name: "Expenses", rows: [["Date", "Category", "Description", "Amount"], ...rows.map((r) => [r.date ?? "", r.category ?? "", r.description ?? "", r.amount ?? ""])], total_columns: ["D"] }, { name: "Summary", rows: [["Item", "Value"], ["Employee", v.t("employee")], ["Period", v.t("period")], ...cats.map((x) => [x, `=SUMIF(Expenses!B2:B${end},"${x.replace(/"/g, '""')}",Expenses!D2:D${end})`]), ["All expenses", `=SUM(Expenses!D2:D${end})`]] }];
    },
  }),

  /* --------------------------------- Sales -------------------------------- */
  T({
    key: "product_catalogue", category: "sales", kind: "document", title: "Product Catalogue",
    name: { en: "Product catalogue", ar: "كتالوج منتجات" }, about: { en: "Products with codes, descriptions and prices, grouped by category.", ar: "المنتجات مع الرموز والوصف والأسعار حسب الفئة." },
    fields: [f("intro", "Introduction", "المقدمة", "long"), f("products", "Products", "المنتجات", "rows", { required: true, columns: [c("category", "Category", "الفئة"), c("code", "Code", "الرمز"), c("name", "Product", "المنتج"), c("spec", "Description", "الوصف"), c("price", "Price", "السعر", true)] }), f("terms", "Ordering and terms", "الطلب والشروط", "long")],
    blocks: (v) => {
      const groups = new Map<string, Record<string, string>[]>();
      for (const r of v.rows("products")) groups.set(r.category || "Products", [...(groups.get(r.category || "Products") ?? []), r]);
      return [...(v.raw("intro") ? [p(v.t("intro"))] : []), ...[...groups].flatMap(([g, rows]) => [h(g), { type: "table", rows: [["Code", "Product", "Description", "Price"], ...rows.map((r) => [r.code ?? "", r.name ?? "", r.spec ?? "", r.price || "On request"])] }]), ...(v.raw("terms") ? [h("Ordering and terms"), p(v.t("terms"))] : []), h("Contact"), facts(["Phone", "{{phone}}"], ["Email", "{{email}}"], ["Website", "{{website}}"])];
    },
  }),
  T({
    key: "price_list", category: "sales", kind: "sheet",
    name: { en: "Price list", ar: "قائمة أسعار" }, about: { en: "Prices with an optional discount column, worked out by formula.", ar: "الأسعار مع عمود خصم اختياري محسوب بالمعادلات." },
    fields: [f("rows", "Products", "المنتجات", "rows", { columns: [c("code", "Code", "الرمز"), c("name", "Product", "المنتج"), c("unit", "Unit", "الوحدة"), c("price", "Price", "السعر", true), c("discount", "Discount %", "الخصم %", true)] })],
    sheets: (v) => [{ name: "Price list", rows: [["Code", "Product", "Unit", "List price", "Discount %", "Net price"], ...pad(v.rows("rows"), 8).map((r, i) => [r.code ?? "", r.name ?? "", r.unit ?? "", r.price ?? "", r.discount ?? "", `=IF(D${i + 2}="","",ROUND(D${i + 2}*(1-N(E${i + 2})/100),2))`])] }],
  }),
  T({
    key: "sales_report", category: "sales", kind: "sheet",
    name: { en: "Sales report", ar: "تقرير مبيعات" }, about: { en: "Sales by product with totals and share of revenue.", ar: "المبيعات حسب المنتج مع المجاميع والنسبة." },
    fields: [f("rows", "Sales", "المبيعات", "rows", { columns: [c("name", "Product", "المنتج"), c("qty", "Quantity", "الكمية", true), c("price", "Unit price", "سعر الوحدة", true)] })],
    sheets: (v) => {
      const rows = pad(v.rows("rows"), 6);
      const end = rows.length + 1;
      return [{ name: "Sales", rows: [["Product", "Quantity", "Unit price", "Revenue", "Share %"], ...rows.map((r, i) => [r.name ?? "", r.qty ?? "", r.price ?? "", `=B${i + 2}*C${i + 2}`, `=IF(SUM($D$2:$D$${end})=0,0,ROUND(D${i + 2}/SUM($D$2:$D$${end})*100,1))`])], total_columns: ["B", "D"] }];
    },
  }),
  T({
    key: "sales_comparison", category: "sales", kind: "sheet",
    name: { en: "Sales comparison", ar: "مقارنة مبيعات" }, about: { en: "Two periods side by side with the difference.", ar: "فترتان جنباً إلى جنب مع الفرق." },
    fields: [f("a", "First period", "الفترة الأولى", "text", { required: true }), f("b", "Second period", "الفترة الثانية", "text", { required: true }), f("rows", "Products", "المنتجات", "rows", { columns: [c("name", "Product", "المنتج"), c("a", "First period", "الفترة الأولى", true), c("b", "Second period", "الفترة الثانية", true)] })],
    sheets: (v) => [{ name: "Comparison", rows: [["Product", v.t("a"), v.t("b"), "Difference", "Change %"], ...pad(v.rows("rows"), 6).map((r, i) => [r.name ?? "", r.a ?? "", r.b ?? "", `=C${i + 2}-B${i + 2}`, `=IF(N(B${i + 2})=0,"",ROUND(D${i + 2}/B${i + 2}*100,1))`])], total_columns: ["B", "C", "D"] }],
  }),
  T({
    key: "customer_proposal", category: "sales", kind: "document", title: "Proposal",
    name: { en: "Customer proposal", ar: "عرض للعميل" }, about: { en: "A short sales proposal with options and benefits.", ar: "عرض بيعي مختصر مع الخيارات والفوائد." },
    fields: [f("client", "Customer", "العميل", "text", { required: true }), f("offer", "What we offer", "ما نقدمه", "long", { required: true }), lines("benefits", "Benefits", "الفوائد"), f("options", "Options", "الخيارات", "rows", { columns: [c("option", "Option", "الخيار"), c("includes", "Includes", "يشمل"), c("price", "Price", "السعر", true)] }), f("valid", "Valid until", "صالح حتى", "date"), f("contact", "Contact person", "الشخص المسؤول")],
    blocks: (v) => [p(`Prepared for **${v.t("client")}**`), h("Our offer"), p(v.t("offer")), h("What you gain"), list("bullets", v.t("benefits")), h("Options"), table(templateField("customer_proposal", "options"), v.rows("options")), { type: "note", text: `This offer is valid until ${v.t("valid")}.` }, h("Next step"), p(`To go ahead, contact ${v.t("contact")} at {{phone}} or {{email}}.`)],
  }),

  /* ------------------------------ Engineering ----------------------------- */
  T({
    key: "technical_report", category: "engineering", kind: "document", title: "Technical Report",
    name: { en: "Technical report", ar: "تقرير فني" }, about: { en: "Findings, analysis and recommendations.", ar: "النتائج والتحليل والتوصيات." },
    fields: [f("subject", "Subject", "الموضوع", "text", { required: true }), f("site", "Site or equipment", "الموقع أو المعدة"), date, f("engineer", "Engineer", "المهندس"), f("background", "Background", "الخلفية", "long"), lines("findings", "Findings", "النتائج", { required: true }), f("readings", "Measurements", "القياسات", "rows", { columns: [c("item", "Item", "البند"), c("reading", "Reading", "القراءة"), c("limit", "Limit", "الحد"), c("result", "Result", "النتيجة")] }), lines("recommendations", "Recommendations", "التوصيات")],
    blocks: (v) => [facts(["Subject", v.t("subject")], ["Site or equipment", v.t("site")], ["Date", v.t("date")], ["Engineer", v.t("engineer")]), h("Background"), p(v.t("background")), h("Findings"), list("numbered", v.t("findings")), h("Measurements"), table(templateField("technical_report", "readings"), v.rows("readings")), h("Recommendations"), list("numbered", v.t("recommendations")), sign("Prepared by", "Reviewed by")],
  }),
  T({
    key: "maintenance_report", category: "engineering", kind: "document", title: "Maintenance Report",
    name: { en: "Maintenance report", ar: "تقرير صيانة" }, about: { en: "Work done, parts used and what comes next.", ar: "الأعمال المنفذة والقطع المستخدمة وما يليها." },
    fields: [f("equipment", "Equipment", "المعدة", "text", { required: true }), f("tag", "Asset tag or serial number", "رقم الأصل أو التسلسلي"), f("location", "Location", "الموقع"), date, f("kind", "Type of maintenance", "نوع الصيانة"), f("technician", "Technician", "الفني"), f("fault", "Reported fault", "العطل المبلّغ عنه", "long"), lines("work", "Work carried out", "الأعمال المنفذة", { required: true }), f("parts", "Parts used", "القطع المستخدمة", "rows", { columns: [c("part", "Part", "القطعة"), c("number", "Part number", "رقم القطعة"), c("qty", "Quantity", "الكمية", true)] }), f("status", "Condition after work", "الحالة بعد العمل", "long"), f("next", "Next service due", "موعد الخدمة القادمة", "date")],
    blocks: (v) => [facts(["Equipment", v.t("equipment")], ["Asset tag / serial no.", v.t("tag")], ["Location", v.t("location")], ["Date", v.t("date")], ["Type", v.t("kind")], ["Technician", v.t("technician")]), h("Reported fault"), p(v.t("fault")), h("Work carried out"), list("numbered", v.t("work")), h("Parts used"), table(templateField("maintenance_report", "parts"), v.rows("parts")), h("Condition after work"), p(v.t("status")), p(`**Next service due:** ${v.t("next")}`), sign("Technician", "Customer")],
  }),
  T({
    key: "inspection_checklist", category: "engineering", kind: "document", title: "Inspection Checklist",
    name: { en: "Inspection checklist", ar: "قائمة فحص" }, about: { en: "Points to check with OK, not OK and remarks.", ar: "نقاط الفحص مع مقبول وغير مقبول وملاحظات." },
    fields: [f("subject", "What is inspected", "موضوع الفحص", "text", { required: true }), f("location", "Location", "الموقع"), date, f("inspector", "Inspector", "المفتش"), lines("points", "Points to check", "نقاط الفحص", { required: true })],
    blocks: (v) => [facts(["Inspection of", v.t("subject")], ["Location", v.t("location")], ["Date", v.t("date")], ["Inspector", v.t("inspector")]), { type: "table", rows: [["No.", "Point to check", "OK", "Not OK", "Remarks"], ...v.t("points").split("\n").map((x) => x.trim()).filter(Boolean).map((x, i) => [String(i + 1), x, "☐", "☐", ""])] }, h("Overall result", 2), p("☐ Passed     ☐ Passed with remarks     ☐ Failed"), sign("Inspector", "Supervisor")],
  }),
  T({
    key: "boq", category: "engineering", kind: "sheet",
    name: { en: "Bill of quantities (BOQ)", ar: "جدول كميات" }, about: { en: "Quantities and rates. Amounts and the total are formulas.", ar: "الكميات والأسعار. المبالغ والمجموع بالمعادلات." },
    fields: [f("rows", "Items", "البنود", "rows", { columns: [c("no", "Item no.", "رقم البند"), c("description", "Description", "الوصف"), c("unit", "Unit", "الوحدة"), c("qty", "Quantity", "الكمية", true), c("rate", "Rate", "السعر", true)] })],
    sheets: (v) => [{ name: "BOQ", rows: [["Item no.", "Description", "Unit", "Quantity", "Rate", "Amount"], ...pad(v.rows("rows"), 10).map((r, i) => [r.no || String(i + 1), r.description ?? "", r.unit ?? "", r.qty ?? "", r.rate ?? "", `=D${i + 2}*E${i + 2}`])], total_columns: ["F"] }],
  }),
  T({
    key: "material_submittal", category: "engineering", kind: "document", title: "Material Submittal",
    name: { en: "Material submittal", ar: "طلب اعتماد مواد" }, about: { en: "Submit a material for approval by the consultant.", ar: "تقديم مادة لاعتماد الاستشاري." },
    fields: [f("project", "Project", "المشروع", "text", { required: true }), number("Submittal number", "رقم الطلب"), date, f("consultant", "Consultant", "الاستشاري"), f("material", "Material", "المادة", "text", { required: true }), f("maker", "Manufacturer and country", "الشركة المصنعة والبلد"), f("spec", "Specification clause", "بند المواصفات"), f("location", "Where it is used", "مكان الاستخدام"), lines("attached", "Attached documents", "المرفقات")],
    blocks: (v) => [facts(["Project", v.t("project")], ["Submittal no.", v.t("number")], ["Date", v.t("date")], ["Consultant", v.t("consultant")], ["Contractor", "{{company}}"]), h("Material"), facts(["Material", v.t("material")], ["Manufacturer", v.t("maker")], ["Specification", v.t("spec")], ["Used in", v.t("location")]), h("Attached documents"), list("bullets", v.t("attached")), h("Consultant's review"), p("☐ Approved     ☐ Approved as noted     ☐ Revise and resubmit     ☐ Rejected"), { type: "table", rows: [["Comments"], [""], [""]] }, sign("Contractor", "Consultant")],
  }),
  T({
    key: "method_statement", category: "engineering", kind: "document", title: "Method Statement",
    name: { en: "Method statement", ar: "بيان طريقة العمل" }, about: { en: "How the work is done safely, step by step.", ar: "كيفية تنفيذ العمل بأمان خطوة بخطوة." },
    fields: [f("activity", "Activity", "النشاط", "text", { required: true }), f("project", "Project", "المشروع"), f("scope", "Scope", "النطاق", "long"), lines("people", "People and responsibilities", "الأشخاص والمسؤوليات"), lines("tools", "Tools and materials", "الأدوات والمواد"), lines("steps", "Work steps", "خطوات العمل", { required: true }), f("hazards", "Hazards", "المخاطر", "rows", { columns: [c("hazard", "Hazard", "الخطر"), c("risk", "Who is at risk", "من يتعرض"), c("control", "Control measure", "إجراء التحكم")] }), lines("ppe", "Protective equipment", "معدات الوقاية"), f("emergency", "Emergency arrangements", "إجراءات الطوارئ", "long")],
    blocks: (v) => [facts(["Activity", v.t("activity")], ["Project", v.t("project")], ["Contractor", "{{company}}"]), h("1. Scope"), p(v.t("scope")), h("2. People and responsibilities"), list("bullets", v.t("people")), h("3. Tools and materials"), list("bullets", v.t("tools")), h("4. Work steps"), list("numbered", v.t("steps")), h("5. Hazards and controls"), table(templateField("method_statement", "hazards"), v.rows("hazards")), h("6. Protective equipment"), list("bullets", v.t("ppe")), h("7. Emergency arrangements"), p(v.t("emergency")), sign("Prepared by", "Safety officer", "Approved by")],
  }),
  T({
    key: "equipment_inventory", category: "engineering", kind: "sheet",
    name: { en: "Equipment inventory", ar: "جرد المعدات" }, about: { en: "Equipment with location, condition and service dates.", ar: "المعدات مع الموقع والحالة ومواعيد الخدمة." },
    fields: [f("rows", "Equipment", "المعدات", "rows", { columns: [c("tag", "Asset tag", "رقم الأصل"), c("name", "Equipment", "المعدة"), c("maker", "Make and model", "الصانع والطراز"), c("serial", "Serial no.", "الرقم التسلسلي"), c("location", "Location", "الموقع"), c("qty", "Quantity", "الكمية", true), c("condition", "Condition", "الحالة"), c("service", "Next service", "الخدمة القادمة")] })],
    sheets: (v) => [{ name: "Equipment", rows: [["Asset tag", "Equipment", "Make and model", "Serial no.", "Location", "Quantity", "Condition", "Next service"], ...pad(v.rows("rows"), 10).map((r) => ["tag", "name", "maker", "serial", "location", "qty", "condition", "service"].map((k) => r[k] ?? ""))], total_columns: ["F"] }],
  }),

  /* ----------------------------------- HR ---------------------------------- */
  T({
    key: "employee_form", category: "hr", kind: "document", title: "Employee Information Form",
    name: { en: "Employee information form", ar: "نموذج بيانات موظف" }, about: { en: "A form to print or fill in on screen.", ar: "نموذج للطباعة أو التعبئة على الشاشة." },
    fields: [f("employee", "Employee name", "اسم الموظف"), f("job", "Job title", "المسمى الوظيفي"), f("department", "Department", "القسم"), f("joined", "Joining date", "تاريخ الالتحاق", "date")],
    blocks: (v) => {
      const line = "______________________";
      return [h("Personal details", 2), facts(["Full name", v.raw("employee") ?? line], ["Date of birth", line], ["Nationality", line], ["ID or passport number", line], ["ID expiry date", line], ["Marital status", line]), h("Contact", 2), facts(["Mobile", line], ["Email", line], ["Home address", line], ["Emergency contact", line]), h("Employment", 2), facts(["Job title", v.raw("job") ?? line], ["Department", v.raw("department") ?? line], ["Joining date", v.raw("joined") ?? line], ["Reports to", line]), h("Bank details", 2), facts(["Bank", line], ["IBAN", line]), sign("Employee", "HR")];
    },
  }),
  T({
    key: "employment_letter", category: "hr", kind: "document", title: "Employment Letter", legal: true,
    name: { en: "Employment letter", ar: "خطاب عرض عمل" }, about: { en: "A job offer with the main terms. Have it checked before you sign.", ar: "عرض وظيفي بالشروط الأساسية. يُنصح بمراجعته قبل التوقيع." },
    fields: [f("employee", "Employee name", "اسم الموظف", "text", { required: true }), date, f("job", "Job title", "المسمى الوظيفي", "text", { required: true }), f("start", "Start date", "تاريخ البدء", "date"), f("place", "Place of work", "مكان العمل"), f("salary", "Salary and allowances", "الراتب والبدلات", "rows", { columns: [c("item", "Item", "البند"), c("amount", "Amount per month", "المبلغ الشهري", true)] }), f("probation", "Probation period", "فترة التجربة"), f("hours", "Working hours", "ساعات العمل"), f("leave", "Annual leave", "الإجازة السنوية"), f("signatory", "Signed by (name and title)", "الموقّع (الاسم والمنصب)")],
    blocks: (v) => [p(`Date: ${v.t("date")}`), p(`Dear ${v.t("employee")},`), p(`We are pleased to offer you the position of **${v.t("job")}** at {{company}}, starting on ${v.t("start")}. The main terms are:`), facts(["Position", v.t("job")], ["Place of work", v.t("place")], ["Start date", v.t("start")], ["Probation", v.t("probation")], ["Working hours", v.t("hours")], ["Annual leave", v.t("leave")]), h("Salary and allowances", 2), table(templateField("employment_letter", "salary"), v.rows("salary")), p("The labour law that applies to your place of work applies to this employment. Please sign a copy of this letter to accept the offer."), sign(v.t("signatory"), v.t("employee"))],
  }),
  T({
    key: "leave_application", category: "hr", kind: "document", title: "Leave Application",
    name: { en: "Leave application", ar: "طلب إجازة" }, about: { en: "Request leave, with space for approval.", ar: "طلب إجازة مع مكان للاعتماد." },
    fields: [f("employee", "Employee name", "اسم الموظف", "text", { required: true }), f("department", "Department", "القسم"), f("kind", "Type of leave", "نوع الإجازة"), f("from", "From", "من", "date"), f("to", "To", "إلى", "date"), f("reason", "Reason", "السبب", "long"), f("cover", "Work covered by", "البديل أثناء الإجازة"), f("contact", "Contact during leave", "وسيلة التواصل أثناء الإجازة")],
    blocks: (v) => [facts(["Employee", v.t("employee")], ["Department", v.t("department")], ["Type of leave", v.t("kind")], ["From", v.t("from")], ["To", v.t("to")], ["Work covered by", v.t("cover")], ["Contact during leave", v.t("contact")]), h("Reason", 2), p(v.t("reason")), h("Decision", 2), p("☐ Approved     ☐ Not approved"), sign("Employee", "Manager", "HR")],
  }),
  T({
    key: "salary_certificate", category: "hr", kind: "document", title: "Salary Certificate",
    name: { en: "Salary certificate", ar: "شهادة راتب" }, about: { en: "Confirms employment and salary, for banks and authorities.", ar: "تؤكد العمل والراتب للبنوك والجهات الرسمية." },
    fields: [f("to", "Addressed to", "موجهة إلى"), f("employee", "Employee name", "اسم الموظف", "text", { required: true }), f("id_number", "ID or passport number", "رقم الهوية أو الجواز"), f("job", "Job title", "المسمى الوظيفي", "text", { required: true }), f("joined", "Employed since", "يعمل منذ", "date"), f("salary", "Salary", "الراتب", "rows", { required: true, columns: [c("item", "Item", "البند"), c("amount", "Amount per month", "المبلغ الشهري", true)] }), date, f("signatory", "Signed by (name and title)", "الموقّع (الاسم والمنصب)")],
    blocks: (v) => [p(`Date: ${v.t("date")}`), p(`To: ${v.raw("to") ?? "Whom it may concern"}`), p(`This is to certify that **${v.t("employee")}**, holder of ID or passport number ${v.t("id_number")}, has been employed by {{company}} since ${v.t("joined")} as **${v.t("job")}**. The current monthly salary is:`), table(templateField("salary_certificate", "salary"), v.rows("salary")), p("This certificate is issued at the employee's request, without any liability on the part of the company."), sign(v.t("signatory"))],
  }),
  T({
    key: "attendance_report", category: "hr", kind: "sheet",
    name: { en: "Attendance report", ar: "تقرير حضور" }, about: { en: "Days present, absent and on leave, with the attendance rate.", ar: "أيام الحضور والغياب والإجازة مع نسبة الحضور." },
    fields: [f("rows", "Employees", "الموظفون", "rows", { columns: [c("name", "Employee", "الموظف"), c("days", "Working days", "أيام العمل", true), c("present", "Present", "حضور", true), c("leave", "On leave", "إجازة", true), c("late", "Late arrivals", "تأخير", true)] })],
    sheets: (v) => [{ name: "Attendance", rows: [["Employee", "Working days", "Present", "On leave", "Absent", "Late arrivals", "Attendance %"], ...pad(v.rows("rows"), 8).map((r, i) => [r.name ?? "", r.days ?? "", r.present ?? "", r.leave ?? "", `=B${i + 2}-C${i + 2}-D${i + 2}`, r.late ?? "", `=IF(N(B${i + 2})=0,"",ROUND(C${i + 2}/B${i + 2}*100,1))`])], total_columns: ["B", "C", "D", "E", "F"] }],
  }),
];

function pad(rows: Record<string, string>[], blank: number): Record<string, string>[] {
  return rows.length ? rows : Array.from({ length: blank }, () => ({}));
}
function templateField(key: string, name: string): Field {
  return TEMPLATES.find((t) => t.key === key)!.fields.find((x) => x.name === name)!;
}
export const templateByKey = (key: string) => TEMPLATES.find((t) => t.key === key);

const clean = (v: unknown, max = 6000) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");

/** The form's answers as one engine step. Unknown fields are dropped. Nothing is filled in that the person did not give. */
export function templateStep(t: Template, values: Record<string, unknown>, lang: "en" | "ar", brand: { currency?: string; vatRate?: number } = {}): Step {
  const field = (n: string) => t.fields.find((x) => x.name === n);
  const v: V = {
    raw: (n) => clean(values[n]) || null,
    t: (n) => clean(values[n]) || `[${field(n)?.label.en ?? n}]`,
    rows: (n) => {
      const cols = field(n)?.columns ?? [];
      const list = Array.isArray(values[n]) ? (values[n] as unknown[]) : [];
      return list.slice(0, 500).map((r) => Object.fromEntries(cols.map((x) => {
        // Typed text is never a formula.
        const s = clean((r as Record<string, unknown>)?.[x.key], 1000).replace(/^=+/, "");
        return [x.key, x.numeric ? plainNumber(s) : s];
      }))).filter((r) => Object.values(r).some(Boolean));
    },
  };
  const name = [t.finance && lang === "ar" ? t.name.ar : t.name.en, v.raw("customer_name") ?? v.raw("client") ?? v.raw("employee") ?? v.raw("project") ?? v.raw("equipment") ?? v.raw("subject")].filter(Boolean).join(" - ").slice(0, 120);
  if (t.kind === "finance") {
    const args: Record<string, unknown> = {
      new_file: "n1", name, kind: t.finance, language: lang, currency: v.raw("currency") ?? brand.currency ?? null,
      customer: { name: v.raw("customer_name"), address: v.raw("customer_address"), phone: v.raw("customer_phone"), tax_number: v.raw("customer_tax") },
      items: v.rows("items").filter((i) => i.description).map((i) => ({ description: i.description, unit: i.unit || null, quantity: i.quantity ?? "", unit_price: t.finance === "delivery_note" ? "0" : i.unit_price ?? "" })),
      vat_rate: field("vat_rate") ? plainNumber(v.raw("vat_rate") ?? "") || null : null, discount_percent: plainNumber(v.raw("discount_percent") ?? "") || null,
    };
    for (const k of ["number", "date", "due_date", "valid_until", "reference", "notes", "terms"]) args[k] = v.raw(k);
    return { op: "create_invoice", args };
  }
  if (t.kind === "sheet") return { op: "create_workbook", args: { new_file: "n1", name, sheets: t.sheets!(v) } };
  return { op: "create_document", args: { new_file: "n1", name, title: t.title ?? "", blocks: t.blocks!(v), orientation: t.landscape ? "landscape" : "portrait" } };
}

/** Accepts 1,250.50 and Arabic digits. Anything that is not a number stays as typed, so the engine can refuse it. */
export function plainNumber(s: string) {
  const west = s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/[٬,\s]/g, "");
  return /^-?\d+(\.\d+)?$/.test(west) ? west : s;
}

/** What is still missing before the document can be made. */
export function missingFields(t: Template, values: Record<string, unknown>) {
  return t.fields.filter((x) => x.required && (x.type === "rows" ? !(Array.isArray(values[x.name]) && (values[x.name] as Record<string, string>[]).some((r) => Object.values(r).some((c) => String(c ?? "").trim()))) : !clean(values[x.name]))).map((x) => x.name);
}
