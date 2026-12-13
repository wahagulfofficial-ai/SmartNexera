import "server-only";

/**
 * Server-side text extraction for files attached to the assistant chat.
 * Only the extracted text is kept; the original file is never stored.
 */

export const MAX_FILE_BYTES = 4 * 1024 * 1024; // Vercel functions accept bodies up to ~4.5 MB
export const MAX_TEXT_CHARS = 150_000; // ~35k tokens, enough for long reports
export const MAX_FILES_PER_MESSAGE = 3;

export type AttachmentType = "pdf" | "docx" | "doc";

export type ExtractedFile = {
  fileName: string;
  fileType: AttachmentType;
  sizeBytes: number;
  pageCount: number | null;
  text: string;
  truncated: boolean;
};

export class AttachmentError extends Error {
  constructor(public code: "too_large" | "unsupported" | "empty" | "unreadable", public fileName: string) {
    super(code);
  }
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // %PDF
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // PK.. (docx is a zip)
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0]; // legacy .doc

function startsWith(buf: Uint8Array, magic: number[]) {
  return magic.every((b, i) => buf[i] === b);
}

/** Type from the file's own bytes; the extension must agree. */
export function detectType(fileName: string, bytes: Uint8Array): AttachmentType | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf" && startsWith(bytes, PDF_MAGIC)) return "pdf";
  if (ext === "docx" && startsWith(bytes, ZIP_MAGIC)) return "docx";
  if (ext === "doc" && startsWith(bytes, OLE_MAGIC)) return "doc";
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

export async function extractFile(file: File): Promise<ExtractedFile> {
  const fileName = safeFileName(file.name);
  if (file.size <= 0) throw new AttachmentError("empty", fileName);
  if (file.size > MAX_FILE_BYTES) throw new AttachmentError("too_large", fileName);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const fileType = detectType(fileName, bytes);
  if (!fileType) throw new AttachmentError("unsupported", fileName);

  let raw = "";
  let pageCount: number | null = null;
  try {
    if (fileType === "pdf") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      const out = await extractText(pdf, { mergePages: false });
      pageCount = out.totalPages;
      raw = out.text.map((t, i) => `[Page ${i + 1}]\n${t}`).join("\n\n");
    } else if (fileType === "docx") {
      const mammoth = await import("mammoth");
      const out = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      raw = out.value;
    } else {
      const { default: WordExtractor } = await import("word-extractor");
      const doc = await new WordExtractor().extract(Buffer.from(bytes));
      raw = doc.getBody();
    }
  } catch (err) {
    console.error("[ws-attachments] extract failed", fileType, err instanceof Error ? err.message : err);
    throw new AttachmentError("unreadable", fileName);
  }

  let text = cleanText(raw);
  // A scanned PDF has page markers but no words.
  if (!text.replace(/\[Page \d+\]/g, "").trim()) throw new AttachmentError("empty", fileName);
  const truncated = text.length > MAX_TEXT_CHARS;
  if (truncated) text = text.slice(0, MAX_TEXT_CHARS);
  return { fileName, fileType, sizeBytes: file.size, pageCount, text, truncated };
}

/** How an attachment is shown to the model, as part of the user's turn. */
export function attachmentBlock(a: { file_name: string; file_type: string; page_count: number | null; text_content: string; truncated: boolean }) {
  const meta = [a.file_type.toUpperCase(), a.page_count ? `${a.page_count} pages` : null, a.truncated ? "text cut to the first part" : null]
    .filter(Boolean)
    .join(", ");
  return `<attached_document name="${a.file_name.replace(/"/g, "'")}" details="${meta}">\n${a.text_content}\n</attached_document>`;
}
