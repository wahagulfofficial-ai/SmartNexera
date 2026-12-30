"""Reads and edits real PowerPoint files with python-pptx."""
import copy
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.text import PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

from .errors import DocError
from .textutil import find_all, is_rtl
from .word import hex_color, ink_on


def _shapes(shapes):
    for s in shapes:
        if s.shape_type == 6:
            yield from _shapes(s.shapes)
        else:
            yield s


def ptext(p) -> str:
    return "".join(r.text for r in p.runs)


def set_ptext(p, text: str) -> None:
    runs = p.runs
    if not runs:
        p.add_run().text = text
    else:
        runs[0].text = text
        for r in runs[1:]:
            r._r.getparent().remove(r._r)
    direction(p, text)


def direction(p, text: str) -> None:
    if any(c.isalpha() for c in text):
        rtl = is_rtl(text)
        ppr = p._p.get_or_add_pPr()
        if rtl:
            ppr.set("rtl", "1")
            if p.alignment in (None, PP_ALIGN.LEFT):
                p.alignment = PP_ALIGN.RIGHT
        elif ppr.get("rtl") == "1":
            ppr.set("rtl", "0")
            if p.alignment == PP_ALIGN.RIGHT:
                p.alignment = PP_ALIGN.LEFT


class SlideFile:
    def __init__(self, path: Path):
        self.path = path
        try:
            self.prs = Presentation(str(path))
        except Exception as e:
            raise DocError("corrupt", "This PowerPoint file is damaged and can't be opened.") from e
        self.ids = {f"s{i}": s for i, s in enumerate(self.prs.slides)}
        self._n = len(self.ids)

    def slide(self, sid: str):
        if sid not in self.ids:
            raise DocError("bad_step", f"There is no slide {sid}.")
        return self.ids[sid]

    def outline(self) -> list[dict]:
        names = {id(s): k for k, s in self.ids.items()}
        out = []
        for s in self.prs.slides:
            sid = next((k for k, v in self.ids.items() if v.slide_id == s.slide_id), names.get(id(s), ""))
            shapes = []
            for sh in _shapes(s.shapes):
                if sh.has_text_frame and sh.text_frame.text.strip():
                    shapes.append({"id": f"{sid}.{sh.shape_id}", "name": sh.name, "text": sh.text_frame.text})
                elif getattr(sh, "has_table", False) and sh.has_table:
                    shapes.append({"id": f"{sid}.{sh.shape_id}", "type": "table", "rows": [[c.text for c in r.cells] for r in sh.table.rows]})
                elif getattr(sh, "has_chart", False) and sh.has_chart:
                    shapes.append({"id": f"{sid}.{sh.shape_id}", "type": "chart"})
                elif sh.shape_type == 13:
                    shapes.append({"id": f"{sid}.{sh.shape_id}", "type": "picture"})
            notes = s.notes_slide.notes_text_frame.text if s.has_notes_slide and s.notes_slide.notes_text_frame else ""
            out.append({"id": sid, "type": "slide", "shapes": shapes, **({"notes": notes} if notes else {})})
        return out

    def _paras(self):
        for s in self.prs.slides:
            for sh in _shapes(s.shapes):
                if sh.has_text_frame:
                    yield from sh.text_frame.paragraphs
                elif getattr(sh, "has_table", False) and sh.has_table:
                    for r in sh.table.rows:
                        for c in r.cells:
                            yield from c.text_frame.paragraphs

    def _shape(self, ref: str):
        sid, _, num = ref.partition(".")
        for sh in _shapes(self.slide(sid).shapes):
            if str(sh.shape_id) == num:
                return sh
        raise DocError("bad_step", f"There is no item {ref} on that slide.")

    def replace(self, find: str, new: str, match_case=True, whole=False) -> int:
        n = 0
        for p in self._paras():
            runs = p.runs
            texts = [r.text for r in runs]
            spans = find_all("".join(texts), find, match_case, whole)
            for a0, b0 in reversed(spans):
                pos, first = 0, True
                for i, t in enumerate(texts):
                    a, b = max(a0, pos), min(b0, pos + len(t))
                    if a < b:
                        texts[i] = t[: a - pos] + (new if first else "") + t[b - pos:]
                        first = False
                    pos += len(t)
            if spans:
                for r, t in zip(runs, texts):
                    r.text = t
                direction(p, "".join(texts))
            n += len(spans)
        return n

    def set_text(self, ref: str, lines: list[str]) -> None:
        sh = self._shape(ref)
        if not sh.has_text_frame:
            raise DocError("bad_step", f"{ref} holds no text.")
        self._fill(sh.text_frame, lines)

    @staticmethod
    def _fill(tf, lines: list[str]) -> None:
        paras = tf.paragraphs
        for i, line in enumerate(lines or [""]):
            if i < len(paras):
                set_ptext(paras[i], line)
            else:
                new = copy.deepcopy(paras[-1]._p)
                tf._txBody.append(new)
                set_ptext(tf.paragraphs[-1], line)
        for p in paras[len(lines or [""]):]:
            p._p.getparent().remove(p._p)

    def set_cell(self, ref: str, row: int, col: int, text: str) -> None:
        sh = self._shape(ref)
        if not (getattr(sh, "has_table", False) and sh.has_table):
            raise DocError("bad_step", f"{ref} is not a table.")
        try:
            tf = sh.table.cell(row, col).text_frame
        except IndexError as e:
            raise DocError("bad_step", f"The table has no row {row}, column {col}.") from e
        self._fill(tf, text.split("\n"))

    def add_slide(self, title: str, bullets: list[str], table: list[list[str]] | None = None, chart: dict | None = None, after: str | None = None, color="1E3A8A") -> str:
        prs = self.prs
        layout = next((x for x in prs.slide_layouts if x.name.lower() == "title only"), None) or prs.slide_layouts[min(5, len(prs.slide_layouts) - 1)]
        if bullets and not table and not chart:
            layout = next((x for x in prs.slide_layouts if x.name.lower() in ("title and content", "title, content")), None) or layout
        s = prs.slides.add_slide(layout)
        if s.shapes.title is not None:
            set_ptext(s.shapes.title.text_frame.paragraphs[0], title)
        body = next((p for p in s.placeholders if p.placeholder_format.idx not in (0,) and p.has_text_frame and p.placeholder_format.type not in (13, 15, 16)), None)
        w, h = prs.slide_width, prs.slide_height
        left, top, width, height = int(w * 0.06), int(h * 0.27), int(w * 0.88), int(h * 0.62)
        text_h = 0
        if bullets:
            if body is None:
                text_h = int(height * (0.35 if table or chart else 1))
                body = s.shapes.add_textbox(left, top, width, text_h)
                body.text_frame.word_wrap = True
            self._fill(body.text_frame, bullets)
        elif body is not None:
            body._element.getparent().remove(body._element)
        if table:
            fill_table(s, table, left, top + text_h, width, color)
        if chart:
            add_chart(s, chart, left, top + text_h, width, height - text_h, color)
        sid = f"s{self._n}"
        self._n += 1
        self.ids[sid] = s
        if after:
            lst = prs.slides._sldIdLst
            el = lst[-1]
            pos = 0 if after == "start" else self._index(after) + 1
            lst.remove(el)
            lst.insert(pos, el)
        return sid

    def _index(self, sid: str) -> int:
        want = self.slide(sid).slide_id
        return next(i for i, s in enumerate(self.prs.slides) if s.slide_id == want)

    def delete_slide(self, sid: str) -> None:
        if len(self.prs.slides) == 1:
            raise DocError("bad_step", "A presentation needs at least one slide.")
        lst = self.prs.slides._sldIdLst
        el = lst[self._index(sid)]
        self.prs.part.drop_rel(el.get(qn("r:id")))
        lst.remove(el)
        del self.ids[sid]

    def reorder(self, order: list[str]) -> None:
        if sorted(order) != sorted(self.ids):
            raise DocError("bad_step", "The new order must list every slide once.")
        lst = self.prs.slides._sldIdLst
        els = [lst[self._index(s)] for s in order]
        for e in els:
            lst.remove(e)
        for e in els:
            lst.append(e)

    def format(self, slides: list[str], font=None, size=None, color=None, bold=None, title_color=None) -> int:
        n = 0
        want = {self.slide(s).slide_id for s in slides if s != "all"}
        for s in self.prs.slides:
            if "all" not in slides and s.slide_id not in want:
                continue
            for sh in _shapes(s.shapes):
                frames = [sh.text_frame] if sh.has_text_frame else [c.text_frame for r in sh.table.rows for c in r.cells] if getattr(sh, "has_table", False) and sh.has_table else []
                title = s.shapes.title is not None and sh.shape_id == s.shapes.title.shape_id
                for tf in frames:
                    for p in tf.paragraphs:
                        for r in p.runs:
                            if font:
                                r.font.name = font
                                for tag in ("a:ea", "a:cs"):
                                    for old in r._r.get_or_add_rPr().findall(qn(tag)):
                                        r._r.rPr.remove(old)
                            if size and not title:
                                r.font.size = Pt(size)
                            if bold is not None and not title:
                                r.font.bold = bold
                            c = title_color if title else color
                            if c:
                                r.font.color.rgb = RGBColor.from_string(hex_color(c))
                            n += 1
        return n

    def segments(self):
        return [(p, ptext(p)) for p in self._paras() if any(c.isalpha() for c in ptext(p))]

    def write_segment(self, handle, text: str) -> None:
        set_ptext(handle, text)

    def set_direction(self, rtl: bool) -> None:
        for p in self._paras():
            direction(p, ptext(p))

    def save(self) -> None:
        self.prs.save(str(self.path))


def fill_table(slide, rows: list[list[str]], left, top, width, color="1E3A8A"):
    cols = max(len(r) for r in rows)
    size = Pt(14 if len(rows) <= 8 else 11)
    t = slide.shapes.add_table(len(rows), cols, left, top, width, Emu(int(size) * 2 * len(rows))).table
    for i, r in enumerate(rows):
        for j in range(cols):
            c = t.cell(i, j)
            set_ptext(c.text_frame.paragraphs[0], str(r[j]) if j < len(r) else "")
            c.fill.solid()
            c.fill.fore_color.rgb = RGBColor.from_string(hex_color(color) if i == 0 else "F5F7FB" if i % 2 == 0 else "FFFFFF")
            for run in c.text_frame.paragraphs[0].runs:
                run.font.size = size
                run.font.bold = i == 0
                run.font.color.rgb = RGBColor.from_string(ink_on(hex_color(color)) if i == 0 else "1F2937")
    return t


def add_chart(slide, chart: dict, left, top, width, height, color="1E3A8A"):
    data = CategoryChartData()
    data.categories = chart["labels"]
    for s in chart["series"]:
        if len(s["values"]) != len(chart["labels"]):
            raise DocError("bad_step", "A chart needs one value for every label.")
        data.add_series(s["name"], [float(v) for v in s["values"]])
    kind = {"bar": XL_CHART_TYPE.COLUMN_CLUSTERED, "line": XL_CHART_TYPE.LINE_MARKERS, "pie": XL_CHART_TYPE.PIE}[chart.get("kind", "bar")]
    ch = slide.shapes.add_chart(kind, left, top, width, height, data).chart
    ch.has_legend = len(chart["series"]) > 1 or chart.get("kind") == "pie"
    ch.has_title = False
    ch.font.size = Pt(12)
    if chart.get("kind", "bar") != "pie":
        fill = ch.plots[0].series[0].format
        fill.fill.solid()
        fill.fill.fore_color.rgb = RGBColor.from_string(hex_color(color))
    return ch
