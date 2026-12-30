"""Reads and edits real Excel files with openpyxl. Formulas stay formulas."""
import copy
import datetime as dt
import re
import zipfile
from pathlib import Path

import openpyxl
from lxml import etree
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter, range_boundaries
from openpyxl.utils.cell import coordinate_from_string

from .errors import DocError
from .textutil import find_all, is_rtl
from .word import hex_color, ink_on

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
MAX_OUTLINE_ROWS = 400


def to_value(v):
    """Text from a plan into a real cell value: numbers become numbers, codes like 007 stay text."""
    if not isinstance(v, str):
        return v
    s = v.strip()
    if re.fullmatch(r"-?(0|[1-9]\d{0,14})(\.\d+)?", s):
        return float(s) if "." in s else int(s)
    if re.fullmatch(r"-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?", s):
        n = s.replace(",", "")
        return float(n) if "." in n else int(n)
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        try:
            return dt.datetime.strptime(s, "%Y-%m-%d")
        except ValueError:
            return v
    return v


def show(v) -> str:
    if v is None:
        return ""
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float):
        return f"{v:.10g}"
    return str(v)


_BAD_FORMULA = re.compile(r"\b(WEBSERVICE|FILTERXML|RTD|DDE|CALL|REGISTER|HYPERLINK|IMPORTDATA|IMPORTXML)\s*\(|\|.*!|\[\d+\]|https?:", re.I)


def check_formula(f: str) -> str:
    if _BAD_FORMULA.search(f):
        raise DocError("bad_step", "Formulas that reach outside the workbook are not allowed.")
    return f


class ExcelFile:
    def __init__(self, path: Path):
        self.path = path
        try:
            self.wb = openpyxl.load_workbook(str(path))
        except Exception as e:
            raise DocError("corrupt", "This Excel file is damaged and can't be opened.") from e
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
        self.at_risk = [label for label, pat in (("charts", "xl/charts/chart"), ("pivot tables", "xl/pivotTables/"), ("slicers", "xl/slicers/"), ("drawn shapes", "xl/diagrams/"))
                        if any(n.startswith(pat) for n in names)]
        self.values = openpyxl.load_workbook(str(path), data_only=True)

    def sheet(self, name: str | None):
        if not name:
            return self.wb.worksheets[0]
        for ws in self.wb.worksheets:
            if ws.title.strip().lower() == name.strip().lower():
                return ws
        raise DocError("bad_step", f"There is no sheet called “{name}”.")

    def rows(self, ws, limit=None, values=True) -> list[list[str]]:
        src = self.values[ws.title] if values and ws.title in self.values.sheetnames else ws
        out = []
        for i, row in enumerate(src.iter_rows(values_only=True)):
            if limit and i >= limit:
                break
            out.append([show(v) for v in row])
        return out

    def outline(self) -> list[dict]:
        out = []
        for ws in self.wb.worksheets:
            vals = self.values[ws.title] if ws.title in self.values.sheetnames else None
            rows = []
            for r in ws.iter_rows(max_row=min(ws.max_row, MAX_OUTLINE_ROWS)):
                cells = {}
                for c in r:
                    if c.value is None:
                        continue
                    v = show(c.value)
                    if v.startswith("="):
                        got = vals[c.coordinate].value if vals is not None else None
                        v = f"{v} -> {show(got)}" if got is not None else v
                    cells[c.coordinate] = v
                if cells:
                    rows.append(cells)
            out.append({"id": ws.title, "type": "sheet", "size": ws.dimensions, "cells": rows, "more_rows": max(0, ws.max_row - MAX_OUTLINE_ROWS)})
        return out

    @staticmethod
    def _anchor(ws, ref: str):
        for m in ws.merged_cells.ranges:
            if ref in m:
                return ws.cell(m.min_row, m.min_col)
        return ws[ref]

    def set_cells(self, sheet: str | None, cells: dict[str, object]) -> int:
        ws = self.sheet(sheet)
        for ref, v in cells.items():
            ref = ref.upper().replace("$", "")
            try:
                coordinate_from_string(ref)
            except Exception as e:
                raise DocError("bad_step", f"{ref} is not a cell.") from e
            c = self._anchor(ws, ref)
            if isinstance(v, str) and v.startswith("="):
                check_formula(v)
                if c.number_format == "General" and c.row > 1:
                    c.number_format = ws.cell(c.row - 1, c.column).number_format
            c.value = to_value(v)
        return len(cells)

    def replace(self, find: str, new: str, match_case=True, whole=False) -> int:
        n = 0
        for ws in self.wb.worksheets:
            for row in ws.iter_rows():
                for c in row:
                    if isinstance(c.value, str) and not c.value.startswith("="):
                        spans = find_all(c.value, find, match_case, whole)
                        if spans:
                            t = c.value
                            for a, b in reversed(spans):
                                t = t[:a] + new + t[b:]
                            c.value = t
                            n += len(spans)
                    elif isinstance(c.value, (int, float)) and not isinstance(c.value, bool) and show(c.value) == find.replace(",", ""):
                        c.value = to_value(new)
                        n += 1
        return n

    def add_rows(self, sheet: str | None, after_row: int, rows: list[list[object]]) -> None:
        """Inserts rows and moves everything below, formulas and merged cells included."""
        ws = self.sheet(sheet)
        n = len(rows)
        self._shift(ws, after_row + 1, n)
        for i, r in enumerate(rows):
            for j, v in enumerate(r):
                src, c = ws.cell(after_row, j + 1), ws.cell(after_row + 1 + i, j + 1)
                if isinstance(v, str) and v.startswith("="):
                    check_formula(v)
                c.value = to_value(v)
                if src.has_style:
                    c._style = copy.copy(src._style)
            ws.row_dimensions[after_row + 1 + i].height = ws.row_dimensions[after_row].height

    def delete_rows(self, sheet: str | None, rows: list[int]) -> None:
        ws = self.sheet(sheet)
        for r in sorted(set(rows), reverse=True):
            self._shift(ws, r, -1)

    def _shift(self, ws, start: int, n: int) -> None:
        """Moves rows from `start` by n and rewrites every formula that points at them."""
        merged = [(m.min_col, m.min_row, m.max_col, m.max_row) for m in ws.merged_cells.ranges]
        for m in list(ws.merged_cells.ranges):
            ws.unmerge_cells(str(m))
        heights = {r: d.height for r, d in ws.row_dimensions.items() if d.height}
        if n > 0:
            ws.insert_rows(start, n)
        else:
            ws.delete_rows(start, -n)

        def move(r: int) -> int:
            if n > 0:
                return r + n if r >= start else r
            return r if r < start else max(start - 1, r + n) if r < start - n else r + n

        for r in list(heights):
            ws.row_dimensions[r].height = None
        for r, h in heights.items():
            ws.row_dimensions[move(r)].height = h
        for c1, r1, c2, r2 in merged:
            if n < 0 and r1 >= start and r2 < start - n:
                continue
            ws.merge_cells(start_row=max(1, move(r1) if n > 0 or r1 < start - n else r1 + n), start_column=c1, end_row=move(r2), end_column=c2)
        cell = re.compile(r"((?:'[^']+'|[A-Za-z_][\w.]*)!)?(\$?[A-Z]{1,3})(\$?)(\d+)(?::(\$?[A-Z]{1,3})(\$?)(\d+))?(?![\w(])")
        for other in self.wb.worksheets:
            for row in other.iter_rows():
                for c in row:
                    if not (isinstance(c.value, str) and c.value.startswith("=")):
                        continue

                    def fix(m, own=other is ws):
                        prefix = (m.group(1) or "")[:-1].strip("'")
                        if (prefix and prefix != ws.title) or (not prefix and not own):
                            return m.group(0)
                        a = int(m.group(4))
                        if m.group(7) is None:
                            if n < 0 and start <= a < start - n:
                                return "#REF!"
                            return f"{m.group(1) or ''}{m.group(2)}{m.group(3)}{move(a)}"
                        b = int(m.group(7))
                        # A sum that ends right above the new rows grows to include them.
                        end = b + n if n > 0 and b == start - 1 and b > a else move(b)
                        first = a if n < 0 and start <= a < start - n else move(a)
                        if end < first:
                            return "#REF!"
                        return f"{m.group(1) or ''}{m.group(2)}{m.group(3)}{first}:{m.group(5)}{m.group(6)}{end}"

                    parts = re.split(r'("[^"]*")', c.value)
                    c.value = "".join(p if p.startswith('"') else cell.sub(fix, p) for p in parts)

    def add_sheet(self, name: str, rows: list[list[object]], header_color="1E3A8A") -> None:
        title = re.sub(r"[\[\]:*?/\\]", " ", name).strip()[:31] or "Sheet"
        base, i = title, 2
        while title in self.wb.sheetnames:
            title = f"{base[:28]} {i}"
            i += 1
        ws = self.wb.create_sheet(title)
        fill_sheet(ws, rows, header_color)

    def format_range(self, sheet, ref, bold=None, color=None, fill=None, number_format=None, align=None, size=None, font=None) -> None:
        ws = self.sheet(sheet)
        try:
            c1, r1, c2, r2 = range_boundaries(ref.upper())
        except Exception as e:
            raise DocError("bad_step", f"{ref} is not a range.") from e
        for row in ws.iter_rows(r1 or 1, min(r2 or ws.max_row, ws.max_row), c1 or 1, min(c2 or ws.max_column, ws.max_column)):
            for c in row:
                f = copy.copy(c.font)
                c.font = Font(name=font or f.name, size=size or f.size, bold=f.bold if bold is None else bold, italic=f.italic,
                              color=hex_color(color) if color else f.color, underline=f.underline)
                if fill:
                    c.fill = PatternFill("solid", fgColor=hex_color(fill))
                if number_format:
                    c.number_format = number_format
                if align:
                    c.alignment = Alignment(horizontal=align, vertical=c.alignment.vertical, wrap_text=c.alignment.wrap_text)

    def dedupe(self, sheet, header_row: int, columns: list[str]) -> list[int]:
        """Removes repeated rows, keeps the first. Returns the removed row numbers."""
        ws = self.sheet(sheet)
        idx = [openpyxl.utils.column_index_from_string(c) for c in columns] or list(range(1, ws.max_column + 1))
        seen, gone = set(), []
        for r in range(header_row + 1, ws.max_row + 1):
            key = tuple(show(ws.cell(r, c).value).strip().lower() for c in idx)
            if not any(key):
                continue
            if key in seen:
                gone.append(r)
            seen.add(key)
        self.delete_rows(sheet, gone)
        return gone

    def sort(self, sheet, header_row: int, column: str, descending: bool) -> None:
        ws = self.sheet(sheet)
        col = openpyxl.utils.column_index_from_string(column) - 1
        rows = []
        r = header_row + 1
        while r <= ws.max_row and any(ws.cell(r, c).value is not None for c in range(1, ws.max_column + 1)):
            rows.append([(ws.cell(r, c).value, copy.copy(ws.cell(r, c)._style)) for c in range(1, ws.max_column + 1)])
            r += 1
        moved = {id(row): header_row + 1 + i for i, row in enumerate(rows)}
        results = {}
        for i, row in enumerate(rows):
            for j, (v, _) in enumerate(row):
                if isinstance(v, str) and v.startswith("="):
                    # A formula may move only if it looks at its own row and nothing else.
                    if "!" in v or "$" in v or any(int(n) != header_row + 1 + i for n in re.findall(r"[A-Z]{1,3}(\d+)", v)):
                        raise DocError("bad_step", "These rows hold formulas that look at other rows, so sorting them could change results. Nothing was sorted.")
                elif self.values[ws.title].cell(header_row + 1 + i, j + 1).value != v if ws.title in self.values.sheetnames else True:
                    results = None
            if results is not None:
                results[id(row)] = self.values[ws.title].cell(header_row + 1 + i, col + 1).value
        if results is None and any(isinstance(row[col][0], str) and row[col][0].startswith("=") for row in rows):
            raise DocError("bad_step", "This column is calculated and the rows were just changed. Save the changes first, then sort in a second request.")

        def key(row):
            v = row[col][0] if results is None else results[id(row)]
            return (0, float(v), "") if isinstance(v, (int, float)) else (1, 0.0, show(v).lower())
        filled = [x for x in rows if x[col][0] is not None]
        empty = [x for x in rows if x[col][0] is None]
        for i, row in enumerate(sorted(filled, key=key, reverse=descending) + empty):
            for j, (v, st) in enumerate(row):
                c = ws.cell(header_row + 1 + i, j + 1)
                if isinstance(v, str) and v.startswith("="):
                    v = re.sub(r"([A-Z]{1,3})%d\b" % moved[id(row)], rf"\g<1>{header_row + 1 + i}", v)
                c.value, c._style = v, st

    def add_chart(self, sheet, kind: str, title: str, labels: str, values: str, anchor: str) -> None:
        ws = self.sheet(sheet)
        chart = {"bar": BarChart, "line": LineChart, "pie": PieChart}[kind]()
        chart.title = title
        chart.height, chart.width = 8.5, 16
        c1, r1, c2, r2 = range_boundaries(values.upper())
        chart.add_data(Reference(ws, min_col=c1, min_row=r1, max_col=c2, max_row=r2), titles_from_data=not isinstance(ws.cell(r1, c1).value, (int, float)))
        l1, m1, l2, m2 = range_boundaries(labels.upper())
        if not isinstance(ws.cell(r1, c1).value, (int, float)) and m2 - m1 == r2 - r1:
            m1 += 1
        chart.set_categories(Reference(ws, min_col=l1, min_row=m1, max_col=l2, max_row=m2))
        ws.add_chart(chart, anchor.upper())

    def segments(self):
        return [(c, c.value) for ws in self.wb.worksheets for row in ws.iter_rows() for c in row
                if isinstance(c.value, str) and not c.value.startswith("=") and any(x.isalpha() for x in c.value)]

    def write_segment(self, cell, text: str) -> None:
        cell.value = text[1:] if text.startswith("=") else text

    def set_direction(self, rtl: bool) -> None:
        for ws in self.wb.worksheets:
            ws.sheet_view.rightToLeft = rtl

    def save(self) -> None:
        self.wb.calculation.fullCalcOnLoad = True
        self.wb.save(str(self.path))


def fill_sheet(ws, rows: list[list[object]], header_color="1E3A8A") -> None:
    line = Side(style="thin", color="D7DDE8")
    for i, r in enumerate(rows):
        for j, v in enumerate(r):
            if isinstance(v, str) and v.startswith("="):
                check_formula(v)
            c = ws.cell(i + 1, j + 1, to_value(v))
            c.border = Border(bottom=line)
            if i == 0:
                c.font = Font(bold=True, color=ink_on(hex_color(header_color)))
                c.fill = PatternFill("solid", fgColor=hex_color(header_color))
                c.alignment = Alignment(vertical="center", wrap_text=True)
            elif isinstance(c.value, float) or (isinstance(v, str) and v.startswith("=")):
                c.number_format = "#,##0.00"
            elif isinstance(c.value, dt.datetime):
                c.number_format = "yyyy-mm-dd"
    for j in range(max((len(r) for r in rows), default=0)):
        longest = max((len(show(r[j])) for r in rows[:200] if j < len(r) and not show(r[j]).startswith("=")), default=8)
        ws.column_dimensions[get_column_letter(j + 1)].width = min(max(longest + 3, 11), 60)
    if rows:
        ws.freeze_panes = "A2"
        if is_rtl(" ".join(show(x) for x in rows[0])):
            ws.sheet_view.rightToLeft = True


def store_results(path: Path, recalculated: Path) -> int:
    """Writes worked-out results next to each formula, so phone and mail previews don't show empty cells.

    openpyxl saves formulas without results. `recalculated` is a LibreOffice copy that has them.
    Returns how many formulas end in an error.
    """
    vals = openpyxl.load_workbook(str(recalculated), data_only=True)
    wb = openpyxl.load_workbook(str(path))
    files = {ws.title: f"xl/worksheets/sheet{i + 1}.xml" for i, ws in enumerate(wb.worksheets)}
    has = {ws.title for ws in wb.worksheets if any(isinstance(c.value, str) and c.value.startswith("=") for r in ws.iter_rows() for c in r)}
    if not has:
        return 0
    errors = 0
    tmp = path.with_suffix(".tmp")
    with zipfile.ZipFile(path) as src, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as dst:
        by_file = {f: t for t, f in files.items() if t in has}
        for info in src.infolist():
            body = src.read(info.filename)
            title = by_file.get(info.filename)
            if title and title in vals.sheetnames:
                root = etree.fromstring(body)
                for c in root.iter(f"{{{NS}}}c"):
                    if c.find(f"{{{NS}}}f") is None:
                        continue
                    got = vals[title][c.get("r")].value
                    v = c.find(f"{{{NS}}}v")
                    if v is None:
                        v = etree.SubElement(c, f"{{{NS}}}v")
                    c.attrib.pop("t", None)
                    if got is None:
                        c.remove(v)
                    elif isinstance(got, bool):
                        c.set("t", "b")
                        v.text = "1" if got else "0"
                    elif isinstance(got, (int, float)):
                        v.text = repr(got)
                    elif isinstance(got, (dt.datetime, dt.date)):
                        v.text = repr(openpyxl.utils.datetime.to_excel(got))
                    elif isinstance(got, str) and got.startswith("#"):
                        c.set("t", "e")
                        v.text = got
                        errors += 1
                    else:
                        c.set("t", "str")
                        v.text = str(got)
                body = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            dst.writestr(info, body)
    tmp.replace(path)
    return errors
