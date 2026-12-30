"""Document Analyzer: reads any supported file and says what it is, what is in it and what looks wrong."""
import re
from pathlib import Path

from . import finance, ocr, pdf
from .excel import ExcelFile
from .formats import family
from .slides import SlideFile
from .textutil import language_of
from .word import WordFile

TYPES = [
    ("quotation", r"\b(quotation|quote no|price offer|proforma)\b|عرض سعر|عرض أسعار"),
    ("purchase_order", r"\b(purchase order|p\.?o\.? (no|number))\b|أمر شراء"),
    ("delivery_note", r"\b(delivery (note|order))\b|إشعار تسليم|سند تسليم"),
    ("receipt", r"\b(receipt (no|voucher)|cash receipt|payment receipt|^receipt)\b|سند قبض|إيصال"),
    ("invoice", r"\binvoice\b|فاتورة"),
    ("boq", r"\b(bill of quantities|boq)\b|جدول الكميات"),
    ("contract", r"\b(agreement|contract|hereinafter|party of the first)\b|عقد|اتفاقية"),
    ("payslip", r"\b(salary certificate|payslip|salary slip)\b|شهادة راتب"),
    ("minutes", r"\b(minutes of (the )?meeting|meeting minutes)\b|محضر اجتماع"),
    ("method_statement", r"\bmethod statement\b"),
    ("price_list", r"\b(price list|catalogue|catalog)\b|قائمة الأسعار"),
    ("resume", r"\b(curriculum vitae|resume|work experience)\b|السيرة الذاتية"),
    ("report", r"\breport\b|تقرير"),
    ("letter", r"\b(dear (sir|madam|mr|ms)|yours (sincerely|faithfully)|to whom it may concern)\b|تحية طيبة"),
]
FINANCIAL = {"invoice", "quotation", "purchase_order", "receipt", "boq", "price_list"}
NEEDED = {
    "invoice": [("an invoice number", r"(invoice|inv)\s*(no|number|#|\.)|رقم الفاتورة|الرقم"), ("a date", r"\bdate\b|التاريخ"), ("a total", r"\btotal\b|الإجمالي|المجموع")],
    "quotation": [("a quotation number", r"(quot\w*|ref\w*|offer)\s*(no|number|#|\.)|رقم العرض|الرقم"), ("a date", r"\bdate\b|التاريخ"), ("a total", r"\btotal\b|الإجمالي|المجموع")],
}


def outline_text(outline: list[dict]) -> str:
    out = []
    for b in outline:
        if b["type"] == "table":
            out += ["\t".join(r) for r in b["rows"]]
        elif b["type"] == "sheet":
            out += ["\t".join(str(v).split(" -> ")[-1] for v in r.values()) for r in b["cells"]]
        elif b["type"] == "slide":
            for s in b["shapes"]:
                out.append(s.get("text") or "\n".join("\t".join(r) for r in s.get("rows", [])))
        else:
            out.append(b.get("text", ""))
    return "\n".join(x for x in out if x)


def tables_of(outline: list[dict], excel: ExcelFile | None = None) -> list[tuple[str, list[list[str]]]]:
    if excel is not None:
        return [(ws.title, excel.rows(ws, 2000)) for ws in excel.wb.worksheets]
    out = []
    for b in outline:
        if b["type"] == "table":
            out.append((b["id"], b["rows"]))
        elif b["type"] == "page":
            out += [(b["id"], t) for t in b["tables"]]
        elif b["type"] == "slide":
            out += [(s["id"], s["rows"]) for s in b["shapes"] if "rows" in s]
    return out


def join_split_tables(tables):
    """Totals often sit in their own table right under the items. Checked together, they can be compared."""
    out = []
    for where, rows in tables:
        if out and finance.columns(out[-1][1]) and not finance.columns(rows) and len(rows) <= 8 and rows and len(rows[0]) <= 3:
            out[-1] = (out[-1][0], out[-1][1] + rows)
        else:
            out.append((where, list(rows)))
    return out


def classify(text: str, name: str = "") -> str:
    head = text[:1500]
    for zone in (name.replace("_", " ").replace("-", " "), head[:250], head, text[:8000]):
        for kind, pat in TYPES:
            if re.search(pat, zone, re.I | re.M):
                return kind
    return "document"


def check_money(outline, excel=None) -> dict:
    checks, problems = 0, []
    for where, rows in join_split_tables(tables_of(outline, excel)):
        r = finance.check_table(rows, f"{where}, " if len(tables_of(outline, excel)) > 1 else "")
        if r:
            checks += 1
            problems += r["problems"]
    return {"tables_checked": checks, "problems": problems[:30]}


def analyze(path: Path, name: str, notes: list[str] | None = None) -> dict:
    """`path` is a working copy: docx, xlsx, pptx, pdf or a picture."""
    fam = family(path.suffix[1:].lower())
    warnings = list(notes or [])
    excel = scan = None
    pages = None
    if fam == "docx":
        outline = WordFile(path).outline()
    elif fam == "xlsx":
        excel = ExcelFile(path)
        outline = excel.outline()
        if excel.at_risk:
            warnings.append(f"This workbook contains {', '.join(excel.at_risk)}. Editing the workbook here can lose them, so check the edited copy.")
        for b in outline:
            if b["more_rows"]:
                warnings.append(f"“{b['id']}” is long: the AI sees the first {len(b['cells'])} rows. Sorting, totals and duplicates still use every row.")
    elif fam == "pptx":
        outline = SlideFile(path).outline()
        pages = len(outline)
    elif fam == "pdf":
        outline = pdf.pages(path)
        pages = pdf.page_count(path)
        scans = [i for i, p in enumerate(outline) if p["scanned"]]
        if scans:
            read = ocr.read_pdf(path, scans)
            for i, r in read.items():
                outline[i]["text"], outline[i]["ocr"] = r["text"], r["confidence"]
            scan = {"pages": len(read), "confidence": min((r["confidence"] for r in read.values()), default=0),
                    "uncertain": [{**u, "page": i + 1} for i, r in read.items() for u in r["uncertain"]][:40]}
            if len(scans) > len(read):
                warnings.append(f"{len(scans) - len(read)} scanned page(s) were not read, because of the page limit.")
    else:
        reads = [ocr.read(f) for f in ocr.load_image(path)]
        outline = [{"id": f"page{i + 1}", "type": "page", "text": r["text"], "tables": [], "scanned": True, "ocr": r["confidence"]} for i, r in enumerate(reads)]
        pages = len(reads)
        scan = {"pages": len(reads), "confidence": min(r["confidence"] for r in reads), "uncertain": [{**u, "page": i + 1} for i, r in enumerate(reads) for u in r["uncertain"]][:40]}
    text = outline_text(outline)
    kind = classify(text, name)
    if scan:
        warnings.append(f"The text was read from a scan or picture with {scan['confidence']}% confidence. Check names and figures against the original.")
    if not text.strip():
        warnings.append("No readable text was found.")
    missing = [label for label, pat in NEEDED.get(kind, []) if not re.search(pat, text, re.I)]
    return {
        "format": fam, "type": kind, "financial": kind in FINANCIAL, "language": language_of(text), "pages": pages,
        "words": len(text.split()), "tables": sum(1 for _, r in tables_of(outline, excel) if len(r) > 1),
        "warnings": warnings, "missing": missing, "money": check_money(outline, excel), "scan": scan, "outline": outline, "text": text,
    }
