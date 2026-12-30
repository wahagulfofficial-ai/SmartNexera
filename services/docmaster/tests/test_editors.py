"""Every editor, on real files, checked by opening the saved file again with another reader."""
import openpyxl
import pytest
from docx import Document
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pypdf import PdfReader

from docmaster import convert, create, finance, ocr, ops, pdf
from docmaster.analyze import analyze
from docmaster.errors import DocError
from docmaster.execute import Desk


def desk(tmp_path, **files):
    d = Desk(tmp_path, {"company_name": "Wahat Test", "color": "0F766E"})
    for k, p in files.items():
        d.add(k, p, p.name)
    return d


def do(d, fid, op, **args):
    return d.run(fid, ops.parse(op, args))


def words(path):
    d = Document(path)
    return "\n".join([p.text for p in d.paragraphs] + ["\t".join(c.text for c in r.cells) for t in d.tables for r in t.rows])


def test_word_replace_across_runs_and_footer(tmp_path, invoice):
    f = invoice()
    d = desk(tmp_path, f1=f)
    assert "2 place" in do(d, "f1", "replace_text", find="Al Noor Trading LLC", new="Gulf Star WLL")
    d.flush(d.files["f1"])
    doc = Document(f)
    p = doc.paragraphs[2]
    assert p.text == "Customer: Gulf Star WLL" and p.runs[1].bold
    assert doc.sections[0].footer.paragraphs[0].text == "Gulf Star WLL"


def test_word_add_item_and_recalculate(tmp_path, invoice):
    f = invoice()
    d = desk(tmp_path, f1=f)
    do(d, "f1", "add_table_rows", table="t0", after_row=2, rows=[["Belt", "3", "33.35", ""]])
    msg = do(d, "f1", "recalculate_table", table="t0", qty_col=1, price_col=2, amount_col=3, first_row=1, last_row=3, subtotal_row=4, vat_row=5, total_row=6, vat_rate="15")
    d.flush(d.files["f1"])
    t = [[c.text for c in r.cells] for r in Document(f).tables[0].rows]
    assert t[3] == ["Belt", "3", "33.35", "100.05"]
    assert [t[4][3], t[5][3], t[6][3]] == ["1,200.05", "180.01", "1,380.06"]
    assert t[5][2] == "VAT 15%"
    assert "1,380.06" in msg
    a = analyze(f, "invoice.docx")
    assert a["money"] == {"tables_checked": 1, "problems": []}


def test_word_recalculate_adds_missing_rows_in_order(tmp_path):
    f = tmp_path / "q.docx"
    create.build_docx({"title": "Quote", "blocks": [{"type": "table", "rows": [["Item", "Qty", "Price", "Amount"], ["A", "2", "100", ""], ["", "", "Total", ""]]}]}, {}, f)
    d = desk(tmp_path, f1=f)
    tid = next(b["id"] for b in analyze(f, "q.docx")["outline"] if b["type"] == "table" and b["rows"][0][0] == "Item")
    do(d, "f1", "recalculate_table", table=tid, qty_col=1, price_col=2, amount_col=3, first_row=1, last_row=1, total_row=2, vat_rate="5", discount_percent="10")
    rows = d.editor(d.files["f1"]).table_rows(tid)
    assert [r[2] for r in rows[2:]] == ["Subtotal", "Discount (10%)", "VAT (5%)", "Total"]
    assert [finance.parse_money(r[3]) for r in rows[2:]] == [200, 20, 9, 189]


def test_word_unclear_vat_is_not_guessed(tmp_path, invoice):
    d = desk(tmp_path, f1=invoice())
    with pytest.raises(DocError) as e:
        do(d, "f1", "recalculate_table", table="t0", qty_col=1, price_col=2, amount_col=3, first_row=1, last_row=2, vat_row=4, total_row=5)
    assert e.value.code == "ambiguous"


def test_wrong_total_is_reported(invoice):
    a = analyze(invoice("1,200.00"), "invoice.docx")
    assert a["type"] == "invoice" and a["financial"]
    assert a["money"]["problems"] and "1,200.00" in a["money"]["problems"][0]


def test_word_look(tmp_path, invoice):
    f = invoice()
    d = desk(tmp_path, f1=f)
    logo = tmp_path / "logo.png"
    Image.new("RGB", (200, 80), "teal").save(logo)
    d.brand["logo_path"] = logo
    do(d, "f1", "add_logo", width_cm=3)
    do(d, "f1", "page_setup", orientation="landscape", size="a4", margins_cm=2, border="0F766E")
    do(d, "f1", "format_text", targets=["body"], font="Calibri", size=11, color="#333333")
    do(d, "f1", "restyle_table", table="t0")
    do(d, "f1", "header_footer", header="Head", footer="Foot", page_numbers=True)
    do(d, "f1", "insert_paragraph", after="p1", text="New line")
    do(d, "f1", "delete_blocks", targets=["p3"])
    do(d, "f1", "insert_table", after="p2", rows=[["A", "B"], ["1", "2"]])
    d.flush(d.files["f1"])
    doc = Document(f)
    assert len(doc.inline_shapes) == 1 and len(doc.tables) == 2
    s = doc.sections[0]
    assert s.page_width > s.page_height
    assert "New line" in words(f) and "Date:" not in words(f)
    assert pdf.page_count(convert.preview(f, tmp_path)) == 1


def test_merge_word_and_mixed_pdf(tmp_path, invoice):
    a = invoice()
    b = tmp_path / "b.docx"
    create.build_docx({"title": "Second file", "blocks": [{"type": "bullets", "items": ["one", "two"]}]}, {}, b)
    d = desk(tmp_path, f1=a, f2=b)
    do(d, None, "merge_files", files=["f1", "f2"], new_file="m1", name="Joined", to="docx")
    do(d, None, "merge_files", files=["f2", "f1"], new_file="m2", name="Joined", to="pdf")
    assert "INV-1042" in words(d.files["m1"].path) and "Second file" in words(d.files["m1"].path)
    r = PdfReader(d.files["m2"].path)
    assert len(r.pages) == 2 and "Second file" in r.pages[0].extract_text()


@pytest.fixture
def book(tmp_path):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sales"
    for r in [["Item", "Qty", "Price", "Total"], ["Fan", 2, 10.5, "=B2*C2"], ["Pump", 1, 300, "=B3*C3"], ["Fan", 2, 10.5, "=B4*C4"], ["Sum", None, None, "=SUM(D2:D4)"]]:
        ws.append(r)
    wb.create_sheet("Notes")["A1"] = "=Sales!D5"
    f = tmp_path / "book.xlsx"
    wb.save(f)
    return f


def test_excel_edits_keep_formulas_right(tmp_path, book):
    d = desk(tmp_path, f1=book)
    do(d, "f1", "add_sheet_rows", sheet="Sales", after_row=4, rows=[["Valve", "4", "25", "=B5*C5"]])
    do(d, "f1", "set_cells", sheet="Sales", cells={"B3": "2"})
    do(d, "f1", "format_cells", sheet="Sales", range="D2:D6", number_format="#,##0.00", bold=True)
    do(d, "f1", "add_sheet_chart", sheet="Sales", kind="bar", title="Totals", labels="A1:A5", values="D1:D5")
    d.flush(d.files["f1"])
    f = openpyxl.load_workbook(book)
    v = openpyxl.load_workbook(book, data_only=True)
    assert f["Sales"]["D6"].value == "=SUM(D2:D5)" and f["Notes"]["A1"].value == "=Sales!D6"
    assert v["Sales"]["D6"].value == 742 and v["Notes"]["A1"].value == 742
    assert len(f["Sales"]._charts) == 1


def test_excel_duplicates_and_sort(tmp_path, book):
    d = desk(tmp_path, f1=book)
    do(d, "f1", "delete_sheet_rows", sheet="Sales", rows=[5])
    assert "1" in do(d, "f1", "remove_duplicates", sheet="Sales", columns=["A", "B", "C"])
    do(d, "f1", "sort_rows", sheet="Sales", column="C", descending=True)
    d.flush(d.files["f1"])
    v = openpyxl.load_workbook(book, data_only=True)["Sales"]
    assert [[c.value for c in r] for r in v.iter_rows(min_row=2, max_row=3)] == [["Pump", 1, 300, 300], ["Fan", 2, 10.5, 21]]


@pytest.mark.parametrize("bad", ["=WEBSERVICE(\"http://x\")", "=HYPERLINK(\"http://x\",\"a\")", "=cmd|'/c calc'!A1"])
def test_excel_refuses_dangerous_formulas(tmp_path, book, bad):
    with pytest.raises(DocError):
        do(desk(tmp_path, f1=book), "f1", "set_cells", cells={"A1": bad})


def test_slides(tmp_path):
    f = tmp_path / "s.pptx"
    create.build_pptx({"title": "Deck", "slides": [{"title": "One", "bullets": ["a", "b"]}, {"title": "Two", "table": [["K", "V"], ["x", "1"]]}]}, {}, f)
    d = desk(tmp_path, f1=f)
    o = d.editor(d.files["f1"]).outline()
    do(d, "f1", "add_slide", after=o[0]["id"], slide={"title": "Chart", "chart": {"kind": "pie", "labels": ["a", "b"], "series": [{"name": "s", "values": [1, 2]}]}})
    do(d, "f1", "replace_text", find="Two", new="Second")
    do(d, "f1", "delete_slides", slides=[o[1]["id"]])
    do(d, "f1", "format_slides", slides=["all"], font="Calibri", title_color="0F766E")
    d.flush(d.files["f1"])
    p = Presentation(f)
    text = [" ".join(s.text_frame.text for s in sl.shapes if s.has_text_frame) for sl in p.slides]
    assert len(text) == 3 and "Chart" in text[1] and "Second" in text[2]
    assert any(s.has_chart for s in p.slides[1].shapes)


@pytest.fixture
def pdf_file(tmp_path, invoice):
    return convert.export(invoice(), "pdf", tmp_path)[0]


def test_pdf_text_is_really_replaced(tmp_path, pdf_file):
    d = desk(tmp_path, f1=pdf_file)
    do(d, "f1", "replace_text", find="INV-1042", new="INV-2042")
    t = PdfReader(d.files["f1"].path).pages[0].extract_text()
    assert "INV-2042" in t and "INV-1042" not in t
    with pytest.raises(DocError):
        do(d, "f1", "replace_text", find="nowhere", new="x")


def test_pdf_pages(tmp_path, pdf_file, invoice):
    d = desk(tmp_path, f1=pdf_file, f2=invoice())
    do(d, None, "merge_files", files=["f1", "f2", "f1"], new_file="m", name="M", to="pdf")
    do(d, "m", "watermark", text="DRAFT")
    do(d, "m", "header_footer", footer="Page foot", page_numbers=True)
    do(d, "m", "rotate_pages", pages=[1], degrees=90)
    do(d, "m", "select_pages", pages=[3, 1])
    r = PdfReader(d.files["m"].path)
    assert len(r.pages) == 2 and r.pages[1].rotation == 90
    assert "DRAFT" in r.pages[0].extract_text() and "Page foot" in r.pages[0].extract_text()


def test_pdf_to_word_and_excel(tmp_path, pdf_file):
    x, _ = convert.export(pdf_file, "xlsx", tmp_path)
    vals = [c.value for r in openpyxl.load_workbook(x).worksheets[0].iter_rows() for c in r]
    assert 600 in vals and "Compressor oil" in vals
    w, notes = convert.export(pdf_file, "docx", tmp_path)
    assert "Al Noor Trading LLC" in words(w) and "Compressor oil" in words(w) and notes


def scan(tmp_path, lines, font="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", name="scan.png"):
    im = Image.new("RGB", (1400, 140 + 90 * len(lines)), "white")
    dr = ImageDraw.Draw(im)
    for i, t in enumerate(lines):
        dr.text((80, 60 + 90 * i), t, "black", ImageFont.truetype(font, 44))
    im.save(tmp_path / name)
    return tmp_path / name


def test_total_on_a_dark_band_is_read():
    from PIL import Image, ImageDraw, ImageFont
    f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 34)
    img = Image.new("RGB", (1200, 420), "white")
    d = ImageDraw.Draw(img)
    d.text((60, 60), "Subtotal 2,501.00", font=f, fill="black")
    d.rectangle((40, 180, 1160, 260), fill="#1e3a8a")
    d.text((60, 200), "Total QAR 2,626.05", font=f, fill="white")
    d.text((60, 320), "Thank you", font=f, fill="black")
    text = ocr.read(img)["text"]
    assert "2,501.00" in text and "2,626.05" in text and "Thank you" in text


def test_scan_is_read_with_confidence(tmp_path):
    f = scan(tmp_path, ["INVOICE No 5521", "Customer: Gulf Star", "Total: 1,250.00"])
    a = analyze(f, "scan.png")
    assert "5521" in a["text"] and "1,250.00" in a["text"]
    assert a["scan"]["confidence"] > 60 and any("Check names" in w for w in a["warnings"])
    p, _ = convert.export(f, "pdf", tmp_path)
    assert pdf.pages(p)[0]["scanned"]
    w, notes = convert.export(p, "docx", tmp_path)
    assert "5521" in words(w) and "confidence" in notes[0]


@pytest.mark.parametrize("ext,to", [("odt", "docx"), ("rtf", "docx"), ("txt", "docx"), ("md", "docx"), ("doc", "docx")])
def test_word_family_in(tmp_path, invoice, ext, to):
    from docmaster import office
    src = office.convert(invoice(), ext, tmp_path / "x") if ext in ("odt", "rtf", "doc") else convert.export(invoice(), ext, tmp_path)[0]
    made, _ = convert.to_working(src, ext, tmp_path / "x" if ext != "txt" and ext != "md" else tmp_path)
    assert made.suffix == ".docx" and "INV-1042" in words(made) and "Compressor oil" in words(made)


@pytest.mark.parametrize("ext", ["ods", "csv", "xls"])
def test_excel_family_in(tmp_path, book, ext):
    from docmaster import office
    (tmp_path / "x").mkdir()
    src = convert.export(book, "csv", tmp_path)[0] if ext == "csv" else office.convert(book, ext, tmp_path / "x")
    made, _ = convert.to_working(src, ext, tmp_path / "x")
    assert openpyxl.load_workbook(made, data_only=True).worksheets[0]["A3"].value == "Pump"


@pytest.mark.parametrize("ext", ["odp", "ppt"])
def test_slides_in(tmp_path, ext):
    from docmaster import office
    f = tmp_path / "s.pptx"
    create.build_pptx({"title": "Deck", "slides": [{"title": "One", "bullets": ["alpha"]}]}, {}, f)
    (tmp_path / "x").mkdir()
    made, _ = convert.to_working(office.convert(f, ext, tmp_path / "x"), ext, tmp_path / "x")
    assert "alpha" in analyze(made, "s.pptx")["text"]


def test_arabic_document(tmp_path):
    f = tmp_path / "ar.docx"
    create.invoice({"kind": "quotation", "language": "ar", "customer": {"name": "شركة النور"}, "items": [{"description": "صيانة مكيفات", "quantity": "3", "unit_price": "250"}], "vat_rate": "5", "currency": "QAR"}, {"company_name": "الواحة"}, f)
    a = analyze(f, "ar.docx")
    assert a["language"] == "ar" and a["type"] == "quotation" and "787.50" in a["text"] and not a["money"]["problems"]
    d = desk(tmp_path, f1=f)
    do(d, "f1", "replace_text", find="شركة النور", new="مؤسسة الخليج")
    d.flush(d.files["f1"])
    assert "مؤسسة الخليج" in words(f)


def test_big_workbook(tmp_path):
    wb = openpyxl.Workbook()
    for i in range(15000):
        wb.active.append([f"Item {i}", i, i * 2])
    f = tmp_path / "big.xlsx"
    wb.save(f)
    a = analyze(f, "big.xlsx")
    assert any("is long" in w for w in a["warnings"])


def test_invoice_never_invents(tmp_path):
    r = create.invoice({"kind": "invoice", "customer": {}, "items": [{"description": "x", "quantity": "1", "unit_price": "9.99"}]}, {}, tmp_path / "i.docx")
    assert {"Invoice No.", "Date"} & set(r["missing"]) or len(r["missing"]) >= 2
    assert "To be completed" in words(tmp_path / "i.docx")
    with pytest.raises(DocError):
        finance.totals([{"quantity": "abc", "unit_price": "1"}])
