/**
 * Reads a maintenance list (Excel or CSV) into work orders. Columns are found
 * by their heading, in English or Arabic, in any order. Rows that cannot be
 * read are reported with the reason instead of being guessed.
 */
import { DEPARTMENTS, type Department } from "./departments";
import { zonedLocalToUtc } from "@/lib/workspace/time";

export type ImportRow = {
  kind: "ppm" | "cm";
  reference: string | null;
  title: string;
  department: Department | null;
  equipmentTag: string | null;
  contractor: string | null;
  location: string | null;
  priority: "low" | "normal" | "high" | "critical";
  status: "open" | "in_progress" | "completed" | "cancelled";
  plannedDate: string | null;
  reportedAt: string | null;
  respondedAt: string | null;
  completedAt: string | null;
  downtimeHours: number | null;
  slaHours: number | null;
  findings: string | null;
};
export type ImportProblem = { row: number; reason: "no_title" | "no_kind" | "bad_date" | "bad_status" | "bad_department" | "bad_number" | "date_order"; value: string };
export type ImportResult = { rows: ImportRow[]; problems: ImportProblem[]; missing: string[] };

type Column =
  | "kind" | "reference" | "title" | "department" | "equipment" | "contractor" | "location" | "priority" | "status"
  | "planned" | "reported" | "responded" | "completed" | "downtime" | "sla" | "findings";

const HEADINGS: Record<Column, string[]> = {
  kind: ["type", "kind", "maintenance type", "work type", "ppm/cm", "النوع"],
  reference: ["reference", "ref", "ref no", "wo", "wo no", "wo number", "work order", "work order no", "work order number", "ticket", "ticket no", "job no", "المرجع", "رقم أمر العمل"],
  title: ["title", "description", "task", "activity", "job description", "work description", "complaint", "الوصف", "العنوان"],
  department: ["department", "discipline", "system", "trade", "القسم"],
  equipment: ["equipment", "equipment tag", "equipment id", "asset", "asset no", "asset tag", "asset number", "tag", "المعدة", "رقم الأصل"],
  contractor: ["contractor", "vendor", "company", "المقاول"],
  location: ["location", "area", "building", "الموقع"],
  priority: ["priority", "الأولوية"],
  status: ["status", "state", "الحالة"],
  planned: ["planned date", "planned", "scheduled date", "schedule date", "due date", "ppm date", "التاريخ المخطط"],
  reported: ["reported", "reported at", "reported date", "date reported", "report date", "created", "created date", "تاريخ البلاغ"],
  responded: ["responded", "responded at", "response date", "response time", "attended", "attended at", "تاريخ الاستجابة"],
  completed: ["completed", "completed at", "completion date", "completed date", "closed", "closed date", "closed at", "تاريخ الإنجاز"],
  downtime: ["downtime", "downtime hours", "downtime (hours)", "downtime hrs", "ساعات التوقف"],
  sla: ["sla", "sla hours", "sla (hours)", "ساعات sla"],
  findings: ["findings", "remarks", "notes", "comments", "action taken", "ملاحظات"],
};

export const TEMPLATE_COLUMNS = [
  "Type", "Reference", "Title", "Department", "Equipment", "Contractor", "Location", "Priority", "Status",
  "Planned date", "Reported", "Responded", "Completed", "Downtime hours", "SLA hours", "Findings",
];

const norm = (s: string) => s.trim().toLowerCase().replace(/[_\s]+/g, " ").replace(/[.:#*]+$/g, "").trim();

const DEPARTMENT_WORDS: [RegExp, Department][] = [
  [/bms|ibms|automation|أتمتة|المباني/, "bms"],
  [/hvac|air ?con|a\/c|chiller|cooling|refriger|تكييف|تبريد/, "hvac"],
  [/electric|كهرب/, "electrical"],
  [/instrument|calibration|قياس/, "instrumentation"],
  [/plumb|water|drain|سباك|مياه/, "plumbing"],
  [/civil|building|مدني/, "civil"],
  [/mechanic|ميكانيك/, "mechanical"],
];

export function parseDepartment(v: string): Department | null {
  const s = norm(v);
  if ((DEPARTMENTS as readonly string[]).includes(s)) return s as Department;
  return DEPARTMENT_WORDS.find(([re]) => re.test(s))?.[1] ?? null;
}

function parseKind(v: string): "ppm" | "cm" | null {
  const s = norm(v);
  if (/^(ppm|pm)\b|prevent|planned|وقائي/.test(s)) return "ppm";
  if (/^cm\b|correct|breakdown|reactive|repair|تصحيحي|عطل/.test(s)) return "cm";
  return null;
}

function parseStatus(v: string): ImportRow["status"] | null {
  const s = norm(v);
  if (!s) return "open";
  if (/cancel|void|ملغ/.test(s)) return "cancelled";
  if (/not (done|complete|started|closed)|incomplete|uncompleted|غير/.test(s)) return "open";
  if (/progress|ongoing|wip|started|جار/.test(s)) return "in_progress";
  if (/complete|closed|done|finished|منجز|مكتمل|مغلق/.test(s)) return "completed";
  if (/open|pending|overdue|new|hold|planned|scheduled|assigned|missed|مفتوح|معلق/.test(s)) return "open";
  return null;
}

function parsePriority(v: string): ImportRow["priority"] {
  const s = norm(v);
  if (/crit|emerg|urgent|p1|حرج|طارئ/.test(s)) return "critical";
  if (/high|p2|عال/.test(s)) return "high";
  if (/low|p4|منخفض/.test(s)) return "low";
  return "normal";
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date (and time if given) as "YYYY-MM-DDTHH:mm". Accepts Excel serial
 * numbers, 2026-11-05, 05/11/2026 (day first, as used in the Gulf) and
 * 5 Nov 2026. Returns null when the value is not a real date.
 */
export function parseDateTime(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const ms = Math.round((Number(s) - 25569) * 1440) * 60_000;
    return new Date(ms).toISOString().slice(0, 16);
  }
  const time = /(?:[T\s]|^)(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?\s*Z?$/i.exec(s);
  let hour = 0;
  let minute = 0;
  let datePart = s;
  if (time) {
    hour = +time[1];
    minute = +time[2];
    const half = time[3]?.toLowerCase();
    if (half === "pm" && hour < 12) hour += 12;
    if (half === "am" && hour === 12) hour = 0;
    datePart = s.slice(0, time.index).trim();
  }
  let y = 0;
  let m = 0;
  let d = 0;
  let match: RegExpExecArray | null;
  if ((match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(datePart))) [y, m, d] = [+match[1], +match[2], +match[3]];
  else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(datePart))) [d, m, y] = [+match[1], +match[2], +match[3]];
  else if ((match = /^(\d{1,2})[-\s]([a-z]{3,9})[-\s,]+(\d{4})$/i.exec(datePart))) {
    [d, m, y] = [+match[1], MONTHS.indexOf(match[2].slice(0, 3).toLowerCase()) + 1, +match[3]];
  } else return null;
  const date = new Date(Date.UTC(y, m - 1, d, hour, minute));
  if (y < 2000 || y > 2100 || hour > 23 || minute > 59 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 16);
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, "");
  const firstLine = src.slice(0, src.search(/[\r\n]|$/));
  const sep = [",", ";", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** The heading row is the one (in the first 15) with the most known headings. */
function findHeader(table: string[][]): { index: number; columns: Map<Column, number> } | null {
  let best: { index: number; columns: Map<Column, number> } | null = null;
  table.slice(0, 15).forEach((row, index) => {
    const columns = new Map<Column, number>();
    row.forEach((cell, i) => {
      const h = norm(cell ?? "");
      const col = (Object.keys(HEADINGS) as Column[]).find((c) => HEADINGS[c].includes(h));
      if (col && !columns.has(col)) columns.set(col, i);
    });
    if (columns.size >= 2 && (!best || columns.size > best.columns.size)) best = { index, columns };
  });
  return best;
}

export function readWorkOrders(table: string[][], opts: { timeZone: string; defaultKind: "ppm" | "cm" | null }): ImportResult {
  const header = findHeader(table);
  if (!header || !header.columns.has("title")) return { rows: [], problems: [], missing: ["Title"] };
  const { columns, index } = header;
  if (!columns.has("kind") && !opts.defaultKind) return { rows: [], problems: [], missing: ["Type"] };
  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];

  table.slice(index + 1).forEach((cells, i) => {
    const line = index + 2 + i;
    const get = (c: Column) => (columns.has(c) ? (cells[columns.get(c)!] ?? "").trim() : "");
    if (!cells.some((c) => (c ?? "").trim())) return;
    const problem = (reason: ImportProblem["reason"], value: string) => void problems.push({ row: line, reason, value: value.slice(0, 80) });

    const title = get("title");
    if (!title) return problem("no_title", "");
    const kindText = get("kind");
    const kind = kindText ? parseKind(kindText) : opts.defaultKind;
    if (!kind) return problem("no_kind", kindText);
    const status = parseStatus(get("status"));
    if (!status) return problem("bad_status", get("status"));
    const deptText = get("department");
    const department = deptText ? parseDepartment(deptText) : null;
    if (deptText && !department) return problem("bad_department", deptText);

    const dates: Partial<Record<"planned" | "reported" | "responded" | "completed", string>> = {};
    for (const c of ["planned", "reported", "responded", "completed"] as const) {
      const v = get(c);
      if (!v || /^(-|n\/?a|nil|none)$/i.test(v)) continue;
      const parsed = parseDateTime(v);
      if (!parsed) return problem("bad_date", v);
      dates[c] = parsed;
    }
    if (dates.reported && ((dates.completed && dates.completed < dates.reported) || (dates.responded && dates.responded < dates.reported))) {
      return problem("date_order", `${dates.reported} > ${dates.completed ?? dates.responded}`);
    }
    const numbers: { downtime: number | null; sla: number | null } = { downtime: null, sla: null };
    for (const c of ["downtime", "sla"] as const) {
      const v = get(c);
      if (!v || /^(-|n\/?a|nil|none)$/i.test(v)) continue;
      const num = Number(v.replace(/\s*(h|hrs?|hours?)$/i, ""));
      if (!Number.isFinite(num) || num < 0 || num > 99_999_999 || (c === "sla" && num === 0)) return problem("bad_number", v);
      numbers[c] = num;
    }
    const utc = (v?: string) => (v ? zonedLocalToUtc(v, opts.timeZone)?.toISOString() ?? null : null);
    rows.push({
      kind,
      reference: get("reference").slice(0, 80) || null,
      title: title.slice(0, 240),
      department,
      equipmentTag: get("equipment").slice(0, 80) || null,
      contractor: get("contractor").slice(0, 160) || null,
      location: get("location").slice(0, 200) || null,
      priority: parsePriority(get("priority")),
      status,
      plannedDate: dates.planned?.slice(0, 10) ?? null,
      reportedAt: utc(dates.reported),
      respondedAt: utc(dates.responded),
      completedAt: utc(dates.completed),
      downtimeHours: numbers.downtime,
      slaHours: numbers.sla,
      findings: get("findings").slice(0, 4000) || null,
    });
  });
  return { rows, problems, missing: [] };
}
