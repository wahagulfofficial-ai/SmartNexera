import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { buildXlsx, type Sheet } from "./xlsx";
import type { ReportData } from "./report";

/** Excel: a summary sheet plus one sheet per report section. */
export async function reportToXlsx(r: ReportData): Promise<Uint8Array> {
  const summary: Sheet = {
    name: "Summary",
    rows: [
      ["Report", r.title],
      ["Website", `${r.website.name} (${r.website.url})`],
      ["Period", `${r.period.kind}: ${r.period.start} to ${r.period.end}`],
      ["Generated", r.generated_at],
      [],
      ["Headline", "Value"],
      ...r.headline.map((h) => [h.label, h.value]),
      [],
      ["Data source", "Status"],
      ...r.data_sources.map((d) => [d.name, d.status]),
      [],
      ["Limitations"],
      ...r.limitations.map((l) => [l]),
    ],
  };
  const sheets: Sheet[] = [summary];
  for (const s of r.sections) {
    if (s.rows) sheets.push({ name: s.heading, rows: [s.columns ?? [], ...s.rows] });
    else if (s.text) sheets.push({ name: s.heading, rows: [[s.heading], ...s.text.map((t) => [t])] });
  }
  return buildXlsx(sheets);
}

/* -------------------------------- PDF -------------------------------- */

// Standard PDF fonts cover Latin text only; other scripts are replaced.
const latin = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/[•]/g, "-").replace(/→/g, "->").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of latin(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        if (line) out.push(line);
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
          let cut = w.length;
          while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
          out.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

export async function reportToPdf(r: ReportData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${r.title} - ${r.website.name}`);
  pdf.setCreator("SmartNexera AI SEO Manager");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 48, CW = W - 2 * M;
  const navy = rgb(0.06, 0.09, 0.2), grey = rgb(0.4, 0.43, 0.5), brand = rgb(0.15, 0.39, 0.92);
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const ensure = (h: number) => {
    if (y - h < M) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  const text = (s: string, size = 10, f = font, color = navy, x = M, width = CW) => {
    for (const line of wrap(s, f, size, width)) {
      ensure(size + 4);
      page.drawText(line, { x, y: y - size, size, font: f, color });
      y -= size + 4;
    }
  };

  page.drawRectangle({ x: 0, y: H - 110, width: W, height: 110, color: navy });
  page.drawText(latin(r.title), { x: M, y: H - 55, size: 24, font: bold, color: rgb(1, 1, 1) });
  page.drawText(latin(`${r.website.name} - ${r.website.url}`), { x: M, y: H - 78, size: 11, font, color: rgb(0.8, 0.85, 0.95) });
  page.drawText(latin(`Period: ${r.period.start} to ${r.period.end} (${r.period.kind}) - Generated ${r.generated_at.slice(0, 16).replace("T", " ")} UTC`), { x: M, y: H - 95, size: 9, font, color: rgb(0.7, 0.75, 0.85) });
  y = H - 135;

  // Headline tiles
  const tw = (CW - 3 * 10) / 4;
  r.headline.slice(0, 4).forEach((h, i) => {
    const x = M + i * (tw + 10);
    page.drawRectangle({ x, y: y - 50, width: tw, height: 50, borderColor: rgb(0.85, 0.87, 0.92), borderWidth: 1 });
    page.drawText(latin(h.label).slice(0, 24), { x: x + 8, y: y - 16, size: 8, font, color: grey });
    page.drawText(latin(h.value).slice(0, 16), { x: x + 8, y: y - 38, size: 16, font: bold, color: brand });
  });
  y -= 70;

  const heading = (s: string) => {
    ensure(40);
    y -= 8;
    text(s, 13, bold, brand);
    y -= 2;
  };

  for (const s of r.sections) {
    heading(s.heading);
    if (s.text) for (const t of s.text) text(t, 9.5);
    if (s.rows) {
      const cols = Math.max(s.columns?.length ?? 0, ...s.rows.map((row) => row.length), 1);
      const cw = CW / cols;
      const drawRow = (cells: (string | number | null)[], f: PDFFont, shade: boolean) => {
        const wrapped = Array.from({ length: cols }, (_, i) => wrap(cells[i] === null || cells[i] === undefined ? "—" : String(cells[i]), f, 8, cw - 6).slice(0, 8));
        const h = Math.max(...wrapped.map((l) => l.length)) * 10 + 6;
        ensure(h);
        if (shade) page.drawRectangle({ x: M, y: y - h, width: CW, height: h, color: rgb(0.95, 0.96, 0.98) });
        wrapped.forEach((lines, i) => lines.forEach((line, li) => page.drawText(line, { x: M + i * cw + 3, y: y - 11 - li * 10, size: 8, font: f, color: navy })));
        y -= h;
      };
      if (s.columns?.length) drawRow(s.columns, bold, true);
      if (!s.rows.length) text("No data.", 9, font, grey);
      s.rows.slice(0, 60).forEach((row) => drawRow(row, font, false));
    }
  }

  heading("Data sources");
  for (const d of r.data_sources) text(`- ${d.name}: ${d.status.replace(/_/g, " ")}`, 9);
  heading("Limitations and missing data");
  for (const l of r.limitations) text(`- ${l}`, 9);
  y -= 6;
  text("SmartNexera AI SEO Manager. No ranking guarantees: recommendations aim at sustainable organic visibility.", 8, font, grey);

  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`${i + 1} / ${pages.length}`, { x: W - M - 30, y: 24, size: 8, font, color: grey }));
  return pdf.save();
}
