"""Reads and edits real Word files with python-docx.

Every paragraph and table gets an id when the file is opened (p0, p1, ... and t0, t1, ...). Ids stay with their
paragraph while a plan runs, so removing p3 never makes a later step hit the wrong text.
"""
import copy
from pathlib import Path

import docx
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from docx.table import Table, _Row
from docx.text.paragraph import Paragraph

from .errors import DocError
from .textutil import find_all, is_rtl

ALIGN = {"left": WD_ALIGN_PARAGRAPH.LEFT, "right": WD_ALIGN_PARAGRAPH.RIGHT, "center": WD_ALIGN_PARAGRAPH.CENTER, "justify": WD_ALIGN_PARAGRAPH.JUSTIFY}
PAGE = {"a4": (21.0, 29.7), "letter": (21.59, 27.94), "a3": (29.7, 42.0), "a5": (14.8, 21.0)}


def hex_color(value: str) -> str:
    v = value.strip().lstrip("#").upper()
    if len(v) != 6 or any(c not in "0123456789ABCDEF" for c in v):
        raise DocError("bad_step", f"{value} is not a colour code.")
    return v


def ink_on(fill: str) -> str:
    r, g, b = (int(fill[i:i + 2], 16) for i in (0, 2, 4))
    return "FFFFFF" if (r * 299 + g * 587 + b * 114) / 1000 < 150 else "111827"


def _text_runs(p: Paragraph):
    """Runs that carry text, including those inside hyperlinks and content controls."""
    return [r for r in p._p.iter(qn("w:r")) if r.getparent().tag != qn("w:del")]


def _run_text(r) -> str:
    return "".join(t.text or "" if t.tag == qn("w:t") else "\t" if t.tag == qn("w:tab") else "\n" if t.tag in (qn("w:br"), qn("w:cr")) else ""
                   for t in r if t.tag in (qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")))


def _set_run_text(r, text: str) -> None:
    for t in list(r):
        if t.tag in (qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")):
            r.remove(t)
    for i, line in enumerate(text.split("\n")):
        if i:
            r.append(OxmlElement("w:br"))
        for j, part in enumerate(line.split("\t")):
            if j:
                r.append(OxmlElement("w:tab"))
            if part:
                t = OxmlElement("w:t")
                t.text = part
                t.set(qn("xml:space"), "preserve")
                r.append(t)


def para_text(p: Paragraph) -> str:
    return "".join(_run_text(r) for r in _text_runs(p))


def set_para_text(p: Paragraph, text: str) -> None:
    """New text in the look of the paragraph's first run with text. Pictures stay."""
    runs = [r for r in _text_runs(p) if _run_text(r)]
    if not runs:
        _set_run_text(p.add_run()._r, text)
    else:
        _set_run_text(runs[0], text)
        for r in runs[1:]:
            _set_run_text(r, "")
    fix_direction(p, text)


def replace_in_para(p: Paragraph, find: str, new: str, match_case: bool, whole: bool) -> int:
    """Replaces text even when Word split it over several runs, keeping each run's formatting."""
    runs = _text_runs(p)
    texts = [_run_text(r) for r in runs]
    spans = find_all("".join(texts), find, match_case, whole)
    for start, end in reversed(spans):
        pos, first = 0, True
        for i, t in enumerate(texts):
            a, b = max(start, pos), min(end, pos + len(t))
            if a < b:
                texts[i] = t[: a - pos] + (new if first else "") + t[b - pos:]
                first = False
            pos += len(t)
    if spans:
        for r, t in zip(runs, texts):
            if _run_text(r) != t:
                _set_run_text(r, t)
        fix_direction(p, "".join(texts))
    return len(spans)


def fix_direction(p: Paragraph, text: str) -> None:
    """Arabic and Urdu paragraphs read right to left, with runs marked for the complex-script font."""
    if not any(c.isalpha() for c in text):
        return
    rtl = is_rtl(text)
    ppr = p._p.get_or_add_pPr()
    bidi = ppr.find(qn("w:bidi"))
    if rtl and bidi is None:
        ppr.insert_element_before(OxmlElement("w:bidi"), "w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing", "w:jc", "w:outlineLvl", "w:rPr", "w:sectPr")
    elif not rtl and bidi is not None:
        ppr.remove(bidi)
    for r in _text_runs(p):
        rpr = r.get_or_add_rPr()
        el = rpr.find(qn("w:rtl"))
        if rtl and el is None:
            rpr.append(OxmlElement("w:rtl"))
        elif not rtl and el is not None:
            rpr.remove(el)
        if rtl:
            f = rpr.find(qn("w:rFonts"))
            if f is None:
                f = OxmlElement("w:rFonts")
                rpr.insert(0, f)
            if not f.get(qn("w:cs")):
                f.set(qn("w:cs"), "Arial")


def set_fonts(run_el, name: str | None = None, size: float | None = None, bold: bool | None = None, italic: bool | None = None, color: str | None = None):
    run = docx.text.run.Run(run_el, None)
    if name:
        run.font.name = name
        f = run_el.rPr.find(qn("w:rFonts"))
        for a in ("w:hAnsi", "w:cs", "w:ascii"):
            f.set(qn(a), name)
        for a in ("w:asciiTheme", "w:hAnsiTheme", "w:cstheme"):
            if f.get(qn(a)) is not None:
                del f.attrib[qn(a)]
    if size:
        run.font.size = Pt(size)
        cs = run_el.rPr.find(qn("w:szCs"))
        if cs is None:
            cs = OxmlElement("w:szCs")
            run_el.rPr.find(qn("w:sz")).addnext(cs)
        cs.set(qn("w:val"), str(int(size * 2)))
    if bold is not None:
        run.font.bold = bold
        run.font.cs_bold = bold
    if italic is not None:
        run.font.italic = italic
    if color:
        run.font.color.rgb = RGBColor.from_string(hex_color(color))


def shade(cell, fill: str) -> None:
    pr = cell._tc.get_or_add_tcPr()
    for old in pr.findall(qn("w:shd")):
        pr.remove(old)
    s = OxmlElement("w:shd")
    s.set(qn("w:val"), "clear")
    s.set(qn("w:color"), "auto")
    s.set(qn("w:fill"), hex_color(fill))
    pr.append(s)


def borders(table: Table, color: str = "D7DDE8", size: int = 4, inside_v: bool = False) -> None:
    pr = table._tbl.tblPr
    for old in pr.findall(qn("w:tblBorders")):
        pr.remove(old)
    b = OxmlElement("w:tblBorders")
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement(f"w:{side}")
        on = inside_v or side in ("top", "bottom", "insideH")
        e.set(qn("w:val"), "single" if on else "nil")
        e.set(qn("w:sz"), str(size))
        e.set(qn("w:space"), "0")
        e.set(qn("w:color"), hex_color(color))
        b.append(e)
    pr.append(b)


def add_field(p: Paragraph, code: str) -> None:
    for kind in ("begin", None, "end"):
        r = p.add_run()
        if kind:
            e = OxmlElement("w:fldChar")
            e.set(qn("w:fldCharType"), kind)
        else:
            e = OxmlElement("w:instrText")
            e.set(qn("xml:space"), "preserve")
            e.text = f" {code} "
        r._r.append(e)


def style_table(t: Table, header_color: str | None, banded: bool, grid: bool = False, header_row: bool = True) -> None:
    borders(t, inside_v=grid)
    for i, row in enumerate(t.rows):
        head = i == 0 and header_row
        for c in _cells(row):
            if head and header_color:
                shade(c, header_color)
            elif banded and i % 2 == 0:
                shade(c, "F5F7FB")
            for p in c.paragraphs:
                for r in _text_runs(p):
                    if head:
                        set_fonts(r, bold=True, color=ink_on(hex_color(header_color)) if header_color else None)
    if header_row and t.rows:
        trpr = t.rows[0]._tr.get_or_add_trPr()
        if trpr.find(qn("w:tblHeader")) is None:
            trpr.append(OxmlElement("w:tblHeader"))
    for row in t.rows:
        trpr = row._tr.get_or_add_trPr()
        if trpr.find(qn("w:cantSplit")) is None:
            trpr.insert(0, OxmlElement("w:cantSplit"))


def _cells(row: _Row):
    seen, out = set(), []
    for c in row.cells:
        if id(c._tc) not in seen:
            seen.add(id(c._tc))
            out.append(c)
    return out


class WordFile:
    def __init__(self, path: Path):
        self.path = path
        try:
            self.doc = docx.Document(str(path))
        except Exception as e:
            raise DocError("corrupt", "This Word file is damaged and can't be opened.") from e
        self.ids: dict[str, object] = {}
        self.order: list[str] = []
        self._np = self._nt = 0
        for el in self._blocks():
            self._register(el)

    # -- reading ------------------------------------------------------------
    def _blocks(self):
        def walk(parent):
            for el in parent:
                if el.tag in (qn("w:p"), qn("w:tbl")):
                    yield el
                elif el.tag == qn("w:sdt"):
                    c = el.find(qn("w:sdtContent"))
                    if c is not None:
                        yield from walk(c)
        yield from walk(self.doc.element.body)

    def _register(self, el, after: str | None = None) -> str:
        if el.tag == qn("w:tbl"):
            key, obj = f"t{self._nt}", Table(el, self.doc._body)
            self._nt += 1
        else:
            key, obj = f"p{self._np}", Paragraph(el, self.doc._body)
            self._np += 1
        self.ids[key] = obj
        self.order.insert(self.order.index(after) + 1, key) if after in self.order else self.order.append(key)
        return key

    def para(self, pid: str) -> Paragraph:
        o = self.ids.get(pid)
        if not isinstance(o, Paragraph):
            raise DocError("bad_step", f"There is no paragraph {pid} in this document.")
        return o

    def table(self, tid: str) -> Table:
        o = self.ids.get(tid)
        if not isinstance(o, Table):
            raise DocError("bad_step", f"There is no table {tid} in this document.")
        return o

    def cell(self, tid: str, row: int, col: int):
        t = self.table(tid)
        if not 0 <= row < len(t.rows) or not 0 <= col < len(t.rows[row].cells):
            raise DocError("bad_step", f"Table {tid} has no cell at row {row}, column {col}.")
        return t.rows[row].cells[col]

    def _parts(self):
        seen = set()
        for s in self.doc.sections:
            for part in (s.header, s.footer, s.first_page_header, s.first_page_footer, s.even_page_header, s.even_page_footer):
                if not part.is_linked_to_previous and id(part._element) not in seen:
                    seen.add(id(part._element))
                    yield part

    def all_paragraphs(self):
        """Body, tables at any depth, text boxes, headers and footers."""
        roots = [self.doc.element.body] + [p._element for p in self._parts()]
        for root in roots:
            for el in root.iter(qn("w:p")):
                yield Paragraph(el, self.doc._body)

    def table_rows(self, tid: str) -> list[list[str]]:
        return [["\n".join(para_text(p) for p in c.paragraphs) for c in r.cells] for r in self.table(tid).rows]

    def outline(self) -> list[dict]:
        out = []
        for key in self.order:
            o = self.ids[key]
            if isinstance(o, Table):
                out.append({"id": key, "type": "table", "rows": self.table_rows(key)})
            else:
                text = para_text(o)
                has_img = next(o._p.iter(qn("w:drawing")), None) is not None
                if text.strip() or has_img:
                    out.append({"id": key, "type": "paragraph", "style": o.style.name if o.style is not None else "Normal", "text": text, **({"image": True} if has_img else {})})
        for part in self._parts():
            text = "\n".join(para_text(p) for p in part.paragraphs if para_text(p).strip())
            if text:
                out.append({"id": "", "type": "header" if "hdr" in part._element.tag else "footer", "text": text})
        return out

    # -- content ------------------------------------------------------------
    def replace(self, find: str, new: str, match_case=True, whole=False) -> int:
        return sum(replace_in_para(p, find, new, match_case, whole) for p in list(self.all_paragraphs()))

    def set_text(self, pid: str, text: str) -> None:
        set_para_text(self.para(pid), text)

    def set_cell(self, tid: str, row: int, col: int, text: str) -> None:
        self.write_cell(self.cell(tid, row, col), text)

    @staticmethod
    def write_cell(cell, text: str) -> None:
        paras = cell.paragraphs
        set_para_text(paras[0], text)
        for p in paras[1:]:
            p._p.getparent().remove(p._p)

    def insert_paragraph(self, after: str, text: str, style: str | None) -> str:
        new = OxmlElement("w:p")
        if after == "start":
            self.doc.element.body.insert(0, new)
        else:
            ref = self.ids.get(after)
            if ref is None:
                raise DocError("bad_step", f"There is no block {after} in this document.")
            ref._element.addnext(new)
            if isinstance(ref, Paragraph) and not style and ref._p.pPr is not None:
                ppr = copy.deepcopy(ref._p.pPr)
                for s in ppr.findall(qn("w:sectPr")):
                    ppr.remove(s)
                new.insert(0, ppr)
        key = self._register(new, after)
        if after == "start":
            self.order.remove(key)
            self.order.insert(0, key)
        p = self.ids[key]
        if style:
            names = {s.name.lower(): s.name for s in self.doc.styles if s.type == 1}
            if style.lower() in names:
                p.style = names[style.lower()]
        r = p.add_run()._r
        if after != "start" and isinstance(self.ids.get(after), Paragraph) and not style:
            src = next((x for x in _text_runs(self.ids[after]) if _run_text(x)), None)
            if src is not None and src.rPr is not None:
                r.insert(0, copy.deepcopy(src.rPr))
        _set_run_text(r, text)
        fix_direction(p, text)
        return key

    def delete(self, key: str) -> None:
        o = self.ids.pop(key, None)
        if o is None:
            raise DocError("bad_step", f"There is no block {key} in this document.")
        self.order.remove(key)
        el = o._element
        ppr = el.find(qn("w:pPr"))
        if ppr is not None and ppr.find(qn("w:sectPr")) is not None:
            for r in _text_runs(o):
                r.getparent().remove(r)  # the paragraph also ends a section, so only its text goes
        else:
            el.getparent().remove(el)

    def insert_table(self, after: str, rows: list[list[str]], header_color: str | None = "1E3A8A") -> str:
        if not rows or not rows[0]:
            raise DocError("bad_step", "A table needs at least one row.")
        cols = max(len(r) for r in rows)
        t = self.doc.add_table(len(rows), cols)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        for i, r in enumerate(rows):
            for j in range(cols):
                set_para_text(t.cell(i, j).paragraphs[0], str(r[j]) if j < len(r) else "")
        style_table(t, header_color, True)
        if is_rtl(" ".join(map(str, rows[0]))):
            self._table_rtl(t)
        ref = self.ids.get(after)
        if ref is not None:
            ref._element.addnext(t._tbl)
        spacer = OxmlElement("w:p")
        t._tbl.addnext(spacer)
        key = self._register(t._tbl, after)
        self._register(spacer, key)
        return key

    @staticmethod
    def _table_rtl(t: Table) -> None:
        if t._tbl.tblPr.find(qn("w:bidiVisual")) is None:
            t._tbl.tblPr.insert_element_before(OxmlElement("w:bidiVisual"), "w:tblStyleRowBandSize", "w:tblStyleColBandSize", "w:tblW", "w:jc", "w:tblCellSpacing", "w:tblInd", "w:tblBorders", "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook")

    def add_row(self, tid: str, values: list[str], after_row: int | None = None) -> int:
        """New row in the look of the row above it. after_row -1 puts it first."""
        t = self.table(tid)
        idx = len(t.rows) - 1 if after_row is None else after_row
        if not -1 <= idx < len(t.rows):
            raise DocError("bad_step", f"Table {tid} has no row {idx}.")
        src = t.rows[max(idx, 0)]._tr
        new = copy.deepcopy(src)
        src.addprevious(new) if idx < 0 else src.addnext(new)
        cells = _cells(_Row(new, t))
        for j, c in enumerate(cells):
            self.write_cell(c, str(values[j]) if j < len(values) else "")
        return idx + 1

    def delete_row(self, tid: str, row: int) -> None:
        t = self.table(tid)
        if not 0 <= row < len(t.rows) or len(t.rows) == 1:
            raise DocError("bad_step", f"Row {row} can't be removed from table {tid}.")
        tr = t.rows[row]._tr
        tr.getparent().remove(tr)

    # -- look ----------------------------------------------------------------
    def format(self, targets: list[str], font=None, size=None, color=None, bold=None, italic=None, align=None) -> int:
        n = 0
        for p in self._targets(targets):
            for r in _text_runs(p):
                set_fonts(r, font, size, bold, italic, color)
            if align:
                p.alignment = ALIGN[align]
            n += 1
        if font and "all" in targets:
            for s in self.doc.styles:
                if s.type == 1 and s.element.rPr is not None:
                    s.font.name = font
        return n

    def _targets(self, targets: list[str]):
        for t in targets:
            if t == "all":
                yield from self.all_paragraphs()
            elif t in ("headings", "body"):
                for k in self.order:
                    o = self.ids[k]
                    if isinstance(o, Paragraph):
                        head = o.style is not None and o.style.name.lower().startswith(("heading", "title"))
                        if head == (t == "headings"):
                            yield o
            elif t.startswith("t") and t in self.ids:
                for r in self.ids[t].rows:
                    for c in _cells(r):
                        yield from c.paragraphs
            else:
                yield self.para(t)

    def page_setup(self, orientation=None, size=None, margins_cm=None, border=None) -> None:
        for s in self.doc.sections:
            if size:
                w, h = PAGE[size]
                s.page_width, s.page_height = (Cm(h), Cm(w)) if s.orientation == WD_ORIENT.LANDSCAPE else (Cm(w), Cm(h))
            if orientation:
                want = WD_ORIENT.LANDSCAPE if orientation == "landscape" else WD_ORIENT.PORTRAIT
                if s.orientation != want:
                    s.orientation = want
                    s.page_width, s.page_height = s.page_height, s.page_width
            if margins_cm is not None:
                s.left_margin = s.right_margin = s.top_margin = s.bottom_margin = Cm(margins_cm)
            if border is not None:
                pr = s._sectPr
                for old in pr.findall(qn("w:pgBorders")):
                    pr.remove(old)
                if border:
                    b = OxmlElement("w:pgBorders")
                    b.set(qn("w:offsetFrom"), "page")
                    for side in ("top", "left", "bottom", "right"):
                        e = OxmlElement(f"w:{side}")
                        for k, v in (("val", "single"), ("sz", "8"), ("space", "24"), ("color", hex_color(border))):
                            e.set(qn(f"w:{k}"), v)
                        b.append(e)
                    pg = pr.find(qn("w:pgMar"))
                    pg.addnext(b)

    def header_footer(self, header: str | None, footer: str | None, page_numbers: bool) -> None:
        for i, s in enumerate(self.doc.sections):
            for part, text, nums in ((s.header, header, False), (s.footer, footer, page_numbers)):
                if text is None and not nums:
                    continue
                if i and part.is_linked_to_previous:
                    continue
                part.is_linked_to_previous = False
                p = part.paragraphs[0] if part.paragraphs else part.add_paragraph()
                if text is not None:
                    set_para_text(p, text)
                if nums:
                    if text or para_text(p).strip():
                        p = part.add_paragraph()
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    rtl = is_rtl(" ".join(para_text(x) for x in list(self.all_paragraphs())[:80]))
                    p.add_run("صفحة " if rtl else "Page ")
                    add_field(p, "PAGE")
                    p.add_run(" من " if rtl else " of ")
                    add_field(p, "NUMPAGES")
                    if rtl:
                        fix_direction(p, "صفحة")

    def insert_logo(self, image: Path, width_cm: float, align: str) -> None:
        """Logo at the top of the first page. An earlier DocMaster logo is replaced, not doubled."""
        first = self.ids[self.order[0]] if self.order else None
        if isinstance(first, Paragraph):
            props = next(first._p.iter(qn("wp:docPr")), None)
            if props is not None and props.get("name") == "docmaster-logo":
                self.delete(self.order[0])
        key = self.insert_paragraph("start", "", "Normal")
        p = self.ids[key]
        p.add_run().add_picture(str(image), width=Cm(width_cm))
        next(p._p.iter(qn("wp:docPr"))).set("name", "docmaster-logo")
        p.alignment = ALIGN[align]

    def restyle_table(self, tid: str, header_color: str | None, banded: bool, grid: bool) -> None:
        style_table(self.table(tid), header_color, banded, grid)

    def set_direction(self, rtl: bool) -> None:
        for p in self.all_paragraphs():
            fix_direction(p, para_text(p))
        for o in self.ids.values():
            if isinstance(o, Table):
                pr = o._tbl.tblPr
                el = pr.find(qn("w:bidiVisual"))
                if rtl:
                    self._table_rtl(o)
                elif el is not None:
                    pr.remove(el)

    def segments(self) -> list[tuple[object, str]]:
        """Every text the language agent can rewrite, with the handle to write it back."""
        return [(p, para_text(p)) for p in self.all_paragraphs() if any(c.isalpha() for c in para_text(p))]

    def write_segment(self, handle, text: str) -> None:
        set_para_text(handle, text)

    def append(self, other: "WordFile", page_break: bool = True) -> None:
        """Adds another Word file at the end, with its pictures and list numbering."""
        body = self.doc.element.body
        end = body.find(qn("w:sectPr"))
        if page_break:
            p = self.doc.add_paragraph()
            br = OxmlElement("w:br")
            br.set(qn("w:type"), "page")
            p.add_run()._r.append(br)
        mine = {s.style_id for s in self.doc.styles}
        for s in other.doc.styles.element.findall(qn("w:style")):
            if s.get(qn("w:styleId")) not in mine:
                self.doc.styles.element.append(copy.deepcopy(s))
        num_map = self._copy_numbering(other)
        for el in list(other.doc.element.body):
            if el.tag == qn("w:sectPr"):
                continue
            new = copy.deepcopy(el)
            for s in list(new.iter(qn("w:sectPr"))):
                s.getparent().remove(s)
            for n in new.iter(qn("w:numId")):
                n.set(qn("w:val"), num_map.get(n.get(qn("w:val")), n.get(qn("w:val"))))
            self._copy_rels(new, other)
            end.addprevious(new) if end is not None else body.append(new)
            if new.tag in (qn("w:p"), qn("w:tbl")):
                self._register(new)

    def _copy_numbering(self, other: "WordFile") -> dict[str, str]:
        try:
            src, dst = other.doc.part.numbering_part.element, self.doc.part.numbering_part.element
        except (KeyError, NotImplementedError, AttributeError):
            return {}
        a_ids = [int(a.get(qn("w:abstractNumId"))) for a in dst.findall(qn("w:abstractNum"))]
        n_ids = [int(a.get(qn("w:numId"))) for a in dst.findall(qn("w:num"))]
        a_next, n_next, a_map, out = max(a_ids, default=0) + 1, max(n_ids, default=0) + 1, {}, {}
        first_num = dst.find(qn("w:num"))
        for a in src.findall(qn("w:abstractNum")):
            new = copy.deepcopy(a)
            a_map[a.get(qn("w:abstractNumId"))] = str(a_next)
            new.set(qn("w:abstractNumId"), str(a_next))
            first_num.addprevious(new) if first_num is not None else dst.append(new)
            a_next += 1
        for n in src.findall(qn("w:num")):
            new = copy.deepcopy(n)
            out[n.get(qn("w:numId"))] = str(n_next)
            new.set(qn("w:numId"), str(n_next))
            ref = new.find(qn("w:abstractNumId"))
            ref.set(qn("w:val"), a_map.get(ref.get(qn("w:val")), ref.get(qn("w:val"))))
            dst.append(new)
            n_next += 1
        return out

    def _copy_rels(self, el, other: "WordFile") -> None:
        import io
        for node in el.iter():
            for attr in (qn("r:embed"), qn("r:id"), qn("r:link")):
                rid = node.get(attr)
                rel = other.doc.part.rels.get(rid) if rid else None
                if rel is None:
                    continue
                if rel.is_external:
                    node.set(attr, self.doc.part.relate_to(rel.target_ref, rel.reltype, is_external=True))
                elif rel.reltype.endswith("/image"):
                    new_id, _ = self.doc.part.get_or_add_image(io.BytesIO(rel.target_part.blob))
                    node.set(attr, new_id)
                else:
                    node.set(attr, self.doc.part.relate_to(rel.target_part, rel.reltype))

    def save(self) -> None:
        self.doc.save(str(self.path))
