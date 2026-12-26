import "server-only";
import { z } from "zod";
import { askStructured } from "./ai";
import { DEPARTMENTS } from "./departments";
import { getFmDictionary } from "./i18n";
import type { Period } from "./kpi";
import { SECTION_KEYS, type ReportMetrics, type Section } from "./report";

const schema = z.object({
  sections: z.array(z.object({ key: z.enum(SECTION_KEYS), body: z.string() })),
});

/** Writes the text sections around the calculated figures. Throws AiError when the AI is not available. */
export async function writeSections(opts: {
  metrics: ReportMetrics;
  period: Period;
  language: "en" | "ar";
  companyName: string;
  owner: { workspaceId: string; userId: string };
}): Promise<Section[]> {
  const { metrics, language } = opts;
  const none = getFmDictionary(language).reports.noRecords;
  const withRecords = new Set(metrics.departments.map((d) => d.department));
  const keys = SECTION_KEYS.filter((k) => !(DEPARTMENTS as readonly string[]).includes(k) || withRecords.has(k));

  const { sections } = await askStructured({
    owner: { ...opts.owner, kind: "fm_report" },
    schema,
    system: [
      `Write the text of a consolidated facility management report from ${opts.companyName} to its client.`,
      "The figures are already calculated and are printed in tables next to your text. Explain what they mean; do not repeat whole tables.",
      "Rules:",
      "- Use only numbers that appear in the data, written the same way. Do not calculate new totals, averages or percentages.",
      '- null means the figure was not recorded. Say "not recorded"; never write 0 or 0%.',
      "- Never invent causes, client details, names, approvals, costs or work that is not in the data. If the cause of a problem is not recorded, say so.",
      "- Mark judgement as judgement: risks and recommendations start from the recorded facts and are worded as recommendations.",
      "- Do not certify safety or structural condition, and do not claim compliance with a standard.",
      "- If targets are null, do not mention a target.",
      "- Plain professional text. Short paragraphs, or lines starting with \"- \". No markdown headings, bold or tables.",
      "- executive_summary: 4 to 7 sentences a client can read on its own. Other sections: 1 to 5 sentences or bullets each.",
      `- Return each of these keys once, in this order: ${keys.join(", ")}.`,
      `- Write in ${language === "ar" ? "Modern Standard Arabic, with Western digits" : "English"}.`,
    ].join("\n"),
    content: [{ type: "text", text: `<data period="${opts.period.from} to ${opts.period.to}">\n${JSON.stringify(metrics)}\n</data>` }],
    maxTokens: 16000,
    effort: "medium",
  });
  const byKey = new Map(sections.map((s) => [s.key, s.body.trim()]));
  return SECTION_KEYS.map((key) => ({ key, body: (keys as readonly string[]).includes(key) ? byKey.get(key) ?? "" : none }));
}
