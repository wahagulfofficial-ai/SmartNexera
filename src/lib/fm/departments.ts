/** The seven technical departments and the other fixed lists of the facility module. */
import type { Localized } from "@/lib/i18n/config";
import type { BuiltInJobRole } from "@/lib/workspace/role-packs";

export const DEPARTMENTS = ["electrical", "mechanical", "hvac", "bms", "instrumentation", "plumbing", "civil"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export function isDepartment(v: unknown): v is Department {
  return typeof v === "string" && (DEPARTMENTS as readonly string[]).includes(v);
}

type DepartmentPack = {
  label: Localized<string>;
  /** What the assistant knows how to work on. English, used in the system prompt. */
  expertise: string;
  summary: Localized<string>;
  starters: Localized<string[]>;
  /** Extra rule for this department in the system prompt. */
  limit?: string;
  role: BuiltInJobRole;
};

export const DEPARTMENT_PACKS: Record<Department, DepartmentPack> = {
  electrical: {
    label: { en: "Electrical", ar: "الكهرباء" },
    expertise:
      "transformers, LV and MV equipment, distribution boards, generators, UPS and batteries, panel faults, cables and drawings, power quality, thermography, electrical PPM and inspections",
    summary: {
      en: "Transformers, LV/MV, distribution boards, generators, UPS, power quality",
      ar: "المحولات، الجهد المنخفض والمتوسط، لوحات التوزيع، المولدات، UPS، جودة الطاقة",
    },
    starters: {
      en: ["Create an electrical inspection checklist", "Summarize the electrical contractor reports", "Prepare an electrical maintenance report"],
      ar: ["أنشئ قائمة فحص كهربائية", "لخّص تقارير مقاول الكهرباء", "جهّز تقرير صيانة كهربائية"],
    },
    limit: "Never give steps for live electrical work; isolation, permits and switching belong to an authorized person.",
    role: "electrical_engineer",
  },
  mechanical: {
    label: { en: "Mechanical", ar: "الميكانيكا" },
    expertise:
      "pumps, motors, rotating equipment, bearings and vibration reports, breakdown analysis, equipment performance, mechanical PPM and corrective maintenance",
    summary: { en: "Pumps, motors, rotating equipment, vibration and breakdowns", ar: "المضخات، المحركات، المعدات الدوارة، الاهتزاز والأعطال" },
    starters: {
      en: ["Create a pump inspection checklist", "Which mechanical equipment fails repeatedly?", "Prepare a mechanical maintenance report"],
      ar: ["أنشئ قائمة فحص لمضخة", "ما المعدات الميكانيكية التي تتكرر أعطالها؟", "جهّز تقرير صيانة ميكانيكية"],
    },
    role: "mechanical_engineer",
  },
  hvac: {
    label: { en: "HVAC", ar: "التكييف والتبريد" },
    expertise:
      "chillers, AHUs, FCUs, cooling towers, chilled water pumps, temperature and pressure readings, refrigeration, filters, energy efficiency, HVAC faults and downtime",
    summary: { en: "Chillers, AHU, FCU, cooling towers, readings and efficiency", ar: "المبردات، وحدات المناولة، أبراج التبريد، القراءات والكفاءة" },
    starters: {
      en: ["Create a chiller inspection checklist", "Prepare this month's HVAC maintenance report", "Compare chiller readings with our approved limits"],
      ar: ["أنشئ قائمة فحص لمبرد", "جهّز تقرير صيانة التكييف لهذا الشهر", "قارن قراءات المبرد بالحدود المعتمدة لدينا"],
    },
    limit: "Compare readings only with manufacturer or approved limits found in the equipment register or company documents; if there are none, ask for them.",
    role: "hvac_engineer",
  },
  bms: {
    label: { en: "BMS & Automation", ar: "أنظمة المباني والأتمتة" },
    expertise:
      "BMS and IBMS reports, alarms and recurring alarms, trend data, sensors, control sequences, HVAC automation and automation maintenance reports",
    summary: { en: "Alarms, trends, sensors, control sequences (read-only advice)", ar: "الإنذارات، الاتجاهات، الحساسات، تسلسلات التحكم (استشارة فقط)" },
    starters: {
      en: ["Explain our latest BMS alarm report", "Which alarms keep coming back?", "Create a BMS inspection checklist"],
      ar: ["اشرح أحدث تقرير إنذارات لنظام المبنى", "ما الإنذارات المتكررة؟", "أنشئ قائمة فحص لنظام إدارة المبنى"],
    },
    limit: "Advice only: you have no connection to any BMS or PLC. Never advise disabling alarms, interlocks or safety devices.",
    role: "bms_engineer",
  },
  instrumentation: {
    label: { en: "Instrumentation", ar: "أجهزة القياس" },
    expertise:
      "sensors, transmitters, control valves, calibration reports and due dates, loop drawings, control diagrams and instrument faults",
    summary: { en: "Sensors, transmitters, calibration, control valves, loops", ar: "الحساسات، أجهزة الإرسال، المعايرة، صمامات التحكم" },
    starters: {
      en: ["Which calibrations are due?", "Review our calibration report", "Create a transmitter inspection checklist"],
      ar: ["ما المعايرات المستحقة؟", "راجع تقرير المعايرة لدينا", "أنشئ قائمة فحص لجهاز إرسال"],
    },
    role: "instrumentation_engineer",
  },
  plumbing: {
    label: { en: "Plumbing & Water", ar: "السباكة والمياه" },
    expertise:
      "domestic water, water pumps, tanks, drainage and sewage, leakage, pressure readings, water consumption, water treatment and plumbing PPM",
    summary: { en: "Water systems, tanks, drainage, leakage, consumption", ar: "أنظمة المياه، الخزانات، الصرف، التسرب، الاستهلاك" },
    starters: {
      en: ["Create a water tank inspection checklist", "Analyse our water consumption report", "Prepare a plumbing maintenance report"],
      ar: ["أنشئ قائمة فحص لخزان مياه", "حلّل تقرير استهلاك المياه", "جهّز تقرير صيانة السباكة"],
    },
    role: "plumbing_engineer",
  },
  civil: {
    label: { en: "Civil & Building", ar: "الأعمال المدنية والمباني" },
    expertise:
      "building inspections, structural observations, walls, ceilings, flooring, roofing, painting, waterproofing and building defects",
    summary: { en: "Inspections, defects, finishes, roofing, waterproofing", ar: "الفحوصات، العيوب، التشطيبات، الأسطح، العزل المائي" },
    starters: {
      en: ["Create a building inspection checklist", "List open civil defects", "Prepare a civil maintenance report"],
      ar: ["أنشئ قائمة فحص لمبنى", "اعرض العيوب المدنية المفتوحة", "جهّز تقرير صيانة مدنية"],
    },
    limit: "Record structural observations only. Never state that a structure is safe or present your text as a certified engineering inspection.",
    role: "civil_engineer",
  },
};

export function departmentLabel(d: string | null | undefined, locale: "en" | "ar"): string {
  if (!isDepartment(d)) return locale === "ar" ? "عام" : "General";
  return DEPARTMENT_PACKS[d].label[locale] ?? DEPARTMENT_PACKS[d].label.en;
}

export const DOC_TYPES = [
  "contractor_report", "ppm_schedule", "cm_report", "bms_report", "inspection_report", "manual", "specification", "standard",
  "sop", "method_statement", "risk_assessment", "drawing", "boq", "contract", "evidence", "other",
] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const DOC_TYPE_LABELS: Record<DocType, { en: string; ar: string }> = {
  contractor_report: { en: "Contractor report", ar: "تقرير مقاول" },
  ppm_schedule: { en: "PPM schedule", ar: "جدول صيانة وقائية" },
  cm_report: { en: "Corrective maintenance report", ar: "تقرير صيانة تصحيحية" },
  bms_report: { en: "BMS report", ar: "تقرير نظام المبنى" },
  inspection_report: { en: "Inspection report", ar: "تقرير فحص" },
  manual: { en: "Manufacturer / O&M manual", ar: "دليل المصنّع / التشغيل" },
  specification: { en: "Technical specification", ar: "مواصفة فنية" },
  standard: { en: "Standard", ar: "معيار" },
  sop: { en: "Company SOP", ar: "إجراء عمل للشركة" },
  method_statement: { en: "Method statement", ar: "بيان طريقة العمل" },
  risk_assessment: { en: "Risk assessment", ar: "تقييم مخاطر" },
  drawing: { en: "Drawing", ar: "مخطط" },
  boq: { en: "BOQ", ar: "جدول كميات" },
  contract: { en: "Contract", ar: "عقد" },
  evidence: { en: "Job evidence", ar: "إثبات إنجاز" },
  other: { en: "Other", ar: "أخرى" },
};

export const PRIORITIES = ["low", "normal", "high", "critical"] as const;
export const WORK_STATUSES = ["open", "in_progress", "completed", "cancelled"] as const;
export const OBSERVATION_STATUSES = ["open", "in_progress", "closed"] as const;
