"""Proves that this machine can really do the work: `python -m docmaster.selftest`.

The Docker build runs it, so an image where LibreOffice, a font or an OCR language is missing never goes online.
"""
import tempfile
from pathlib import Path

import pytesseract
import pypdfium2 as pdfium

from . import convert, ocr, ops
from .execute import Desk


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="dm-") as tmp:
        work = Path(tmp)
        desk = Desk(work, {"company_name": "Test"})
        desk.run(None, ops.parse("create_invoice", {"new_file": "n1", "name": "فاتورة", "kind": "invoice", "language": "ar", "number": "T-1", "vat_rate": "5",
                                                    "items": [{"description": "صيانة", "quantity": "2", "unit_price": "50"}]}))
        desk.run(None, ops.parse("create_workbook", {"new_file": "n2", "name": "Book", "sheets": [{"name": "S", "rows": [["A", "B"], ["x", "2"], ["y", "3"]], "total_columns": ["B"]}]}))
        for fid in ("n1", "n2"):
            it = desk.item(fid)
            desk.flush(it)
            pdf = convert.preview(it.path, work)
            assert pdf.read_bytes()[:5] == b"%PDF-", f"{it.ext} preview"
            if fid == "n1":
                page = pdfium.PdfDocument(pdf)[0].render(scale=2.5).to_pil()
        text = ocr.read(page)
        assert "105" in text["text"] and "\u0627\u0644" in text["text"], f"OCR read: {text}"
    missing = {"eng", "ara", "urd", "hin"} - set(pytesseract.get_languages())
    assert not missing, f"OCR languages missing: {missing}"
    print("selftest ok")


if __name__ == "__main__":
    main()
