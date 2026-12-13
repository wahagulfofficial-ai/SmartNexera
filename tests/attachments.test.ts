import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AttachmentError,
  MAX_FILE_BYTES,
  attachmentBlock,
  cleanText,
  detectType,
  extractFile,
  safeFileName,
} from "@/lib/workspace/attachments";

const fixture = (name: string, as = name) => new File([readFileSync(`tests/fixtures/${name}`)], as);

describe("attachments", () => {
  it("reads text from a Word .docx file", async () => {
    const out = await extractFile(fixture("report.docx"));
    expect(out.fileType).toBe("docx");
    expect(out.text).toContain("Weekly site report");
    expect(out.text).toContain("Pump P-101 vibration is high.");
    expect(out.truncated).toBe(false);
  });

  it("reads text and page count from a PDF", async () => {
    const out = await extractFile(fixture("inspection.pdf"));
    expect(out.fileType).toBe("pdf");
    expect(out.pageCount).toBe(1);
    expect(out.text).toContain("Chiller CH-2 inspection passed");
  });

  it("checks the file's bytes, not just its name", async () => {
    await expect(extractFile(fixture("report.docx", "report.pdf"))).rejects.toMatchObject({ code: "unsupported" });
    await expect(extractFile(new File(["hello"], "notes.txt"))).rejects.toBeInstanceOf(AttachmentError);
    expect(detectType("a.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBe("doc");
  });

  it("rejects empty and oversized files", async () => {
    await expect(extractFile(new File([], "empty.pdf"))).rejects.toMatchObject({ code: "empty" });
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "big.pdf");
    await expect(extractFile(big)).rejects.toMatchObject({ code: "too_large" });
  });

  it("cleans text and file names", () => {
    expect(cleanText("a\u0000b  \t c\r\n\n\n\nd")).toBe("ab c\n\nd");
    expect(safeFileName("C:\\Users\\me\\<x>.pdf")).toBe("x.pdf");
  });

  it("wraps a document for the model with its details", () => {
    const block = attachmentBlock({ file_name: 'a"b.pdf', file_type: "pdf", page_count: 3, text_content: "body", truncated: true });
    expect(block).toContain('name="a\'b.pdf"');
    expect(block).toContain("3 pages");
    expect(block).toContain("text cut");
    expect(block).toContain("body");
  });
});
