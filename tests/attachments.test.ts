import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  AttachmentError,
  MAX_FILE_BYTES,
  MAX_STORED_BYTES,
  MAX_TEXT_CHARS,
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
    await expect(extractFile(new File(["hello"], "notes.exe"))).rejects.toBeInstanceOf(AttachmentError);
    expect(detectType("a.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBe("doc");
  });

  it("rejects empty and oversized files", async () => {
    await expect(extractFile(new File([], "empty.pdf"))).rejects.toMatchObject({ code: "empty" });
    const big = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "big.pdf");
    await expect(extractFile(big)).rejects.toMatchObject({ code: "too_large" });
  });

  it("accepts larger documents from private storage, up to 25 MB, and keeps the original bytes", async () => {
    const line = "date,area,reading\n";
    const csv = new File([line.repeat(Math.ceil((MAX_FILE_BYTES + 10) / line.length))], "big.csv");
    const out = await extractFile(csv, MAX_STORED_BYTES);
    expect(out.truncated).toBe(true);
    expect(out.bytes.length).toBe(csv.size);
    await expect(extractFile(new File([new Uint8Array(MAX_STORED_BYTES + 1)], "huge.csv"), MAX_STORED_BYTES)).rejects.toMatchObject({ code: "too_large" });
  });

  it("stops reading a workbook with hundreds of sheets once the text limit is reached", async () => {
    const zip = new JSZip();
    const count = 636;
    const row = (n: number) => `<row r="${n}"><c r="A${n}" t="inlineStr"><is><t>${"Inspection item ".repeat(20)}${n}</t></is></c></row>`;
    const sheetXml = `<worksheet><sheetData>${Array.from({ length: 30 }, (_, i) => row(i + 1)).join("")}</sheetData></worksheet>`;
    zip.file(
      "xl/workbook.xml",
      `<workbook><sheets>${Array.from({ length: count }, (_, i) => `<sheet name="${i + 1} Dec" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    );
    zip.file(
      "xl/_rels/workbook.xml.rels",
      `<Relationships>${Array.from({ length: count }, (_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`,
    );
    for (let i = 1; i <= count; i++) zip.file(`xl/worksheets/sheet${i}.xml`, sheetXml);
    zip.file("[Content_Types].xml", "<Types/>");
    const bytes = new Uint8Array(await zip.generateAsync({ type: "arraybuffer" }));
    const out = await extractFile(new File([bytes], "daily.xlsx"), MAX_STORED_BYTES);
    expect(out.pageCount).toBe(count);
    expect(out.truncated).toBe(true);
    expect(out.text!.length).toBe(MAX_TEXT_CHARS);
    expect(out.bytes.length).toBe(bytes.length);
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

describe("more attachment types", () => {
  it("reads every sheet of an Excel .xlsx file", async () => {
    const out = await extractFile(fixture("work-orders.xlsx"));
    expect(out.fileType).toBe("xlsx");
    expect(out.pageCount).toBe(1);
    expect(out.text).toContain("## Sheet: Work Orders");
    expect(out.text).toContain("WO | Asset | Status");
    expect(out.text).toContain("1042 | AHU-3 & fan |  | Overdue");
  });

  it("reads PowerPoint slides in order", async () => {
    const out = await extractFile(fixture("review.pptx"));
    expect(out.fileType).toBe("pptx");
    expect(out.pageCount).toBe(3);
    const text = out.text ?? "";
    expect(text.indexOf("[Slide 1]")).toBeLessThan(text.indexOf("[Slide 2]"));
    expect(text.indexOf("[Slide 2]")).toBeLessThan(text.indexOf("[Slide 10]"));
    expect(text).toContain("Q4 maintenance review\nLine two");
  });

  it("reads CSV files as text", async () => {
    const out = await extractFile(fixture("readings.csv"));
    expect(out.fileType).toBe("csv");
    expect(out.text).toContain("2026-12-01,Chiller 1,420");
  });

  it("keeps photos as images for the assistant to look at", async () => {
    const out = await extractFile(fixture("photo.png", "IMG_1.png"));
    expect(out.fileType).toBe("image");
    expect(out.text).toBeNull();
    expect(out.image?.mediaType).toBe("image/png");
    expect(out.image?.base64.length).toBeGreaterThan(10);
  });

  it("asks for old .xls and .ppt files to be saved in the new format", async () => {
    const ole = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4])], "budget.xls");
    await expect(extractFile(ole)).rejects.toMatchObject({ code: "old_format" });
  });

  it("does not accept a binary file renamed to .txt", async () => {
    await expect(extractFile(new File([new Uint8Array([1, 0, 2, 0])], "x.txt"))).rejects.toMatchObject({ code: "unsupported" });
  });
});
