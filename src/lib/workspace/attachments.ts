import "server-only";

/**
 * Server-side reading of files attached to the assistant chat.
 * Documents: only the extracted text is kept, never the original file.
 * Images: kept as a small JPEG/PNG/WebP (photos are shrunk in the browser
 * first) so the assistant can look at them again in follow-up questions.
 */

export const MAX_TOTAL_BYTES = 4 * 1024 * 1024; // Vercel functions accept bodies up to ~4.5 MB
export const MAX_FILE_BYTES = MAX_TOTAL_BYTES;
/** Documents uploaded straight to private storage from the browser skip the Vercel body limit. */
export const MAX_STORED_BYTES = 25 * 1024 * 1024;
export const MAX_TEXT_CHARS = 150_000; // ~35k tokens, enough for long reports
export const MAX_FILES_PER_MESSAGE = 5;
const MAX_SHEET_ROWS = 3000;

export type DocType = "pdf" | "docx" | "doc" | "xlsx" | "pptx" | "csv" | "txt";
export type AttachmentType = DocType | "image";
export type ImageMediaType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

export type ExtractedFile = {
  fileName: string;
  fileType: AttachmentType;
  sizeBytes: number;
  pageCount: number | null;
  text: string | null;
  truncated: boolean;
  image: { mediaType: ImageMediaType; base64: string } | null;
  /** The original bytes, so the server can hand the real file to the code sandbox. Never stored in the database. */
  bytes: Uint8Array;
};

export type AttachmentErrorCode = "too_large" | "unsupported" | "old_format" | "empty" | "unreadable";

export class AttachmentError extends Error {
  constructor(public code: AttachmentErrorCode, public fileName: string) {
    super(code);
  }
}

const has = (buf: Uint8Array, magic: number[], at = 0) => magic.every((b, i) => buf[at + i] === b);
const ZIP = [0x50, 0x4b, 0x03, 0x04]; // docx, xlsx, pptx
const OLE = [0xd0, 0xcf, 0x11, 0xe0]; // legacy doc, xls, ppt

export function imageType(bytes: Uint8Array): ImageMediaType | null {
  if (has(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (has(bytes, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (has(bytes, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (has(bytes, [0x52, 0x49, 0x46, 0x46]) && has(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 8192);
  if (sample.includes(0)) return false;
  try {
    // Leave off the last few bytes of a sample, which may cut a character in half.
    new TextDecoder("utf-8", { fatal: true }).decode(sample.length < bytes.length ? sample.subarray(0, sample.length - 4) : sample);
    return true;
  } catch {
    return false;
  }
}

/** Type from the file's own bytes; the extension must agree. */
export function detectType(fileName: string, bytes: Uint8Array): AttachmentType | "old_format" | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (imageType(bytes)) return "image";
  if (ext === "pdf" && has(bytes, [0x25, 0x50, 0x44, 0x46])) return "pdf";
  if (ext === "docx" && has(bytes, ZIP)) return "docx";
  if (ext === "xlsx" && has(bytes, ZIP)) return "xlsx";
  if (ext === "pptx" && has(bytes, ZIP)) return "pptx";
  if (ext === "doc" && has(bytes, OLE)) return "doc";
  if ((ext === "xls" || ext === "ppt") && has(bytes, OLE)) return "old_format";
  if ((ext === "csv" || ext === "txt" || ext === "md") && looksLikeText(bytes)) return ext === "csv" ? "csv" : "txt";
  return null;
}

/** Collapse runs of blank lines and spaces, and drop control characters. */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[\u0000-\u001f<>]/g, "").slice(0, 200) || "file";
}

function xmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}

/** Text of all <t> runs inside an XML fragment (shared strings, inline strings, slides). */
function runs(fragment: string, tag = "t"): string {
  const re = new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, "g");
  let out = "";
  for (const m of fragment.matchAll(re)) out += xmlText(m[1]);
  return out;
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

type Zip = { file(name: string): { async(type: "string"): Promise<string> } | null; files: Record<string, unknown> };

async function openZip(bytes: Uint8Array): Promise<Zip> {
  const { default: JSZip } = await import("jszip");
  return (await JSZip.loadAsync(bytes)) as unknown as Zip;
}

/** Excel .xlsx: every sheet as rows of "cell | cell | cell". */
export async function xlsxToText(bytes: Uint8Array): Promise<{ text: string; sheets: number }> {
  const zip = await openZip(bytes);
  const read = async (p: string) => (await zip.file(p)?.async("string")) ?? "";
  const shared = [...(await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runs(m[1]));
  const workbook = await read("xl/workbook.xml");
  const rels = await read("xl/_rels/workbook.xml.rels");
  const targets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?xl\//, "").replace(/^\//, ""));
  }
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: xmlText(/\bname="([^"]*)"/.exec(m[0])?.[1] ?? "Sheet"),
    target: targets.get(/\br:id="([^"]+)"/.exec(m[0])?.[1] ?? "") ?? "",
  }));

  const parts: string[] = [];
  let chars = 0;
  for (const [i, sheet] of sheets.entries()) {
    // Very large workbooks: stop reading once the text limit is reached.
    if (chars > MAX_TEXT_CHARS) {
      parts.push(`[... ${sheets.length - i} more sheets not shown as text]`);
      break;
    }
    const xml = sheet.target ? await read(`xl/${sheet.target}`) : "";
    if (!xml) continue;
    const lines: string[] = [];
    let rows = 0;
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      if (++rows > MAX_SHEET_ROWS) {
        lines.push("[... more rows not shown]");
        break;
      }
      const cells: string[] = [];
      for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const body = c[2] ?? "";
        const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
        const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "n";
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        let value = "";
        if (type === "s" && v !== undefined) value = shared[Number(v)] ?? "";
        else if (type === "inlineStr") value = runs(body);
        else if (type === "b") value = v === "1" ? "TRUE" : "FALSE";
        else if (v !== undefined) value = xmlText(v);
        const idx = ref ? colIndex(ref) : cells.length;
        while (cells.length < idx) cells.push("");
        cells[idx] = value.replace(/\s+/g, " ").trim();
      }
      if (cells.some(Boolean)) lines.push(cells.join(" | "));
    }
    if (lines.length) {
      const part = `## Sheet: ${sheet.name}\n${lines.join("\n")}`;
      chars += part.length;
      parts.push(part);
    }
  }
  return { text: parts.join("\n\n"), sheets: sheets.length };
}

/** PowerPoint .pptx: text of each slide in order. */
export async function pptxToText(bytes: Uint8Array): Promise<{ text: string; slides: number }> {
  const zip = await openZip(bytes);
  const slides = Object.keys(zip.files)
    .map((p) => /^ppt\/slides\/slide(\d+)\.xml$/.exec(p))
    .filter((m): m is RegExpExecArray => !!m)
    .sort((a, b) => Number(a[1]) - Number(b[1]));
  const parts: string[] = [];
  for (const m of slides) {
    const xml = (await zip.file(m[0])?.async("string")) ?? "";
    const paras = [...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)].map((p) => runs(p[1], "t").trim()).filter(Boolean);
    parts.push(`[Slide ${m[1]}]\n${paras.join("\n")}`);
  }
  return { text: parts.join("\n\n"), slides: slides.length };
}

export async function extractFile(file: File, maxBytes: number = MAX_FILE_BYTES): Promise<ExtractedFile> {
  const fileName = safeFileName(file.name);
  if (file.size <= 0) throw new AttachmentError("empty", fileName);
  if (file.size > maxBytes) throw new AttachmentError("too_large", fileName);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileType = detectType(fileName, bytes);
  if (fileType === "old_format") throw new AttachmentError("old_format", fileName);
  if (!fileType) throw new AttachmentError("unsupported", fileName);

  if (fileType === "image") {
    return {
      fileName,
      fileType,
      sizeBytes: file.size,
      pageCount: null,
      text: null,
      truncated: false,
      image: { mediaType: imageType(bytes)!, base64: Buffer.from(bytes).toString("base64") },
      bytes,
    };
  }

  let raw = "";
  let pageCount: number | null = null;
  try {
    if (fileType === "pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      // The PDF reader takes over the memory it is given, and the caller still needs the original bytes.
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const out = await extractText(pdf, { mergePages: false });
      pageCount = out.totalPages;
      raw = out.text.map((t, i) => `[Page ${i + 1}]\n${t}`).join("\n\n");
    } else if (fileType === "docx") {
      const mammoth = await import("mammoth");
      raw = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    } else if (fileType === "doc") {
      const { default: WordExtractor } = await import("word-extractor");
      raw = (await new WordExtractor().extract(Buffer.from(bytes))).getBody();
    } else if (fileType === "xlsx") {
      const out = await xlsxToText(bytes);
      pageCount = out.sheets;
      raw = out.text;
    } else if (fileType === "pptx") {
      const out = await pptxToText(bytes);
      pageCount = out.slides;
      raw = out.text;
    } else {
      raw = new TextDecoder("utf-8").decode(bytes);
    }
  } catch (err) {
    console.error("[ws-attachments] extract failed", fileType, err instanceof Error ? err.message : err);
    throw new AttachmentError("unreadable", fileName);
  }

  // Spreadsheet rows keep their layout; other text is tidied.
  let text = fileType === "xlsx" || fileType === "csv" ? raw.replace(/\r\n?/g, "\n").trim() : cleanText(raw);
  // A scanned PDF or a picture-only deck has page markers but no words.
  if (!text.replace(/\[(Page|Slide) \d+\]/g, "").trim()) throw new AttachmentError("empty", fileName);
  const truncated = text.length > MAX_TEXT_CHARS;
  if (truncated) text = text.slice(0, MAX_TEXT_CHARS);
  return { fileName, fileType, sizeBytes: file.size, pageCount, text, truncated, image: null, bytes };
}

const COUNT_LABEL: Partial<Record<string, string>> = { pdf: "pages", xlsx: "sheets", pptx: "slides" };

/** How a document is shown to the model, as part of the user's turn. */
export function attachmentBlock(a: { file_name: string; file_type: string; page_count: number | null; text_content: string; truncated: boolean }) {
  const meta = [
    a.file_type.toUpperCase(),
    a.page_count ? `${a.page_count} ${COUNT_LABEL[a.file_type] ?? "parts"}` : null,
    a.truncated ? "text cut to the first part" : null,
  ]
    .filter(Boolean)
    .join(", ");
  return `<attached_document name="${a.file_name.replace(/"/g, "'")}" details="${meta}">\n${a.text_content}\n</attached_document>`;
}
