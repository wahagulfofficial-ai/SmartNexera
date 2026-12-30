/** File types DocMaster opens. Must match services/docmaster/docmaster/formats.py (checked by a test). */
export const WORD = ["docx", "doc", "rtf", "odt", "txt", "md"];
export const SHEET = ["xlsx", "xls", "csv", "ods"];
export const SLIDES = ["pptx", "ppt", "odp"];
export const IMAGE = ["png", "jpg", "jpeg", "webp", "tiff", "tif"];
export const SUPPORTED = [...WORD, ...SHEET, ...SLIDES, ...IMAGE, "pdf", "zip"];

const EXPORTS: Record<string, string[]> = {
  docx: ["docx", "pdf", "odt", "rtf", "txt", "md", "xlsx"],
  xlsx: ["xlsx", "pdf", "ods", "csv", "docx"],
  pptx: ["pptx", "pdf", "odp", "txt"],
  pdf: ["pdf", "docx", "xlsx", "txt", "md"],
  image: ["pdf", "docx", "txt"],
};

export const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

export function family(ext: string) {
  if (WORD.includes(ext)) return "docx";
  if (SHEET.includes(ext)) return "xlsx";
  if (SLIDES.includes(ext)) return "pptx";
  if (IMAGE.includes(ext)) return "image";
  return ext;
}

/** Formats a file can be downloaded in, besides its own. */
export const exportsFor = (ext: string) => (EXPORTS[family(ext)] ?? []).filter((x) => x !== ext);

export const MIME: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  pdf: "application/pdf",
};

const trim = (n: number) => n.toFixed(1).replace(/\.0$/, "");

export function sizeLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${trim(bytes / 1024 ** 2)} MB`;
  return `${trim(bytes / 1024 ** 3)} GB`;
}

/** Safe to use as a file name on any system. */
export function cleanTitle(name: string, fallback = "Document") {
  const s = name.replace(/[\u0000-\u001f\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "");
  return s.slice(0, 160) || fallback;
}
