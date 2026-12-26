import { TEMPLATE_COLUMNS } from "@/lib/fm/import";
import { fileResponse, writeXlsx } from "@/lib/fm/xlsx";

/** The empty import template with a sheet that explains each column. */
export async function GET() {
  const help: [string, string][] = [
    ["Type", "PPM or CM (needed)"],
    ["Reference", "Your work order number. Importing the same type and reference again updates the job."],
    ["Title", "What the job is (needed)"],
    ["Department", "Electrical, Mechanical, HVAC, BMS, Instrumentation, Plumbing or Civil"],
    ["Equipment", "Equipment tag, exactly as in your equipment list"],
    ["Contractor", "Contractor name, exactly as in your contractor list"],
    ["Location", "Free text"],
    ["Priority", "Low, Normal, High or Critical"],
    ["Status", "Open, In progress, Completed or Cancelled"],
    ["Planned date", "For PPM: 2026-11-05 or 05/11/2026 (day first). A PPM job without it is not counted in any month."],
    ["Reported", "For CM: date and time, for example 2026-11-05 09:30. A CM job without it is not counted in any month."],
    ["Responded", "Date and time of the first response"],
    ["Completed", "Date and time of completion"],
    ["Downtime hours", "Number. Leave empty if it was not recorded; do not write 0."],
    ["SLA hours", "Agreed hours from reported to completed"],
    ["Findings", "Findings and action taken"],
  ];
  const file = await writeXlsx([
    { name: "Maintenance", rows: [TEMPLATE_COLUMNS], widths: TEMPLATE_COLUMNS.map((c) => (c === "Title" || c === "Findings" ? 40 : 17)) },
    { name: "How to fill it in", rows: [["Column", "What to enter"], ...help], widths: [20, 90] },
  ]);
  return fileResponse(file, "smartnexera-maintenance-template.xlsx");
}
