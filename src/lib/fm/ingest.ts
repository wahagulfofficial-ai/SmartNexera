import "server-only";
import { z } from "zod";
import { AttachmentError, MAX_STORED_BYTES, detectType, extractFile, safeFileName } from "@/lib/workspace/attachments";
import { AiError, askStructured, askText, type AiContent } from "./ai";
import { chunkDocument, type Chunk } from "./chunk";
import { DEPARTMENTS, DEPARTMENT_PACKS, DOC_TYPES, DOC_TYPE_LABELS, isDepartment, type Department, type DocType } from "./departments";

const MAX_SCAN_BYTES = 15 * 1024 * 1024;
const MAX_SCAN_PAGES = 60;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ReadDocument = {
  fileName: string;
  fileType: string;
  bytes: Uint8Array;
  pageCount: number | null;
  chunks: Chunk[];
  readByAi: boolean;
  truncated: boolean;
};
export class IngestError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

type Owner = { workspaceId: string; userId: string };

/**
 * Reads a document into searchable passages. Scanned PDFs and photos have no
 * text, so the AI transcribes them; the document is then marked as read by AI.
 * Job evidence photos are stored without reading (`readImages` false).
 */
export async function readDocument(file: File, owner: Owner, readImages: boolean): Promise<ReadDocument> {
  const fileName = safeFileName(file.name);
  try {
    const f = await extractFile(file, MAX_STORED_BYTES);
    if (f.fileType !== "image") {
      const chunks = chunkDocument(f.text ?? "");
      return { fileName, fileType: f.fileType, bytes: f.bytes, pageCount: f.pageCount, chunks, readByAi: false, truncated: f.truncated };
    }
    const mediaType = f.image!.mediaType;
    const base = { fileName, fileType: "image", bytes: f.bytes, pageCount: 1 };
    if (!readImages || f.bytes.length > MAX_IMAGE_BYTES) return { ...base, chunks: [], readByAi: false, truncated: false };
    const t = await transcribe([{ type: "image", source: { type: "base64", media_type: mediaType, data: f.image!.base64 } }], owner);
    return { ...base, chunks: chunkDocument(t.text), readByAi: true, truncated: t.cut };
  } catch (err) {
    if (err instanceof AiError) throw new IngestError("ai_unavailable");
    if (!(err instanceof AttachmentError)) throw err;
    if (err.code !== "empty") throw new IngestError(err.code);
  }

  // No text layer: only a scanned PDF can still be read.
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length || detectType(fileName, bytes) !== "pdf") throw new IngestError("empty");
  if (bytes.length > MAX_SCAN_BYTES) throw new IngestError("too_large");
  const data = Buffer.from(bytes).toString("base64");
  let pages: number;
  try {
    const { getDocumentProxy } = await import("unpdf");
    pages = (await getDocumentProxy(new Uint8Array(bytes))).numPages;
  } catch {
    throw new IngestError("unreadable");
  }
  if (pages > MAX_SCAN_PAGES) throw new IngestError("scan_too_long");
  try {
    const t = await transcribe([{ type: "document", source: { type: "base64", media_type: "application/pdf", data } }], owner);
    const chunks = chunkDocument(t.text);
    if (!chunks.length) throw new IngestError("empty");
    return { fileName, fileType: "pdf", bytes, pageCount: pages, chunks, readByAi: true, truncated: t.cut };
  } catch (err) {
    if (err instanceof AiError) throw new IngestError("ai_unavailable");
    throw err;
  }
}

function transcribe(content: AiContent, owner: Owner) {
  return askText({
    owner: { ...owner, kind: "fm_document" },
    system: [
      "Transcribe the text of this scan or photo exactly, in its own language.",
      "Start every page with a line containing only its number, like [Page 1].",
      'Write table rows on one line with cells separated by " | ". Describe stamps, signatures and photos in one short line in square brackets.',
      "Write [illegible] where you cannot read a word or number. Never guess a number. Do not add comments or a summary.",
    ].join("\n"),
    content: [...content, { type: "text", text: "Transcribe this document." }],
    maxTokens: 32000,
    effort: "low",
    timeoutMs: 240_000,
  });
}

const classification = z.object({
  doc_type: z.enum(DOC_TYPES),
  department: z.enum([...DEPARTMENTS, "general"]),
  contractor: z.string().describe("Contractor company name exactly as written, or an empty string"),
  month: z.string().describe("The month the document reports on as YYYY-MM, or an empty string"),
});
export type Classification = { docType: DocType; department: Department | null; contractor: string; month: string | null };

/** Suggests type, department, contractor and month. Null when the AI is not available. */
export async function classify(fileName: string, chunks: Chunk[], owner: Owner): Promise<Classification | null> {
  if (!chunks.length) return null;
  const sample = chunks.map((c) => `[${c.ref}] ${c.content}`).join("\n").slice(0, 8000);
  try {
    const r = await askStructured({
      owner: { ...owner, kind: "fm_document" },
      schema: classification,
      system: [
        "Classify a facility management document.",
        `Types: ${DOC_TYPES.map((t) => `${t} (${DOC_TYPE_LABELS[t].en})`).join(", ")}.`,
        `Departments: ${DEPARTMENTS.map((d) => `${d} (${DEPARTMENT_PACKS[d].expertise})`).join("; ")}. Use "general" when it covers several departments or none.`,
      ].join("\n"),
      content: [{ type: "text", text: `<document name="${fileName.replace(/"/g, "'")}">\n${sample}\n</document>` }],
      maxTokens: 4000,
      effort: "low",
      timeoutMs: 60_000,
    });
    return {
      docType: r.doc_type,
      department: isDepartment(r.department) ? r.department : null,
      contractor: r.contractor.trim(),
      month: /^20\d{2}-(0[1-9]|1[0-2])$/.test(r.month) ? r.month : null,
    };
  } catch (err) {
    if (err instanceof AiError) return null;
    throw err;
  }
}

/** Finds the contractor in the company's own list. Never creates one. */
export function matchContractor<T extends { id: string; name: string }>(name: string, list: T[]): T | null {
  const norm = (s: string) =>
    s.toLowerCase().replace(/\b(w\.?l\.?l|llc|ltd|co|company|trading|contracting|services?|group)\b\.?/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const n = norm(name);
  if (!n) return null;
  const exact = list.filter((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (exact.length === 1) return exact[0];
  const close = list.filter((c) => norm(c.name) === n);
  return close.length === 1 ? close[0] : null;
}


/* -------------------------- Contractor analysis -------------------------- */

const figure = z.object({
  value: z.union([z.number(), z.null()]).describe("The number stated in the report, or null when it is not stated"),
  ref: z.string().describe("Page or sheet where it is stated, or an empty string"),
});
const finding = z.object({ text: z.string(), ref: z.string().describe("Page or sheet, or an empty string") });
const CHECKS = [
  "ppm_list", "ppm_completion", "cm_list", "cm_closure", "response_times", "downtime", "outstanding_work", "observations",
  "recommendations", "photos_or_evidence", "signatures",
] as const;

const analysisSchema = z.object({
  contractor: z.string(),
  month: z.string().describe("Reporting month as YYYY-MM, or an empty string"),
  summary: z.string().describe("3 to 6 sentences for the FM manager"),
  figures: z.object({
    ppm_planned: figure, ppm_completed: figure, cm_total: figure, cm_closed: figure, downtime_hours: figure,
  }),
  checks: z.array(z.object({ item: z.enum(CHECKS), present: z.enum(["yes", "partial", "no"]), note: z.string() })),
  inconsistencies: z.array(finding).describe("Figures or statements inside the report that contradict each other, including a stated percentage that does not match its own counts"),
  missing_evidence: z.array(finding).describe("Work claimed as done without a job card, photo, reading or signature in the document"),
  outstanding: z.array(finding),
  recurring_failures: z.array(finding),
  achievements: z.array(finding),
  follow_up: z.array(finding).describe("Recommended questions or actions for the FM manager. These are AI recommendations."),
});
export type ReportAnalysis = z.infer<typeof analysisSchema>;

export const CHECK_LABELS: Record<(typeof CHECKS)[number], { en: string; ar: string }> = {
  ppm_list: { en: "PPM activities listed", ar: "قائمة الصيانة الوقائية" },
  ppm_completion: { en: "PPM completion figures", ar: "أرقام إنجاز الصيانة الوقائية" },
  cm_list: { en: "Corrective jobs listed", ar: "قائمة الأعمال التصحيحية" },
  cm_closure: { en: "Corrective closure figures", ar: "أرقام إغلاق الأعمال التصحيحية" },
  response_times: { en: "Response and completion times", ar: "أوقات الاستجابة والإنجاز" },
  downtime: { en: "Downtime", ar: "التوقف" },
  outstanding_work: { en: "Outstanding work", ar: "الأعمال المعلقة" },
  observations: { en: "Observations", ar: "الملاحظات" },
  recommendations: { en: "Recommendations", ar: "التوصيات" },
  photos_or_evidence: { en: "Photos or job evidence", ar: "صور أو إثباتات" },
  signatures: { en: "Signatures", ar: "التوقيعات" },
};

export function analyseReport(opts: { fileName: string; text: string; truncated: boolean; language: "en" | "ar"; owner: Owner }) {
  return askStructured({
    owner: { ...opts.owner, kind: "fm_document" },
    schema: analysisSchema,
    system: [
      "Review a contractor's maintenance report for the client's FM manager.",
      "The figures are the contractor's own claims. Copy them, never correct them, and never describe them as verified.",
      "A figure that is not stated is null, never 0. Do not calculate a figure that the report does not state, except to check a stated percentage for an inconsistency.",
      `Return every item of the checks list exactly once: ${CHECKS.join(", ")}.`,
      "Give the page or sheet for every finding. Keep each finding to one or two sentences, at most 12 per list, most important first.",
      opts.truncated ? "Only the first part of the report could be read. Say so in the summary, and do not report something as missing if it may be in the unread part." : "",
      `Write in ${opts.language === "ar" ? "Modern Standard Arabic" : "English"}.`,
    ].join("\n"),
    content: [{ type: "text", text: `<document name="${opts.fileName.replace(/"/g, "'")}">\n${opts.text}\n</document>` }],
    maxTokens: 16000,
    effort: "medium",
  });
}
