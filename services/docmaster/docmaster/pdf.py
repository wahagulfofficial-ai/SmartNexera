"""PDF reading and editing.

Page work (merge, split, reorder, rotate) uses pypdf. Text changes use PDFium: the old text is taken out of the page
and new text is written in its place, so the change is real and the old words can't be copied out afterwards.
"""
import ctypes
import io
import re
import statistics
from pathlib import Path

import pdfplumber
import pypdfium2 as pdfium
import pypdfium2.raw as raw
from pypdf import PdfReader, PdfWriter, Transformation
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from .errors import DocError
from .textutil import ARABIC, find_all, is_rtl

FONT_DIRS = ["/usr/share/fonts/truetype", "/usr/share/fonts"]
_fonts: dict[str, bytes] = {}


def font_file(name: str) -> Path:
    for d in FONT_DIRS:
        for p in Path(d).rglob(f"{name}.ttf"):
            return p
    raise DocError("no_font", f"The font {name} is not installed on the server.")


def _face(original: str) -> str:
    n = original.lower()
    bold = "bold" in n or "black" in n or "heavy" in n or "semibold" in n
    ital = "italic" in n or "oblique" in n
    style = "BoldItalic" if bold and ital else "Bold" if bold else "Italic" if ital else "Regular"
    if any(k in n for k in ("times", "serif", "roman", "georgia", "garamond", "cambria")) and "sans" not in n:
        return f"LiberationSerif-{style}"
    if any(k in n for k in ("courier", "mono", "consol")):
        return f"LiberationMono-{style}"
    if "calibri" in n or "carlito" in n:
        return f"Carlito-{style}"
    return f"LiberationSans-{style}"


def open_pdf(path: Path) -> pdfium.PdfDocument:
    try:
        doc = pdfium.PdfDocument(str(path))
        if len(doc) == 0:
            raise DocError("empty", "This PDF has no pages.")
        return doc
    except pdfium.PdfiumError as e:
        if "password" in str(e).lower():
            raise DocError("password", "This PDF is protected with a password. Remove the password and upload it again.") from e
        raise DocError("corrupt", "This PDF is damaged and can't be opened.") from e


def page_count(path: Path) -> int:
    doc = open_pdf(path)
    try:
        return len(doc)
    finally:
        doc.close()


def pages(path: Path, limit: int = 300) -> list[dict]:
    """Text lines and tables per page. `scanned` marks a page that is a picture without text."""
    out = []
    open_pdf(path).close()
    with pdfplumber.open(str(path)) as pdf:
        for i, page in enumerate(pdf.pages[:limit]):
            text = page.extract_text(x_tolerance=1.5) or ""
            if ARABIC.search(text):
                text = _pdfium_text(path, i) or text
            tables = [[[(c or "").strip() for c in r] for r in t] for t in page.extract_tables() if len(t) > 1 and len(t[0]) > 1]
            out.append({"id": f"page{i + 1}", "type": "page", "text": text.strip(), "tables": tables,
                        "scanned": len(text.strip()) < 15 and len(page.images) > 0})
            page.close()
    return out


def _pdfium_text(path: Path, index: int) -> str:
    doc = open_pdf(path)
    try:
        return doc[index].get_textpage().get_text_range().replace("\r\n", "\n")
    finally:
        doc.close()


def render(path: Path, index: int, dpi: int = 200):
    doc = open_pdf(path)
    try:
        page = doc[index]
        w, h = page.get_size()
        scale = min(dpi / 72, 5000 / max(w, h))
        return page.render(scale=scale).to_pil().convert("RGB")
    finally:
        doc.close()


def replace_text(path: Path, find: str, new: str, match_case=True, whole=False) -> tuple[int, list[str]]:
    """Real text replacement. Returns how many places changed, and warnings about the look."""
    if ARABIC.search(find + new):
        raise DocError("pdf_arabic", "Arabic and Urdu text can't be edited safely inside a PDF, because the letters would come apart. Convert the PDF to Word first, then make the change there.")
    doc = open_pdf(path)
    warnings: list[str] = []
    total = 0
    loaded: dict[str, object] = {}
    keep = []
    try:
        for pno in range(len(doc)):
            page = doc[pno]
            guard = 0
            done_until = -1
            while guard < 500:
                guard += 1
                hit = _next_hit(page, find, match_case, whole, done_until)
                if hit is None:
                    break
                done_until = _apply(doc, page, hit, new, loaded, keep, warnings, pno)
                total += 1
            if guard > 1:
                if not raw.FPDFPage_GenerateContent(page.raw):
                    raise DocError("pdf_edit", "This PDF could not be changed. Convert it to Word to edit it.")
            page.close()
        if total:
            buf = io.BytesIO()
            doc.save(buf)
            path.write_bytes(buf.getvalue())
    finally:
        doc.close()
    return total, sorted(set(warnings))


def _next_hit(page, find, match_case, whole, after):
    tp = page.get_textpage()
    n = tp.count_chars()
    chars = [chr(raw.FPDFText_GetUnicode(tp.raw, i) or 32) for i in range(n)]
    text = "".join(c if len(c) == 1 else " " for c in chars)
    for a, b in find_all(text, find, match_case, whole):
        if a <= after:
            continue
        objs: dict[int, object] = {}
        for i in range(a, b):
            o = raw.FPDFText_GetTextObject(tp.raw, i)
            if o:
                objs[ctypes.addressof(o.contents)] = o
        if not objs:
            continue
        # Everything those text objects draw, so nothing next to the match gets lost.
        idx = []
        for i in range(n):
            o = raw.FPDFText_GetTextObject(tp.raw, i)
            if o and ctypes.addressof(o.contents) in objs:
                idx.append(i)
        lo, hi = min(idx[0], a), max(idx[-1] + 1, b)
        return {"tp": tp, "text": text, "a": a, "b": b, "lo": lo, "hi": hi, "objs": list(objs.values())}
    return None


def _apply(doc, page, hit, new, loaded, keep, warnings, pno) -> int:
    tp, first = hit["tp"], hit["objs"][0]
    segment = hit["text"][hit["lo"]:hit["hi"]]
    if "\n" in segment.strip("\r\n") or "\r" in segment.strip("\r\n"):
        warnings.append(f"Page {pno + 1}: a change crossed a line break and was written on one line.")
    before = hit["text"][hit["lo"]:hit["a"]]
    after = hit["text"][hit["b"]:hit["hi"]]
    clean = re.sub(r"[\r\n]+", " ", before + new + after)
    # look of the old text
    size = raw.FPDFText_GetFontSize(tp.raw, hit["a"]) or 10
    buf = ctypes.create_string_buffer(256)
    flags = ctypes.c_int()
    raw.FPDFText_GetFontInfo(tp.raw, hit["a"], buf, 256, flags)
    face = _face(buf.value.decode("latin-1", "ignore"))
    weight = raw.FPDFText_GetFontWeight(tp.raw, hit["a"])
    if weight >= 600 and "Bold" not in face:
        face = face.replace("Regular", "Bold").replace("-Italic", "-BoldItalic")
    r, g, b_, al = (ctypes.c_uint() for _ in range(4))
    raw.FPDFPageObj_GetFillColor(first, r, g, b_, al)
    m = raw.FS_MATRIX()
    raw.FPDFPageObj_GetMatrix(first, m)
    ends = [ctypes.c_float() for _ in range(4)]
    right = 0.0
    for o in hit["objs"]:
        raw.FPDFPageObj_GetBounds(o, *ends)
        right = max(right, ends[2].value)
    # free space until the next text on the same line, or the page edge
    x0, y0 = m.e, m.f
    limit = page.get_size()[0] - 18
    box = [ctypes.c_double() for _ in range(4)]
    for i in range(tp.count_chars()):
        if hit["lo"] <= i < hit["hi"]:
            continue
        raw.FPDFText_GetCharBox(tp.raw, i, *box)
        left, _, bottom, top = (v.value for v in box)
        if left >= right - 0.5 and bottom <= y0 + size * 0.5 and top >= y0 and chr(raw.FPDFText_GetUnicode(tp.raw, i) or 32).strip():
            limit = min(limit, left - 2)
    tp.close()
    for o in hit["objs"]:
        raw.FPDFPage_RemoveObject(page.raw, o)
        raw.FPDFPageObj_Destroy(o)
    if clean.strip():
        if face not in loaded:
            data = _fonts.setdefault(face, font_file(face).read_bytes())
            arr = (ctypes.c_uint8 * len(data)).from_buffer_copy(data)
            keep.append(arr)
            loaded[face] = raw.FPDFText_LoadFont(doc.raw, arr, len(data), raw.FPDF_FONT_TRUETYPE, 1)
        obj = raw.FPDFPageObj_CreateTextObj(doc.raw, loaded[face], ctypes.c_float(1.0))
        enc = (clean.rstrip() + "\x00").encode("utf-16-le")
        raw.FPDFText_SetText(obj, ctypes.cast(ctypes.create_string_buffer(enc), raw.FPDF_WIDESTRING))
        raw.FPDFPageObj_SetFillColor(obj, r.value, g.value, b_.value, al.value or 255)
        # `size` is already the size on the page, so only the direction of the old matrix is kept.
        k = (m.a ** 2 + m.b ** 2) ** 0.5 or 1
        raw.FPDFPageObj_Transform(obj, size * m.a / k, size * m.b / k, -size * m.b / k, size * m.a / k, x0, y0)
        raw.FPDFPageObj_GetBounds(obj, *ends)
        width = ends[2].value - x0
        if m.b == 0 and width > limit - x0 > 0:
            shrink = max((limit - x0) / width, 0.7)
            raw.FPDFPageObj_Transform(obj, shrink, 0, 0, shrink, x0 * (1 - shrink), y0 * (1 - shrink))
            warnings.append(f"Page {pno + 1}: the new text is longer than the old, so it was made smaller to fit." if shrink > 0.7
                            else f"Page {pno + 1}: the new text is much longer than the old and may touch the text next to it.")
        raw.FPDFPage_InsertObject(page.raw, obj)
    raw.FPDFPage_GenerateContent(page.raw)
    # The new text is now last on the page. Skip past it so a replacement that contains the search text ends.
    tp2 = page.get_textpage()
    n = tp2.count_chars()
    text = "".join(chr(raw.FPDFText_GetUnicode(tp2.raw, i) or 32) for i in range(n))
    tp2.close()
    at = text.find(clean.strip(), max(0, hit["lo"] - 2)) if clean.strip() else -1
    return at + len(before.lstrip()) + len(new) - 1 if at >= 0 and new else hit["lo"] - 1


# -- pages ----------------------------------------------------------------------
def _reader(path: Path) -> PdfReader:
    r = PdfReader(str(path))
    if r.is_encrypted and not r.decrypt(""):
        raise DocError("password", "This PDF is protected with a password. Remove the password and upload it again.")
    return r


def _write(w: PdfWriter, out: Path) -> None:
    buf = io.BytesIO()
    w.write(buf)
    out.write_bytes(buf.getvalue())


def merge(paths: list[Path], out: Path) -> None:
    w = PdfWriter()
    for p in paths:
        w.append(_reader(p))
    _write(w, out)


def select(path: Path, order: list[int], out: Path) -> None:
    r = _reader(path)
    if not order:
        raise DocError("bad_step", "No pages were chosen.")
    bad = [p for p in order if not 1 <= p <= len(r.pages)]
    if bad:
        raise DocError("bad_step", f"This PDF has {len(r.pages)} pages, so page {bad[0]} doesn't exist.")
    w = PdfWriter()
    for p in order:
        w.add_page(r.pages[p - 1])
    _write(w, out)


def rotate(path: Path, which: list[int], degrees: int) -> None:
    r = _reader(path)
    w = PdfWriter(clone_from=r)
    for i, p in enumerate(w.pages):
        if not which or i + 1 in which:
            p.rotate(degrees)
    _write(w, path)


def _register(face: str) -> str:
    if face not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(face, str(font_file(face))))
    return face


def _shape(text: str) -> tuple[str, str]:
    """Text ready to draw, with its font. Arabic letters are joined and put in reading order."""
    if ARABIC.search(text):
        import arabic_reshaper
        from bidi.algorithm import get_display
        return get_display(arabic_reshaper.reshape(text)), _register("Amiri-Regular")
    return text, _register("LiberationSans-Regular")


def stamp(path: Path, header=None, footer=None, page_numbers=False, watermark=None, logo: Path | None = None, border=None) -> None:
    r = _reader(path)
    w = PdfWriter(clone_from=r)
    total = len(w.pages)
    for i, page in enumerate(w.pages):
        page.transfer_rotation_to_content()
        W, H = float(page.mediabox.width), float(page.mediabox.height)
        ox, oy = float(page.mediabox.left), float(page.mediabox.bottom)
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=(W, H))
        if watermark:
            t, f = _shape(watermark)
            c.saveState()
            c.translate(W / 2, H / 2)
            c.rotate(45)
            c.setFillColor(HexColor("#64748B"), alpha=0.16)
            size = min(90, 0.95 * (W ** 2 + H ** 2) ** 0.5 * 0.75 / max(1, pdfmetrics.stringWidth(t, f, 1)))
            c.setFont(f, size)
            c.drawCentredString(0, -size / 3, t)
            c.restoreState()
        c.setFillColor(HexColor("#475569"))
        if header:
            t, f = _shape(header)
            c.setFont(f, 9)
            c.drawCentredString(W / 2, H - 22, t)
        parts = [x for x in (footer, f"Page {i + 1} of {total}" if page_numbers else None) if x]
        for k, line in enumerate(reversed(parts)):
            t, f = _shape(line)
            c.setFont(f, 9)
            c.drawCentredString(W / 2, 16 + 12 * k, t)
        if logo and i == 0:
            img = ImageReader(str(logo))
            iw, ih = img.getSize()
            lw = min(110, W * 0.2)
            c.drawImage(img, 28, H - 24 - lw * ih / iw, lw, lw * ih / iw, mask="auto")
        if border:
            c.setStrokeColor(HexColor("#" + border.lstrip("#")))
            c.setLineWidth(1)
            c.rect(14, 10, W - 28, H - 20)
        c.save()
        over = PdfReader(io.BytesIO(buf.getvalue())).pages[0]
        page.merge_transformed_page(over, Transformation().translate(ox, oy))
    _write(w, path)


# -- PDF to editable blocks --------------------------------------------------------
def to_blocks(path: Path) -> list[dict]:
    """Rebuilds headings, paragraphs and tables from a PDF. The layout is approximate by nature."""
    out: list[dict] = []
    with pdfplumber.open(str(path)) as pdf:
        for n, page in enumerate(pdf.pages):
            if n:
                out.append({"type": "page_break"})
            found = [t for t in page.find_tables() if len(t.rows) > 1 and len(t.rows[0].cells) > 1]
            boxes = [t.bbox for t in found]

            def outside(o, boxes=boxes):
                y, x = (o["top"] + o["bottom"]) / 2, (o["x0"] + o["x1"]) / 2
                return not any(b[0] <= x <= b[2] and b[1] <= y <= b[3] for b in boxes)
            body = page.filter(lambda o: o["object_type"] != "char" or outside(o)) if boxes else page
            lines = body.extract_text_lines(x_tolerance=1.5, return_chars=True)
            sizes = [c["size"] for ln in lines for c in ln["chars"]]
            base = statistics.median(sizes) if sizes else 10
            items = [(t.bbox[1], {"type": "table", "rows": [[(c or "").replace("\n", " ").strip() for c in r] for r in t.extract()]}) for t in found]
            para = None
            prev = None
            for ln in lines:
                size = statistics.median(c["size"] for c in ln["chars"])
                bold = sum("bold" in c["fontname"].lower() for c in ln["chars"]) > len(ln["chars"]) / 2
                text = _logical(ln["text"])
                gap = ln["top"] - prev["bottom"] if prev else 99
                same = prev and abs(size - prev["size"]) < 0.6 and bold == prev["bold"] and gap < size * 0.75 and prev["x1"] > page.width * 0.72 and not re.match(r"^\s*([•●▪\-–]|\d+[.)])\s", text)
                if same and para and para["type"] == "paragraph":
                    para["text"] += " " + text
                elif size >= base * 1.25 and len(text) < 120:
                    para = {"type": "heading", "level": 1 if size >= base * 1.6 else 2, "text": text}
                    items.append((ln["top"], para))
                else:
                    mid = (ln["x0"] + ln["x1"]) / 2
                    centred = abs(mid - page.width / 2) < 12 and ln["x0"] > page.width * 0.25
                    para = {"type": "paragraph", "text": text, "bold": bold, "size": round(size * 2) / 2, **({"align": "center"} if centred else {})}
                    items.append((ln["top"], para))
                prev = {"bottom": ln["bottom"], "x1": ln["x1"], "size": size, "bold": bold}
            out += [b for _, b in sorted(items, key=lambda x: x[0])]
    return out


def _logical(text: str) -> str:
    """pdfplumber gives Arabic in drawing order; turn it back into reading order."""
    if is_rtl(text):
        import unicodedata
        from bidi.algorithm import get_display
        return unicodedata.normalize("NFKC", get_display(text))
    return text
