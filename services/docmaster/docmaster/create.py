"""Builds new documents from a plain list of blocks. Templates, invoices and AI drafts all come through here.

Blocks: heading, paragraph, bullets, numbered, table, fields, totals, signature, note, page_break, divider.
"""
import re
from pathlib import Path

import docx
import openpyxl
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.util import Inches
from pptx.util import Pt as PPt

from . import finance
from .errors import DocError
from .excel import fill_sheet
from .slides import SlideFile, add_chart, fill_table, set_ptext
from .textutil import is_rtl
from .word import ALIGN, WordFile, _cells, borders, fix_direction, hex_color, ink_on, set_fonts, shade, style_table

LABELS = {
    "en": {"invoice": "Invoice", "quotation": "Quotation", "purchase_order": "Purchase Order", "receipt": "Receipt", "delivery_note": "Delivery Note",
           "to": "To", "number": "Number", "date": "Date", "due": "Due date", "valid": "Valid until", "ref": "Reference", "no": "#", "desc": "Description", "qty": "Qty", "unit": "Unit",
           "price": "Unit price", "disc": "Disc. %", "amount": "Amount", "subtotal": "Subtotal", "discount": "Discount", "vat": "VAT", "total": "Total",
           "notes": "Notes", "terms": "Terms", "tax_no": "Tax no.", "received": "Received by", "authorised": "Authorised signature", "missing": "To be completed", "company": "Company name", "currency": "Currency"},
    "ar": {"invoice": "فاتورة", "quotation": "عرض سعر", "purchase_order": "أمر شراء", "receipt": "إيصال", "delivery_note": "إشعار تسليم",
           "to": "إلى", "number": "الرقم", "date": "التاريخ", "due": "تاريخ الاستحقاق", "valid": "صالح حتى", "ref": "المرجع", "no": "م", "desc": "الوصف", "qty": "الكمية", "unit": "الوحدة",
           "price": "سعر الوحدة", "disc": "خصم ٪", "amount": "المبلغ", "subtotal": "المجموع الفرعي", "discount": "الخصم", "vat": "ضريبة القيمة المضافة", "total": "الإجمالي",
           "notes": "ملاحظات", "terms": "الشروط", "tax_no": "الرقم الضريبي", "received": "استلم بواسطة", "authorised": "التوقيع المعتمد", "missing": "يرجى الاستكمال", "company": "اسم الشركة", "currency": "العملة"},
}


def fill(text: str, brand: dict) -> str:
    """{{company}} and friends from the saved company details. Unknown ones become a blank to fill in."""
    values = {"company": brand.get("company_name"), "address": brand.get("address"), "phone": brand.get("phone"), "email": brand.get("email"),
              "website": brand.get("website"), "tax_number": brand.get("tax_number"), "currency": brand.get("currency")}
    return re.sub(r"\{\{\s*(\w+)\s*\}\}", lambda m: str(values.get(m.group(1)) or "[" + m.group(1).replace("_", " ").capitalize() + "]"), text or "")


def _fill_all(v, brand: dict):
    if isinstance(v, str):
        return fill(v, brand)
    if isinstance(v, list):
        return [_fill_all(x, brand) for x in v]
    if isinstance(v, dict):
        return {k: _fill_all(x, brand) for k, x in v.items()}
    return v


def _spacing(p, before=0, after=6, line=None):
    p.paragraph_format.space_before, p.paragraph_format.space_after = Pt(before), Pt(after)
    if line:
        p.paragraph_format.line_spacing = line


def _para(doc, text, size=None, bold=None, color=None, align=None, after=6, before=0, style=None):
    p = doc.add_paragraph(style=style)
    for i, part in enumerate(str(text).split("**")):  # **bold** inside a sentence
        if not part:
            continue
        r = p.add_run()
        for k, line in enumerate(part.split("\n")):
            if k:
                r.add_break()
            r.add_text(line)
        if i % 2 or size or bold or color:
            set_fonts(r._r, size=size, bold=True if i % 2 else bold, color=color)
    fix_direction(p, str(text))
    _spacing(p, before, after, 1.12)
    if align:
        p.alignment = ALIGN[align]
    return p


def _widths(table, widths_cm):
    table.autofit = False
    for row in table.rows:
        for c, w in zip(row.cells, widths_cm):
            c.width = Cm(w)
    for g, w in zip(table._tbl.tblGrid.findall(qn("w:gridCol")), widths_cm):
        g.set(qn("w:w"), str(int(w * 567)))


def _pad(table, top=70, side=100):
    m = OxmlElement("w:tblCellMar")
    for k, v in (("top", top), ("left", side), ("bottom", top), ("right", side)):
        e = OxmlElement(f"w:{k}")
        e.set(qn("w:w"), str(v))
        e.set(qn("w:type"), "dxa")
        m.append(e)
    table._tbl.tblPr.append(m)


def _cell(c, text, size=None, bold=None, color=None, align=None):
    p = c.paragraphs[0]
    for i, line in enumerate(str(text).split("\n")):
        if i:
            p = c.add_paragraph()
        r = p.add_run(line)
        set_fonts(r._r, size=size, bold=bold, color=color)
        fix_direction(p, line)
        _spacing(p, 0, 0)
        if align:
            p.alignment = ALIGN[align]


def new_doc(brand: dict, rtl: bool, orientation="portrait"):
    d = docx.Document()
    s = d.sections[0]
    land = orientation == "landscape"
    s.page_width, s.page_height = (Cm(29.7), Cm(21)) if land else (Cm(21), Cm(29.7))
    if land:
        s.orientation = 1
    s.left_margin = s.right_margin = Cm(2)
    s.top_margin, s.bottom_margin = Cm(1.8), Cm(1.8)
    font = brand.get("font") or "Calibri"
    color = hex_color(brand.get("color") or "1E3A8A")
    base = d.styles["Normal"]
    base.font.name, base.font.size = font, Pt(10.5)
    base.element.rPr.rFonts.set(qn("w:cs"), "Arial" if rtl else font)
    for name, size in (("Title", 24), ("Heading 1", 16), ("Heading 2", 13), ("Heading 3", 11.5)):
        st = d.styles[name]
        rpr = st.element.get_or_add_rPr()
        for f in rpr.findall(qn("w:rFonts")):
            rpr.remove(f)
        st.font.name, st.font.size, st.font.bold = font, Pt(size), True
        st.font.color.rgb = docx.shared.RGBColor.from_string(color)
        st.element.rPr.rFonts.set(qn("w:cs"), "Arial" if rtl else font)
        st.font.cs_bold = True
        for b in list(st.element.iter(qn("w:pBdr"))):
            b.getparent().remove(b)
    return d, color, (29.7 if land else 21) - 4


def letterhead(d, brand: dict, width: float, color: str) -> None:
    """Logo and company details across the top. Only details the company saved are shown."""
    name, logo = brand.get("company_name"), brand.get("logo_path")
    if not name and not logo:
        return
    lines = [x for x in (brand.get("address"), " | ".join(x for x in (brand.get("phone"), brand.get("email"), brand.get("website")) if x),
                         f"{LABELS['ar' if is_rtl(name or '') else 'en']['tax_no']} {brand['tax_number']}" if brand.get("tax_number") else None) if x]
    t = d.add_table(1, 2)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    _widths(t, [width * 0.42, width * 0.58])
    left, right = t.rows[0].cells
    if logo:
        with Image.open(logo) as im:
            ratio = im.width / im.height
        left.paragraphs[0].add_run().add_picture(str(logo), **({"width": Cm(min(5.2, 1.9 * ratio))} if ratio > 1 else {"height": Cm(1.9)}))
        if name:
            _cell(right, name, 13, True, color, "right")
    else:
        _cell(left, name, 17, True, color)
    for line in lines:
        p = right.paragraphs[0] if not right.paragraphs[0].runs else right.add_paragraph()
        set_fonts(p.add_run(line)._r, size=9, color="475569")
        fix_direction(p, line)
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT if is_rtl(line) else WD_ALIGN_PARAGRAPH.RIGHT
        _spacing(p, 0, 1)
    borders(t, color, 10)
    b = t._tbl.tblPr.find(qn("w:tblBorders"))
    for side in ("top", "insideH"):
        b.find(qn(f"w:{side}")).set(qn("w:val"), "nil")
    _spacing(d.add_paragraph(), 0, 4)


def build_docx(spec: dict, brand: dict, out: Path) -> None:
    blocks = [_fill_all(b, brand) for b in spec.get("blocks", [])]
    text = " ".join([str(spec.get("title", ""))] + [str(b.get("text", "")) + " ".join(map(str, b.get("items", []))) for b in blocks])
    rtl = is_rtl(text)
    d, color, width = new_doc(brand, rtl, spec.get("orientation", "portrait"))
    if spec.get("letterhead", True):
        letterhead(d, brand, width, color)
    if spec.get("title"):
        p = _para(d, fill(spec["title"], brand), style="Title", after=2 if spec.get("subtitle") else 10)
        p.paragraph_format.keep_with_next = True
    if spec.get("subtitle"):
        _para(d, fill(spec["subtitle"], brand), size=11, color="475569", after=12)
    for b in blocks:
        _block(d, b, color, width, rtl)
    d.save(str(out))
    footer = spec.get("footer")
    if footer or spec.get("page_numbers", True):
        w = WordFile(out)
        w.header_footer(None, fill(footer, brand) if footer else None, spec.get("page_numbers", True))
        for p in w.doc.sections[0].footer.paragraphs:
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            for r in p.runs:
                set_fonts(r._r, size=8.5, color="64748B")
        w.save()


def _block(d, b: dict, color: str, width: float, rtl: bool) -> None:
    kind = b.get("type")
    if kind == "heading":
        p = _para(d, b["text"], style=f"Heading {min(max(int(b.get('level') or 1), 1), 3)}", after=4, before=10)
        p.paragraph_format.keep_with_next = True
    elif kind == "paragraph":
        _para(d, b.get("text", ""), b.get("size"), b.get("bold"), b.get("color"), b.get("align"), after=b.get("after", 7))
    elif kind in ("bullets", "numbered"):
        for i in b.get("items", []):
            _para(d, i, style="List Bullet" if kind == "bullets" else "List Number", after=3)
    elif kind == "note":
        t = d.add_table(1, 1)
        _widths(t, [width])
        _cell(t.cell(0, 0), b["text"], 9.5, color="334155")
        shade(t.cell(0, 0), "F1F5F9")
        _pad(t, 110, 140)
        _spacing(d.add_paragraph(), 0, 2)
    elif kind == "table":
        rows = [r for r in b.get("rows", []) if r]
        if not rows:
            return
        cols = max(len(r) for r in rows)
        t = d.add_table(len(rows), cols)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        w = (b.get("widths") or [])[:cols]
        if len(w) != cols:
            w = _auto_widths(rows, cols)
        _widths(t, [width * x / sum(w) for x in w])
        al = b.get("align") or [("right" if _numeric(rows, j) else "left") for j in range(cols)]
        far = "left" if rtl else "right"  # in a right-to-left paragraph Word mirrors left and right
        for i, r in enumerate(rows):
            for j in range(cols):
                a = al[j] if j < len(al) else "left"
                val = str(r[j]) if j < len(r) else ""
                _cell(t.cell(i, j), val, 9.5 if cols > 5 else 10, None, None, None if a == "left" else "center" if a == "center" else "right" if not is_rtl(val) else far)
        style_table(t, color, True, grid=bool(b.get("grid")), header_row=b.get("header", True))
        _pad(t)
        if rtl:
            WordFile._table_rtl(t)
        _spacing(d.add_paragraph(), 0, 2)
    elif kind == "fields":
        items = b.get("items", [])
        per = 2 if b.get("columns", 1) == 2 else 1
        t = d.add_table(-(-len(items) // per), per * 2)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        lw = 3.6 if per == 2 else 4.6
        _widths(t, ([lw, width / 2 - lw] * 2) if per == 2 else [lw, width - lw])
        for i, it in enumerate(items):
            k, v = (list(it) + [""])[:2] if isinstance(it, (list, tuple)) else (it, "")
            r, c = divmod(i, per)
            _cell(t.cell(r, c * 2), k, 9.5, True, "475569")
            _cell(t.cell(r, c * 2 + 1), v or " ", 10, None, None, "right" if rtl and v and not is_rtl(str(v)) else None)
        borders(t, "E2E8F0")
        _pad(t, 60)
        if rtl:
            WordFile._table_rtl(t)
        _spacing(d.add_paragraph(), 0, 2)
    elif kind == "totals":
        items = b["items"]
        t = d.add_table(len(items), 2)
        t.alignment = WD_TABLE_ALIGNMENT.RIGHT
        _widths(t, [4.4, 3.8])
        for i, (k, v) in enumerate(items):
            last = i == len(items) - 1
            ink = ink_on(color) if last else "1F2937"
            _cell(t.cell(i, 0), k, 11 if last else 10, last, ink)
            _cell(t.cell(i, 1), v, 11 if last else 10, last, ink, "right")
            if last:
                for c in _cells(t.rows[i]):
                    shade(c, color)
        borders(t, "E2E8F0")
        _pad(t)
        if rtl:
            WordFile._table_rtl(t)
        for row in t.rows[:-1]:
            for c in row.cells:
                c.paragraphs[0].paragraph_format.keep_with_next = True
        _spacing(d.add_paragraph(), 0, 4)
    elif kind == "signature":
        names = b.get("items") or [LABELS["ar" if rtl else "en"]["authorised"]]
        t = d.add_table(1, len(names))
        _widths(t, [width / len(names)] * len(names))
        for c, n in zip(t.rows[0].cells, names):
            _cell(c, f"\n\n______________________\n{n}", 9.5, color="475569")
            if rtl:
                c.paragraphs[2].alignment = WD_ALIGN_PARAGRAPH.RIGHT
        if rtl:
            WordFile._table_rtl(t)
        t.rows[0]._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
    elif kind == "page_break":
        d.add_page_break()
    elif kind == "divider":
        p = d.add_paragraph()
        bd = OxmlElement("w:pBdr")
        e = OxmlElement("w:bottom")
        for k, v in (("val", "single"), ("sz", "6"), ("space", "1"), ("color", "CBD5E1")):
            e.set(qn(f"w:{k}"), v)
        bd.append(e)
        p._p.get_or_add_pPr().append(bd)
        _spacing(p, 0, 6)
    else:
        raise DocError("bad_step", f"Unknown block “{kind}”.")


def _numeric(rows, j) -> bool:
    vals = [str(r[j]) for r in rows[1:] if j < len(r) and str(r[j]).strip()]
    return bool(vals) and sum(finance.parse_money(v) is not None and sum(c.isalpha() for c in v) <= 3 for v in vals) >= len(vals) * 0.8


def _auto_widths(rows, cols) -> list[float]:
    def longest(j):
        return max((max(len(x) for x in str(r[j]).split("\n")) if j < len(r) else 0) for r in rows[:60])
    return [min(max(longest(j), 5), 34) for j in range(cols)]


# -- invoices and other sales papers -------------------------------------------------
def invoice(inv: dict, brand: dict, out: Path) -> dict:
    """Invoice, quotation, purchase order, receipt or delivery note. Missing details are marked, never made up."""
    kind = inv.get("kind", "invoice")
    L = LABELS["ar" if inv.get("language") == "ar" else "en"]
    cur = (inv.get("currency") or brand.get("currency") or "").upper()
    missing: list[str] = []

    def need(value, label):
        if value:
            return str(value)
        missing.append(label)
        return f"[{L['missing']}]"

    head = [[L["number"], need(inv.get("number"), L["number"])], [L["date"], need(inv.get("date"), L["date"])]]
    head += [[L[label], inv[key]] for key, label in (("due_date", "due"), ("valid_until", "valid"), ("reference", "ref")) if inv.get(key)]
    cust = inv.get("customer") or {}
    party = [need(cust.get("name"), L["to"])] + [cust[k] for k in ("address", "phone", "email") if cust.get(k)]
    if cust.get("tax_number"):
        party.append(f"{L['tax_no']} {cust['tax_number']}")
    items = inv.get("items") or []
    if not items:
        raise DocError("bad_step", "At least one item is needed.")
    if not brand.get("company_name"):
        missing.append(L["company"])
    if len(head) % 2:
        head.append(["", ""])
    blocks: list[dict] = [{"type": "fields", "columns": 2, "items": head}, {"type": "paragraph", "text": f"**{L['to']}**\n" + "\n".join(party), "after": 10}]
    calc = None
    if kind == "delivery_note":
        rows = [[L["no"], L["desc"], L["unit"], L["qty"]]] + [[str(i + 1), it["description"], it.get("unit") or "", finance.plain(finance.dec(it["quantity"]))] for i, it in enumerate(items)]
        blocks.append({"type": "table", "rows": rows, "widths": [1, 9, 2, 2], "align": ["left", "left", "left", "right"]})
    else:
        vat = inv.get("vat_rate")
        calc = finance.totals(items, inv.get("discount_percent"), inv.get("discount_amount"), vat, cur)
        has_d, has_u = any(it.get("discount_percent") for it in items), any(it.get("unit") for it in items)
        rows = [[L["no"], L["desc"], *([L["unit"]] if has_u else []), L["qty"], L["price"], *([L["disc"]] if has_d else []), L["amount"] + (f" ({cur})" if cur else "")]]
        for i, (it, amount) in enumerate(zip(items, calc["lines"])):
            rows.append([str(i + 1), it["description"], *([it.get("unit") or ""] if has_u else []), finance.plain(finance.dec(it["quantity"])),
                         finance.show(finance.dec(it["unit_price"]), cur), *([finance.plain(finance.dec(it.get("discount_percent") or 0))] if has_d else []), finance.show(amount, cur)])
        blocks.append({"type": "table", "rows": rows, "widths": [1, 7.5, *([1.6] if has_u else []), 1.6, 2.6, *([1.6] if has_d else []), 3],
                       "align": ["left", "left", *(["left"] if has_u else []), *["right"] * (len(rows[0]) - 2 - has_u)]})
        pre = f"{cur} " if cur else ""
        tot = [[L["subtotal"], pre + finance.show(calc["subtotal"], cur)]]
        if calc["discount"]:
            pct = f" ({finance.plain(finance.dec(inv['discount_percent']))}%)" if inv.get("discount_percent") else ""
            tot.append([L["discount"] + pct, "-" + pre + finance.show(calc["discount"], cur)])
        if vat is not None:
            tot.append([f"{L['vat']} ({finance.plain(calc['vat_rate'])}%)", pre + finance.show(calc["vat"], cur)])
        tot.append([L["total"], pre + finance.show(calc["total"], cur)])
        blocks.append({"type": "totals", "items": tot})
        if not cur:
            missing.append(L["currency"])
    for key in ("notes", "terms"):
        if inv.get(key):
            blocks += [{"type": "heading", "level": 3, "text": L[key]}, {"type": "paragraph", "text": inv[key]}]
    blocks.append({"type": "signature", "items": [L["authorised"], L["received"]] if kind == "delivery_note" else [L["authorised"]]})
    build_docx({"title": inv.get("title") or L[kind], "blocks": blocks}, brand, out)
    shown = {k: [str(x) for x in v] if isinstance(v, list) else str(v) for k, v in calc.items()} if calc else None
    return {"missing": missing, "calculation": shown}


# -- workbooks and slides ----------------------------------------------------------
def build_xlsx(sheets: list[dict], brand: dict, out: Path) -> None:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    color = hex_color(brand.get("color") or "1E3A8A")
    for s in sheets:
        name = "".join(" " if c in "[]:*?/\\" else c for c in s.get("name") or "Sheet")[:31].strip() or "Sheet"
        ws = wb.create_sheet(name)
        rows = s.get("rows") or []
        fill_sheet(ws, rows, color)
        if s.get("total_columns") and rows:
            n = len(rows)
            ws.cell(n + 1, 1, "Total").font = Font(bold=True)
            for col in s["total_columns"]:
                j = openpyxl.utils.column_index_from_string(col)
                c = ws.cell(n + 1, j, f"=SUM({get_column_letter(j)}2:{get_column_letter(j)}{n})")
                c.font, c.number_format = Font(bold=True), "#,##0.00"
    if not wb.worksheets:
        raise DocError("bad_step", "A workbook needs at least one sheet.")
    wb.save(str(out))


def build_pptx(spec: dict, brand: dict, out: Path) -> None:
    spec = _fill_all(spec, brand)
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    color, font = hex_color(brand.get("color") or "1E3A8A"), brand.get("font") or "Calibri"
    ink = RGBColor.from_string(ink_on(color))
    s = prs.slides.add_slide(prs.slide_layouts[6])
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = RGBColor.from_string(color)
    if brand.get("logo_path"):
        s.shapes.add_picture(str(brand["logo_path"]), Inches(0.9), Inches(0.8), height=Inches(0.9))

    def box(text, top, h, size, bold):
        b = s.shapes.add_textbox(Inches(0.9), Inches(top), Inches(11.5), Inches(h))
        b.text_frame.word_wrap = True
        p = b.text_frame.paragraphs[0]
        set_ptext(p, text)
        f = p.runs[0].font
        f.size, f.bold, f.name = PPt(size), bold, font
        f.color.rgb = ink
    box(spec["title"], 2.5, 1.6, 40, True)
    if spec.get("subtitle"):
        box(spec["subtitle"], 4.2, 0.9, 20, False)
    for sl in spec.get("slides", []):
        s = prs.slides.add_slide(prs.slide_layouts[5])
        t = s.shapes.title
        t.left, t.top, t.width, t.height = Inches(0.8), Inches(0.5), Inches(11.7), Inches(0.95)
        p = t.text_frame.paragraphs[0]
        p.alignment = 1
        set_ptext(p, sl["title"])
        f = p.runs[0].font
        f.size, f.bold, f.name = PPt(28), True, font
        f.color.rgb = RGBColor.from_string(color)
        bullets, table, chart = sl.get("bullets") or [], sl.get("table"), sl.get("chart")
        top = 1.65
        if bullets:
            b = s.shapes.add_textbox(Inches(0.8), Inches(top), Inches(5.2 if table or chart else 11.7), Inches(5.2))
            b.text_frame.word_wrap = True
            size = 20 if len(bullets) <= 6 and max(map(len, bullets)) < 130 else 16
            for i, x in enumerate(bullets):
                p = b.text_frame.paragraphs[0] if i == 0 else b.text_frame.add_paragraph()
                set_ptext(p, f"•  {x}")
                p.space_after = PPt(12)
                p.runs[0].font.size, p.runs[0].font.name = PPt(size), font
                p.runs[0].font.color.rgb = RGBColor.from_string("1F2937")
        x, w = (6.3, 6.2) if bullets else (0.8, 11.7)
        if table:
            fill_table(s, table, Inches(x), Inches(top), Inches(w), color)
        if chart:
            ct = top + (0.45 * (len(table) + 1) if table else 0)
            add_chart(s, chart, Inches(x), Inches(ct), Inches(w), Inches(max(2.2, 6.9 - ct)), color)
        if sl.get("notes"):
            s.notes_slide.notes_text_frame.text = sl["notes"]
    prs.save(str(out))
    SlideFile(out)  # opens again, so a broken file never leaves this function
