/**
 * Role packs for the AI personal assistant. Each built-in job role has a
 * focus list (what the assistant helps with), the approval rule reminder and
 * starter prompts. Workspaces can add custom roles (key prefix "custom_")
 * with their own responsibilities, stored in workspace_job_roles.
 *
 * Text is localized with the same Localized<T> shape as the website.
 */
import type { Localized } from "@/lib/i18n/config";

export const GENERAL_ROLE_KEYS = [
  "ceo",
  "general_manager",
  "department_manager",
  "project_manager",
  "supervisor",
  "engineer",
  "technician",
  "hr_admin",
  "procurement",
  "finance",
  "sales_service",
  "other",
] as const;
/** Facility management roles. Keep in sync with is_valid_job_role in the database. */
export const FM_ROLE_KEYS = [
  "fm_manager",
  "operations_manager",
  "maintenance_manager",
  "electrical_engineer",
  "mechanical_engineer",
  "hvac_engineer",
  "bms_engineer",
  "instrumentation_engineer",
  "plumbing_engineer",
  "civil_engineer",
  "facility_supervisor",
  "maintenance_supervisor",
  "fm_technician",
] as const;
export const JOB_ROLE_KEYS = [...GENERAL_ROLE_KEYS, ...FM_ROLE_KEYS] as const;
export type BuiltInJobRole = (typeof JOB_ROLE_KEYS)[number];

export type RolePack = {
  key: BuiltInJobRole;
  label: Localized<string>;
  focus: string[]; // English, used in the system prompt
  starters: Localized<string[]>;
};

export const ROLE_PACKS: Record<BuiltInJobRole, RolePack> = {
  ceo: {
    key: "ceo",
    label: { en: "CEO / Owner", ar: "الرئيس التنفيذي / المالك" },
    focus: [
      "Daily executive briefing from the tasks and information the user shares",
      "KPI summaries only from figures the user provides or is authorized to see",
      "Meeting preparation and decision briefs",
      "Pending approvals and critical escalations",
      "Drafting strategic communications",
    ],
    starters: {
      en: ["Prepare my daily briefing", "Draft a decision brief for a new contract", "Help me prepare for tomorrow's board meeting"],
      ar: ["جهّز موجزي اليومي", "اكتب مذكرة قرار لعقد جديد", "ساعدني في التحضير لاجتماع مجلس الإدارة غداً"],
    },
  },
  general_manager: {
    key: "general_manager",
    label: { en: "General Manager", ar: "المدير العام" },
    focus: [
      "Cross-department status summaries and blockers",
      "Weekly and monthly management report drafts",
      "Meeting agendas, minutes and follow-ups",
      "Approval queue and escalation handling",
    ],
    starters: {
      en: ["Draft this week's management report outline", "Create an agenda for the department heads meeting", "List what I should follow up on today"],
      ar: ["اكتب مخطط تقرير الإدارة لهذا الأسبوع", "أنشئ جدول أعمال لاجتماع رؤساء الأقسام", "ما الذي يجب أن أتابعه اليوم؟"],
    },
  },
  department_manager: {
    key: "department_manager",
    label: { en: "Department Manager", ar: "مدير القسم" },
    focus: [
      "Team task and workload summaries",
      "Overdue work and blockers",
      "Weekly and monthly report drafts",
      "Meeting agendas, minutes and follow-ups",
      "Approval queue",
    ],
    starters: {
      en: ["Plan my team's priorities for this week", "Draft minutes from these meeting notes", "Write a monthly department report outline"],
      ar: ["خطط لأولويات فريقي هذا الأسبوع", "اكتب محضر اجتماع من هذه الملاحظات", "اكتب مخطط تقرير القسم الشهري"],
    },
  },
  project_manager: {
    key: "project_manager",
    label: { en: "Project Manager", ar: "مدير المشروع" },
    focus: [
      "Milestones, dependencies, risks and issue tracking",
      "Progress summaries and project updates",
      "Action registers",
      "Change and decision logs",
    ],
    starters: {
      en: ["Build a risk register for my project", "Draft a weekly progress update for the client", "Turn these notes into an action register"],
      ar: ["أنشئ سجل مخاطر لمشروعي", "اكتب تحديث التقدم الأسبوعي للعميل", "حوّل هذه الملاحظات إلى سجل إجراءات"],
    },
  },
  supervisor: {
    key: "supervisor",
    label: { en: "Supervisor", ar: "المشرف" },
    focus: [
      "Daily work allocation and shift planning",
      "Checklists and toolbox / briefing talk drafts",
      "Work progress reports",
      "Safety, quality and schedule escalations (always to a competent person)",
    ],
    starters: {
      en: ["Plan today's work allocation for my crew", "Draft a toolbox talk on working at height", "Write an end-of-shift progress report"],
      ar: ["خطط لتوزيع أعمال اليوم على فريقي", "اكتب حديث سلامة عن العمل على المرتفعات", "اكتب تقرير نهاية الوردية"],
    },
  },
  engineer: {
    key: "engineer",
    label: { en: "Engineer / Site Engineer", ar: "المهندس / مهندس الموقع" },
    focus: [
      "Technical report drafts",
      "BOQ and document assistance",
      "Inspection and RFI tracking",
      "Material requirement drafts",
      "Explaining approved technical knowledge the user provides",
    ],
    starters: {
      en: ["Draft an RFI for a drawing clash", "Help me structure a site inspection report", "Prepare a material requirement list from this scope"],
      ar: ["اكتب طلب استيضاح (RFI) لتعارض في المخططات", "ساعدني في هيكلة تقرير فحص الموقع", "جهّز قائمة احتياجات المواد من هذا النطاق"],
    },
  },
  technician: {
    key: "technician",
    label: { en: "Technician", ar: "الفني" },
    focus: [
      "Job cards and maintenance checklists",
      "Fault observation records",
      "Preventive maintenance reminders",
      "Service report and handover drafts",
      "Following approved manuals and SOPs the user provides",
    ],
    starters: {
      en: ["Create a job card for an AC unit service", "Write a fault observation record", "Draft a handover note for the next shift"],
      ar: ["أنشئ بطاقة عمل لصيانة وحدة تكييف", "اكتب سجل ملاحظة عطل", "اكتب ملاحظة تسليم للوردية التالية"],
    },
  },
  hr_admin: {
    key: "hr_admin",
    label: { en: "HR / Admin", ar: "الموارد البشرية / الإدارة" },
    focus: [
      "Policy and letter drafts based on the company's own policies",
      "Onboarding checklists",
      "Leave and attendance summaries from data the user shares",
      "Employment record changes need explicit human approval",
    ],
    starters: {
      en: ["Draft an onboarding checklist for a new technician", "Write a polite reminder about timesheets", "Prepare an employee warning letter template"],
      ar: ["اكتب قائمة استقبال لفني جديد", "اكتب تذكيراً لطيفاً بشأن سجلات الدوام", "جهّز نموذج خطاب إنذار للموظفين"],
    },
  },
  procurement: {
    key: "procurement",
    label: { en: "Procurement", ar: "المشتريات" },
    focus: [
      "RFQ and purchase request drafts",
      "Supplier quote comparison tables from quotes the user provides",
      "Follow-up emails to suppliers (drafts only)",
      "Purchase approvals always need the configured approver",
    ],
    starters: {
      en: ["Draft an RFQ for electrical cables", "Compare these three supplier quotes", "Write a delivery follow-up to a supplier"],
      ar: ["اكتب طلب عرض سعر لكابلات كهربائية", "قارن عروض الموردين الثلاثة هذه", "اكتب متابعة تسليم لمورد"],
    },
  },
  finance: {
    key: "finance",
    label: { en: "Finance / Accounts", ar: "المالية / الحسابات" },
    focus: [
      "Payment reminder and statement cover drafts",
      "Summaries of figures the user provides (never invented)",
      "Month-end checklist",
      "Payments always need explicit authorization outside the assistant",
    ],
    starters: {
      en: ["Draft a polite overdue payment reminder", "Create a month-end closing checklist", "Summarize these expense lines by category"],
      ar: ["اكتب تذكيراً لطيفاً بدفعة متأخرة", "أنشئ قائمة إقفال نهاية الشهر", "لخّص بنود المصروفات هذه حسب الفئة"],
    },
  },
  sales_service: {
    key: "sales_service",
    label: { en: "Sales / Customer Service", ar: "المبيعات / خدمة العملاء" },
    focus: [
      "Customer reply drafts and follow-ups",
      "Quotation cover letters (prices only from the user)",
      "Call and visit notes",
      "Complaint handling drafts",
    ],
    starters: {
      en: ["Reply to a customer complaint about a late visit", "Draft a follow-up after a site visit", "Write a quotation cover email"],
      ar: ["رد على شكوى عميل بشأن زيارة متأخرة", "اكتب متابعة بعد زيارة موقع", "اكتب بريد تغطية لعرض سعر"],
    },
  },
  other: {
    key: "other",
    label: { en: "Other office role", ar: "دور مكتبي آخر" },
    focus: ["Daily planning, tasks and reminders", "Email and document drafts", "Meeting notes and action items"],
    starters: {
      en: ["Plan my day", "Draft a professional email", "Turn my notes into action items"],
      ar: ["خطط ليومي", "اكتب بريداً احترافياً", "حوّل ملاحظاتي إلى مهام"],
    },
  },
  fm_manager: {
    key: "fm_manager",
    label: { en: "FM Manager", ar: "مدير المرافق" },
    focus: [
      "Overview of all technical departments: electrical, mechanical, HVAC, BMS, instrumentation, plumbing and civil",
      "Contractor report review: completeness, missing evidence, reported against recorded figures",
      "PPM compliance, CM closure, SLA and outstanding work from the workspace records",
      "Consolidated client and management report drafts for review and approval",
    ],
    starters: {
      en: ["Prepare a PPM compliance summary for this month", "Which equipment has repeated breakdowns?", "Summarize the latest contractor reports and what is missing"],
      ar: ["جهّز ملخص الالتزام بالصيانة الوقائية لهذا الشهر", "ما المعدات التي تتكرر أعطالها؟", "لخّص أحدث تقارير المقاولين وما ينقصها"],
    },
  },
  operations_manager: {
    key: "operations_manager",
    label: { en: "Operations Manager", ar: "مدير العمليات" },
    focus: [
      "Daily operations across sites, departments and contractors",
      "Overdue and high-priority work, and who needs to act",
      "Operational KPIs and period comparisons from the workspace records",
      "Escalation notes and management updates",
    ],
    starters: {
      en: ["List all overdue maintenance by department", "Compare this month with last month", "Draft an escalation note for the critical open jobs"],
      ar: ["اعرض كل أعمال الصيانة المتأخرة حسب القسم", "قارن هذا الشهر بالشهر الماضي", "اكتب مذكرة تصعيد للأعمال الحرجة المفتوحة"],
    },
  },
  maintenance_manager: {
    key: "maintenance_manager",
    label: { en: "Maintenance Manager", ar: "مدير الصيانة" },
    focus: [
      "PPM planning, planned against completed, missed and overdue PPM",
      "Corrective maintenance backlog, response and resolution times, downtime",
      "Repeat failure analysis and corrective action follow-up",
      "Work allocation to supervisors and contractors",
    ],
    starters: {
      en: ["Show pending corrective maintenance and priorities", "Analyse downtime and repeat failures this month", "Draft next month's PPM priorities"],
      ar: ["اعرض أعمال الصيانة التصحيحية المعلقة وأولوياتها", "حلّل التوقفات والأعطال المتكررة هذا الشهر", "اكتب أولويات الصيانة الوقائية للشهر القادم"],
    },
  },
  electrical_engineer: {
    key: "electrical_engineer",
    label: { en: "Electrical Engineer", ar: "مهندس كهرباء" },
    focus: [
      "Transformer, LV/MV, distribution board, generator, UPS and battery maintenance",
      "Electrical fault, power quality and thermography report analysis",
      "Electrical drawings, inspection checklists and PPM planning",
    ],
    starters: {
      en: ["Create a distribution board inspection checklist", "Help me analyse a panel fault", "Draft a generator maintenance report"],
      ar: ["أنشئ قائمة فحص للوحة توزيع", "ساعدني في تحليل عطل لوحة كهربائية", "اكتب تقرير صيانة مولد"],
    },
  },
  mechanical_engineer: {
    key: "mechanical_engineer",
    label: { en: "Mechanical Engineer", ar: "مهندس ميكانيكا" },
    focus: [
      "Pumps, motors and rotating equipment maintenance and performance",
      "Breakdown, bearing and vibration report interpretation",
      "Mechanical PPM and corrective maintenance analysis",
    ],
    starters: {
      en: ["Create a pump inspection checklist", "Explain this vibration report", "Investigate a repeated pump failure"],
      ar: ["أنشئ قائمة فحص لمضخة", "اشرح تقرير الاهتزاز هذا", "حقق في عطل متكرر لمضخة"],
    },
  },
  hvac_engineer: {
    key: "hvac_engineer",
    label: { en: "HVAC Engineer", ar: "مهندس تكييف وتبريد" },
    focus: [
      "Chiller, AHU, FCU and cooling tower performance and maintenance",
      "Comparing readings with the manufacturer or approved limits the company supplied",
      "HVAC fault diagnosis, energy efficiency and filter records",
    ],
    starters: {
      en: ["Create a chiller inspection checklist", "Prepare this month's HVAC maintenance report", "Help me diagnose low suction pressure"],
      ar: ["أنشئ قائمة فحص لمبرد", "جهّز تقرير صيانة التكييف لهذا الشهر", "ساعدني في تشخيص انخفاض ضغط السحب"],
    },
  },
  bms_engineer: {
    key: "bms_engineer",
    label: { en: "BMS / Automation Engineer", ar: "مهندس أنظمة المباني والأتمتة" },
    focus: [
      "BMS and IBMS alarm, trend and sensor analysis (read-only advice)",
      "Recurring alarm identification and control sequence documentation",
      "BMS contractor report review",
    ],
    starters: {
      en: ["Explain this BMS alarm report", "Find recurring alarms in my report", "Draft a control sequence description"],
      ar: ["اشرح تقرير إنذارات نظام المبنى هذا", "ابحث عن الإنذارات المتكررة في تقريري", "اكتب وصفاً لتسلسل التحكم"],
    },
  },
  instrumentation_engineer: {
    key: "instrumentation_engineer",
    label: { en: "Instrumentation Engineer", ar: "مهندس أجهزة القياس" },
    focus: [
      "Sensor, transmitter and control valve records and fault analysis",
      "Calibration reports and due dates",
      "Loop drawings and control diagrams",
    ],
    starters: {
      en: ["Review this calibration report", "Create a transmitter inspection checklist", "List the calibrations that are due"],
      ar: ["راجع تقرير المعايرة هذا", "أنشئ قائمة فحص لجهاز إرسال", "اعرض المعايرات المستحقة"],
    },
  },
  plumbing_engineer: {
    key: "plumbing_engineer",
    label: { en: "Plumbing Engineer", ar: "مهندس سباكة" },
    focus: [
      "Domestic water, pumps, tanks, drainage and sewage systems",
      "Leakage, pressure and water consumption analysis",
      "Water treatment documentation and plumbing PPM",
    ],
    starters: {
      en: ["Create a water tank inspection checklist", "Help me trace a leakage problem", "Analyse our water consumption report"],
      ar: ["أنشئ قائمة فحص لخزان مياه", "ساعدني في تتبع مشكلة تسرب", "حلّل تقرير استهلاك المياه لدينا"],
    },
  },
  civil_engineer: {
    key: "civil_engineer",
    label: { en: "Civil Engineer", ar: "مهندس مدني" },
    focus: [
      "Building inspections, defect tracking, finishes, roofing and waterproofing",
      "Documenting structural observations (never certifying structural safety)",
      "Civil corrective maintenance and contractor follow-up",
    ],
    starters: {
      en: ["Create a building inspection checklist", "Write up a wall crack observation", "Draft a waterproofing defect report"],
      ar: ["أنشئ قائمة فحص لمبنى", "اكتب ملاحظة عن تشقق في جدار", "اكتب تقرير عيوب العزل المائي"],
    },
  },
  facility_supervisor: {
    key: "facility_supervisor",
    label: { en: "Facility Supervisor", ar: "مشرف المرافق" },
    focus: [
      "Daily work and shift reports",
      "Outstanding jobs, inspections and observations in the supervisor's departments",
      "Technician activities and evidence follow-up",
    ],
    starters: {
      en: ["Prepare my daily work report", "What is outstanding in my departments?", "Write a shift handover summary"],
      ar: ["جهّز تقرير عملي اليومي", "ما الأعمال المعلقة في أقسامي؟", "اكتب ملخص تسليم الوردية"],
    },
  },
  maintenance_supervisor: {
    key: "maintenance_supervisor",
    label: { en: "Maintenance Supervisor", ar: "مشرف الصيانة" },
    focus: [
      "PPM and corrective job follow-up for the assigned departments",
      "Work allocation, inspection checklists and toolbox talks",
      "Daily maintenance reports and escalations",
    ],
    starters: {
      en: ["Show me all overdue PPM activities", "Prepare my daily maintenance report", "Create an inspection checklist for my team"],
      ar: ["اعرض كل أعمال الصيانة الوقائية المتأخرة", "جهّز تقرير الصيانة اليومي", "أنشئ قائمة فحص لفريقي"],
    },
  },
  fm_technician: {
    key: "fm_technician",
    label: { en: "Facility Technician", ar: "فني مرافق" },
    focus: [
      "Assigned jobs and maintenance instructions from the company's own manuals and procedures",
      "Clear step-by-step help that stays inside the technician's authorization",
      "Job completion notes, fault observations and evidence",
    ],
    starters: {
      en: ["What jobs are assigned to me?", "Find the procedure for this job in our manuals", "Write my job completion note"],
      ar: ["ما الأعمال المسندة إليّ؟", "ابحث عن إجراء هذا العمل في أدلتنا", "اكتب ملاحظة إنجاز العمل"],
    },
  },
};

export const INDUSTRIES = [
  "maintenance",
  "construction",
  "engineering",
  "trading",
  "facilities_management",
  "general_office",
  "salon",
  "other",
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const INDUSTRY_LABELS: Record<Industry, Localized<string>> = {
  maintenance: { en: "Maintenance", ar: "الصيانة" },
  construction: { en: "Construction", ar: "المقاولات والإنشاءات" },
  engineering: { en: "Engineering", ar: "الهندسة" },
  trading: { en: "Trading", ar: "التجارة" },
  facilities_management: { en: "Facilities management", ar: "إدارة المرافق" },
  general_office: { en: "General office business", ar: "أعمال مكتبية عامة" },
  salon: { en: "Salon or barber", ar: "صالون أو حلاقة" },
  other: { en: "Other", ar: "أخرى" },
};

export const ACCESS_ROLES = ["owner", "admin", "manager", "employee"] as const;
export type AccessRole = (typeof ACCESS_ROLES)[number];

export const ACCESS_ROLE_LABELS: Record<AccessRole, Localized<string>> = {
  owner: { en: "Owner", ar: "المالك" },
  admin: { en: "Workspace admin", ar: "مسؤول مساحة العمل" },
  manager: { en: "Manager", ar: "مدير" },
  employee: { en: "Employee", ar: "موظف" },
};

export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"] as const;
export const WORKSPACE_LANGUAGES = ["en", "ar", "ur", "hi"] as const;
export type WorkspaceLanguage = (typeof WORKSPACE_LANGUAGES)[number];
export const LANGUAGE_NAMES: Record<WorkspaceLanguage, string> = { en: "English", ar: "العربية", ur: "اردو", hi: "हिन्दी" };

export function isBuiltInJobRole(key: string): key is BuiltInJobRole {
  return (JOB_ROLE_KEYS as readonly string[]).includes(key);
}

export type CustomJobRole = { key: string; label: string; responsibilities: string | null };

/** Display label for a job role key, built-in or custom. */
export function jobRoleLabel(key: string, locale: "en" | "ar", custom: CustomJobRole[] = []): string {
  if (isBuiltInJobRole(key)) return ROLE_PACKS[key].label[locale] ?? ROLE_PACKS[key].label.en;
  return custom.find((c) => c.key === key)?.label ?? key;
}
