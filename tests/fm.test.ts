import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractFile } from "@/lib/workspace/attachments";
import { buildAssistantPrompt } from "@/lib/workspace/prompt";
import { FM_ROLE_KEYS, ROLE_PACKS } from "@/lib/workspace/role-packs";
import { USERNAME_PATTERN } from "@/lib/workspace/sign-up-details";
import { completeness, reportedKpis, type ReportAnalysis } from "@/lib/fm/analysis";
import { FM_TOOLS, runFmTool } from "@/lib/fm/assistant-tools";
import { itemsFromForm, itemsFromText } from "@/lib/fm/checklist";
import { chunkDocument } from "@/lib/fm/chunk";
import { DEPARTMENTS, DEPARTMENT_PACKS } from "@/lib/fm/departments";
import { getFmDictionary } from "@/lib/fm/i18n";
import { TEMPLATE_COLUMNS, parseCsv, parseDateTime, parseDepartment, readWorkOrders } from "@/lib/fm/import";
import { groupKpis, monthPeriod, shiftMonth, sumKpis, today, type KpiRow } from "@/lib/fm/kpi";
import { previousPeriod, unverifiedNumbers, type ReportMetrics } from "@/lib/fm/report";
import { sheetNames, writeCsv, writeXlsx } from "@/lib/fm/xlsx";

const row = (over: Partial<KpiRow> = {}): KpiRow => ({
  department: null, contractor_id: null, ppm_planned: 0, ppm_completed: 0, ppm_on_time: 0, ppm_overdue: 0, cm_total: 0, cm_closed: 0, cm_open: 0,
  response_hours: null, response_n: 0, resolution_hours: null, resolution_n: 0, downtime_hours: null, downtime_n: 0, sla_met: 0, sla_n: 0, ...over,
});

describe("maintenance KPIs", () => {
  it("uses completed / planned and closed / total", () => {
    const k = sumKpis([row({ ppm_planned: 8, ppm_completed: 7, cm_total: 3, cm_closed: 1 }), row({ ppm_planned: 2, ppm_completed: 2 })]);
    expect(k.ppmCompliance).toBe(90);
    expect(k.cmClosureRate).toBe(33.3);
  });
  it("keeps missing data missing, not zero", () => {
    const k = sumKpis([]);
    expect([k.ppmCompliance, k.cmClosureRate, k.avgResponseHours, k.downtimeHours, k.slaCompliance]).toEqual([null, null, null, null, null]);
    expect(sumKpis([row({ cm_total: 1 })]).downtimeHours).toBeNull();
    expect(sumKpis([row({ downtime_hours: 0, downtime_n: 1 })]).downtimeHours).toBe(0);
  });
  it("groups by department and contractor", () => {
    const g = groupKpis([row({ department: "hvac", ppm_planned: 1 }), row({ department: "hvac", ppm_planned: 1, ppm_completed: 1 }), row({ cm_total: 1 })], "department");
    expect(g.get("hvac")?.ppmCompliance).toBe(50);
    expect(g.get(null)?.cmTotal).toBe(1);
  });
  it("handles months and time zones", () => {
    expect(monthPeriod("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthPeriod("2026-13")).toBeNull();
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(today("Asia/Qatar", new Date("2026-12-31T22:00:00Z"))).toBe("2027-01-01");
  });
});

describe("work order import", () => {
  it("reads dates day first and refuses impossible ones", () => {
    expect(parseDateTime("05/11/2026")).toBe("2026-11-05T00:00");
    expect(parseDateTime("5 Nov 2026 2:30 PM")).toBe("2026-11-05T14:30");
    expect(parseDateTime("46331.5")).toBe("2026-11-05T12:00");
    expect(parseDateTime("31/02/2026")).toBeNull();
    expect(parseDateTime("soon")).toBeNull();
  });
  it("finds the heading row, skips bad rows and says why", () => {
    const r = readWorkOrders(
      parseCsv('Monthly report;;;\nType;Title;Department;Status;Planned date\nPPM;"Chiller; monthly";HVAC;Done;05/11/2026\nCM;Pump leak;Kitchen;Open;\nPPM;AHU filter;HVAC;Open;99/99/2026\n'),
      { timeZone: "Asia/Qatar", defaultKind: null },
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ kind: "ppm", title: "Chiller; monthly", department: "hvac", status: "completed" });
    expect(r.problems.map((p) => [p.row, p.reason])).toEqual([[4, "bad_department"], [5, "bad_date"]]);
  });
  it("does not guess the job type", () => {
    expect(readWorkOrders([["Title", "Status"], ["Pump", "Open"]], { timeZone: "UTC", defaultKind: null }).missing).toEqual(["Type"]);
  });
  it("reads its own template back", async () => {
    const bytes = await writeXlsx([{ name: "Jobs", rows: [TEMPLATE_COLUMNS, ["CM", "WO-1", "Leak", "Plumbing"]] }]);
    const f = await extractFile(new File([bytes as BlobPart], "t.xlsx"));
    const table = f.text!.split("\n").filter((l) => l.includes(" | ")).map((l) => l.split(" | "));
    expect(readWorkOrders(table, { timeZone: "UTC", defaultKind: null }).rows[0]).toMatchObject({ kind: "cm", reference: "WO-1", department: "plumbing" });
  });
  it("recognises department names in both languages", () => {
    expect(parseDepartment("Electrical Dept")).toBe("electrical");
    expect(parseDepartment("السباكة")).toBe("plumbing");
    expect(parseDepartment("Catering")).toBeNull();
  });
});

describe("documents", () => {
  it("keeps the page or sheet of every passage", () => {
    const c = chunkDocument("[Page 1]\nIntro\n[Page 2]\nPump A\n## Sheet: PPM\nTag | Date\nP-1 | 5 Nov");
    expect(c.map((x) => x.ref)).toEqual(["Page 1", "Page 2", "Sheet: PPM"]);
  });
  it("repeats sheet headings in later passages", () => {
    const c = chunkDocument(`## Sheet: Jobs\nTag | Status\n${Array.from({ length: 300 }, (_, i) => `P-${i} | open`).join("\n")}`);
    expect(c.length).toBeGreaterThan(1);
    expect(c.every((x) => x.content.startsWith("Tag | Status"))).toBe(true);
  });
  it("still has the original bytes after reading a PDF", async () => {
    const src = readFileSync("tests/fixtures/inspection.pdf");
    const f = await extractFile(new File([src], "inspection.pdf"));
    expect(Buffer.from(f.bytes).equals(src)).toBe(true);
  });
});

describe("contractor report analysis", () => {
  const v = (value: number | null) => ({ value, ref: "" });
  const analysis = {
    figures: { ppm_planned: v(10), ppm_completed: v(9), cm_total: v(4), cm_closed: v(null), downtime_hours: v(null) },
    checks: [{ present: "yes" }, { present: "partial" }, { present: "no" }, { present: "no" }],
  } as unknown as ReportAnalysis;
  it("calculates from stated counts only", () => {
    expect(reportedKpis(analysis)).toMatchObject({ ppmCompliance: 90, cmClosureRate: null, downtimeHours: null });
    expect(completeness(analysis)).toBe(37.5);
  });
});

describe("checklists", () => {
  it("turns lines into checks and reads the form back", () => {
    const items = itemsFromText("1. Check belts\n- Check oil level\n\n• 2 bolts tight");
    expect(items.map((i) => i.text)).toEqual(["Check belts", "Check oil level", "2 bolts tight"]);
    const form: Record<string, string> = { "result-0": "not_ok", "remark-0": "Worn", "result-1": "hacked" };
    expect(itemsFromForm(items, (n) => form[n] ?? "").map((i) => [i.result, i.remark])).toEqual([["not_ok", "Worn"], [null, ""], [null, ""]]);
  });
});

describe("client report", () => {
  const kpis = sumKpis([row({ ppm_planned: 10, ppm_completed: 9, cm_total: 4, cm_closed: 3 })]);
  const metrics = {
    overall: kpis, previous: sumKpis([row({ ppm_planned: 10, ppm_completed: 8 })]), previousPeriod: { from: "2026-10-01", to: "2026-10-31" }, departments: [], contractors: [],
    targets: { ppm: 95, cm: null }, outstanding: [], outstandingTotal: 0, observations: [], observationsTotal: 0, repeat: [], undated: { ppm: 0, cm: 0 }, documents: [],
  } as ReportMetrics;
  it("flags numbers that are not in the records", () => {
    const flagged = (body: string) => unverifiedNumbers([{ key: "executive_summary", body }], metrics, ["2026-11-01"]);
    expect(flagged("PPM compliance was 90%, 10 points above October and 5 below the target of 95%.")).toEqual([]);
    expect(flagged("PPM compliance was 97% with 12 failures.")).toEqual(["97%", "12"]);
    expect(flagged("بلغ الالتزام ٩٠٪ و٩٧٪")).toEqual(["97%"]);
  });
  it("compares with the period before", () => {
    expect(previousPeriod({ from: "2026-03-01", to: "2026-03-31" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(previousPeriod({ from: "2026-03-10", to: "2026-03-16" })).toEqual({ from: "2026-03-03", to: "2026-03-09" });
  });
});

describe("spreadsheet export", () => {
  it("writes a workbook that reads back, with safe sheet names", async () => {
    const bytes = await writeXlsx([{ name: "A/B", rows: [["Name", "Qty"], ["<Pump> & \"co\"", 3]] }]);
    const f = await extractFile(new File([bytes as BlobPart], "x.xlsx"));
    expect(f.text).toContain('<Pump> & "co" | 3');
    expect(new Set(sheetNames(["x".repeat(40), "x".repeat(40)])).size).toBe(2);
  });
  it("does not let a cell run as a formula in CSV", () => {
    expect(writeCsv([["=HYPERLINK(\"http://x\")"]])).not.toMatch(/^\ufeff?"?=/);
  });
});

describe("facility assistant", () => {
  const base = { companyName: "Acme", industry: "maintenance", country: null, timeZone: "UTC", userName: null, userTitle: null, department: null };
  it("has a full pack for every facility role and department", () => {
    for (const k of FM_ROLE_KEYS) {
      expect(ROLE_PACKS[k].starters.en).toHaveLength(3);
      expect(ROLE_PACKS[k].starters.ar).toHaveLength(3);
    }
    for (const d of DEPARTMENTS) expect(DEPARTMENT_PACKS[d].starters.ar).toHaveLength(3);
  });
  it("puts the person's departments, evidence labels and safety limits in the prompt", () => {
    const p = buildAssistantPrompt({ ...base, jobRole: "bms_engineer", accessRole: "employee", fmDepartments: ["bms"] });
    for (const s of ["BMS & Automation", "Verified information", "Calculated results", "AI recommendations", "Missing information", "Unverified assumptions", "disable alarms", "certify a structure"]) expect(p).toContain(s);
    expect(p).not.toContain("chilled water pumps");
    expect(buildAssistantPrompt({ ...base, jobRole: "other", accessRole: "employee" })).toContain("no technical department assigned");
  });
  it("defines strict tools", () => {
    for (const t of FM_TOOLS) expect([...(t.input_schema.required as string[])].sort()).toEqual(Object.keys(t.input_schema.properties as object).sort());
  });
  it("reports a failed read as a failure, not as an empty result", async () => {
    const supabase = { rpc: async () => ({ data: null, error: { message: "down" } }) } as never;
    const a = await runFmTool("search_company_documents", { query: "pump" }, { supabase, ws: "w", userId: "u", timeZone: "UTC" });
    expect(a.isError).toBe(true);
  });
  it("has the same strings in both languages", () => {
    const keys = (o: object, at = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
    expect(keys(getFmDictionary("ar"))).toEqual(keys(getFmDictionary("en")));
  });
});

describe("usernames", () => {
  it("allows simple names only", () => {
    for (const ok of ["ali", "sara.ahmed", "eng_7"]) expect(USERNAME_PATTERN.test(ok)).toBe(true);
    for (const bad of ["ab", "Ali", "a b c", "x@y.z", ".abc", "علي"]) expect(USERNAME_PATTERN.test(bad)).toBe(false);
  });
});
