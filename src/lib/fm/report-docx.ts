import "server-only";
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Packer, PageBreak, PageNumber, Paragraph, ShadingType, Table, TableCell,
  TableRow, TextRun, WidthType,
} from "docx";
import { getFmDictionary } from "./i18n";
import type { FullReport } from "./report-data";

const NAVY = "0B2A5B";
const LINE = { style: BorderStyle.SINGLE, size: 4, color: "C7D0DD" };

/** Width and height from a PNG header, scaled to fit the box. */
export function pngSize(png: Buffer, maxWidth: number, maxHeight: number) {
  const w = png.readUInt32BE(16) || 1;
  const h = png.readUInt32BE(20) || 1;
  const scale = Math.min(maxWidth / w, maxHeight / h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

export async function reportDocx(report: FullReport): Promise<Uint8Array> {
  const { row } = report;
  const f = getFmDictionary(row.language);
  const rtl = row.language === "ar";
  const text = (t: string, o: { bold?: boolean; color?: string; size?: number } = {}) => new TextRun({ text: t, rightToLeft: rtl, ...o });
  const para = (t: string, o: { bold?: boolean; color?: string; size?: number } = {}, more: object = {}) =>
    new Paragraph({ bidirectional: rtl, spacing: { after: 120 }, children: [text(t, o)], ...more });
  const cell = (t: string, header = false) =>
    new TableCell({
      margins: { top: 60, bottom: 60, left: 90, right: 90 },
      ...(header ? { shading: { type: ShadingType.CLEAR, fill: NAVY, color: "auto" } } : {}),
      children: [new Paragraph({ bidirectional: rtl, children: [text(t, { size: 18, ...(header ? { bold: true, color: "FFFFFF" } : {}) })] })],
    });
  const table = (rows: string[][], headers?: string[]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      visuallyRightToLeft: rtl,
      borders: { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE },
      rows: [
        ...(headers ? [new TableRow({ tableHeader: true, children: headers.map((h) => cell(h, true)) })] : []),
        ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c) => cell(c)) })),
      ],
    });
  const logo = (dataUrl: string | null) => {
    if (!dataUrl) return [];
    const png = Buffer.from(dataUrl.split(",")[1], "base64");
    return [new ImageRun({ type: "png", data: png, transformation: pngSize(png, 170, 70) }), new TextRun("     ")];
  };

  const logos = [...logo(report.logos.company), ...logo(report.logos.client)];
  const children: (Paragraph | Table)[] = [
    ...(logos.length ? [new Paragraph({ bidirectional: rtl, spacing: { after: 800 }, children: logos })] : []),
    para(row.title, { bold: true, size: 48, color: NAVY }, { spacing: { before: 800, after: 300 } }),
    ...(row.status === "approved" ? [] : [para(f.reports.notApproved, { bold: true, color: "B42318", size: 24 })]),
    table(report.cover),
    para(""),
    table(
      report.signatures.map((s) => [s.label, s.name, s.date, ""]),
      ["", f.equipment.name, f.reports.date, f.reports.signature],
    ),
    new Paragraph({ children: [new PageBreak()] }),
  ];
  for (const s of report.sections) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, bidirectional: rtl, keepNext: true, spacing: { before: 320, after: 140 }, children: [text(s.title)] }));
    const lines = s.body.split("\n").map((l) => l.trim()).filter(Boolean);
    for (const l of lines) {
      const bullet = /^[-•*]\s+/.exec(l);
      children.push(para(bullet ? l.slice(bullet[0].length) : l, {}, bullet ? { bullet: { level: 0 }, spacing: { after: 60 } } : {}));
    }
    if (s.table) {
      children.push(table(s.table.rows, s.table.headers));
      if (s.table.note) children.push(para(s.table.note, { size: 18, color: "64748B" }));
    } else if (!lines.length) children.push(para(f.reports.noRecords, { color: "64748B" }));
  }
  children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, bidirectional: rtl, spacing: { before: 320, after: 120 }, children: [text(f.reports.dataNotes)] }));
  for (const n of report.notes) children.push(para(n, { size: 18, color: "475569" }));

  const doc = new Document({
    title: row.title,
    styles: {
      default: {
        document: { run: { font: "Calibri", size: 22 } },
        heading1: { run: { font: "Calibri", size: 30, bold: true, color: NAVY } },
        heading2: { run: { font: "Calibri", size: 24, bold: true, color: NAVY } },
      },
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1100, bottom: 1000, left: 1000, right: 1000 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  text(`${row.title}${row.status === "approved" ? "" : ` · ${f.reports.notApproved}`} · `, { size: 16, color: "64748B" }),
                  new TextRun({ children: [PageNumber.CURRENT, " / ", PageNumber.TOTAL_PAGES], size: 16, color: "64748B" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}
