"""Runs an approved plan on working copies. The uploaded files are never opened for writing."""
import re
import shutil
from pathlib import Path

from . import convert, create, finance, pdf
from .analyze import analyze, tables_of
from .errors import DocError
from .excel import ExcelFile
from .formats import family
from .ops import Op
from .security import safe_name
from .slides import SlideFile
from .word import WordFile


class Item:
    def __init__(self, fid: str, path: Path, name: str):
        self.id, self.path, self.name = fid, path, name
        self.open = None
        self.touched = False

    @property
    def ext(self) -> str:
        return self.path.suffix[1:].lower()

    @property
    def family(self) -> str:
        return family(self.ext)


class Desk:
    """The files of one job, kept open between steps so that ids stay valid."""

    def __init__(self, work: Path, brand: dict, language_agent=None):
        self.work, self.brand, self.language = work, brand, language_agent
        self.files: dict[str, Item] = {}
        self.notes: list[str] = []
        self.calculations: list[dict] = []
        self.missing: list[str] = []
        self.last: str | None = None

    def add(self, fid: str, path: Path, name: str) -> None:
        self.files[fid] = Item(fid, path, name)

    def item(self, fid: str | None) -> Item:
        if fid is None or fid not in self.files:
            raise DocError("bad_step", f"There is no file {fid}.")
        return self.files[fid]

    def editor(self, it: Item):
        if it.open is None:
            it.open = {"docx": WordFile, "xlsx": ExcelFile, "pptx": SlideFile}[it.family](it.path)
        return it.open

    def flush(self, it: Item) -> None:
        if it.open is not None:
            it.open.save()
            if it.family == "xlsx":
                bad = convert.recalc(it.path, self.work)
                if bad:
                    self.notes.append(f"{bad} formula(s) in {it.name} end in an error. Open the file and check them.")
            it.open = None

    def run(self, fid: str | None, op: Op) -> str:
        """Does one step and returns what happened, in words. Raises when nothing could be done."""
        name = type(op).__name__
        if op.creates:
            return self._create(name, op)
        it = self.item(fid)
        if it.family not in op.on:
            raise DocError("bad_step", f"{name} doesn't work on {it.ext.upper()} files.")
        self.last = it.id
        it.touched = True
        if it.family == "pdf":
            return self._pdf(name, op, it)
        if name == "convert":
            return self._convert(op, it)
        return getattr(self, f"_{name}")(op, self.editor(it))

    # -- any editable format -------------------------------------------------
    def _replace_text(self, op, ed) -> str:
        n = ed.replace(op.find, op.new, op.match_case, op.whole_word)
        if not n:
            raise DocError("not_found", f"“{op.find}” was not found, so nothing was replaced.")
        return f"Replaced “{op.find}” with “{op.new}” in {n} place(s)."

    def _rewrite(self, op, ed) -> str:
        if self.language is None:
            raise DocError("no_ai", "The AI is not set up, so text can't be rewritten or translated.")
        if op.mode == "translate" and not op.language:
            raise DocError("bad_step", "Translation needs a language.")
        segs = ed.segments()
        if not segs:
            raise DocError("no_text", "There is no text to rewrite.")
        texts, kept = self.language.rewrite([t for _, t in segs], op.mode, op.language, op.instruction)
        n = 0
        for (h, old), new in zip(segs, texts):
            if new != old:
                ed.write_segment(h, new)
                n += 1
        if kept:
            self.notes.append(f"{kept} passage(s) were left as they were, because the rewrite would have changed a number in them.")
        if op.mode == "translate":
            ed.set_direction(op.language in ("ar", "ur"))
            return f"Translated {n} passage(s)."
        return f"Rewrote {n} passage(s)." if n else "Checked the text. Nothing needed changing."

    # -- Word ---------------------------------------------------------------
    def _set_text(self, op, d):
        d.set_text(op.target, op.text)
        return "Changed the text of one paragraph."

    def _insert_paragraph(self, op, d):
        d.insert_paragraph(op.after, op.text, op.style)
        return "Added a paragraph."

    def _delete_blocks(self, op, d):
        for t in op.targets:
            d.delete(t)
        return f"Removed {len(op.targets)} item(s)."

    def _set_table_cells(self, op, d):
        for c in op.cells:
            d.set_cell(op.table, c.row, c.col, c.text)
        return f"Changed {len(op.cells)} table cell(s)."

    def _add_table_rows(self, op, d):
        at = op.after_row
        for r in op.rows:
            at = d.add_row(op.table, r, at)
        return f"Added {len(op.rows)} table row(s)."

    def _delete_table_rows(self, op, d):
        for r in sorted(set(op.rows), reverse=True):
            d.delete_row(op.table, r)
        return f"Removed {len(set(op.rows))} table row(s)."

    def _insert_table(self, op, d):
        d.insert_table(op.after, op.rows, op.header_color or self.brand.get("color") or "1E3A8A")
        return f"Added a table with {len(op.rows)} row(s)."

    def _recalculate_table(self, op, d):
        rows = d.table_rows(op.table)
        if not 0 <= op.first_row <= op.last_row < len(rows):
            raise DocError("bad_step", "The item rows are outside the table.")
        items, skipped = [], 0
        for r in range(op.first_row, op.last_row + 1):
            q, u = finance.parse_money(rows[r][op.qty_col]), finance.parse_money(rows[r][op.price_col])
            if q is None or u is None:
                if any(x.strip() for x in rows[r]):
                    skipped += 1
                items.append(None)
            else:
                items.append({"quantity": q, "unit_price": u})
        real = [i for i in items if i]
        if not real:
            raise DocError("bad_step", "No row with both a quantity and a price was found.")
        t = finance.totals(real, op.discount_percent, op.discount_amount, op.vat_rate, op.currency)
        k = 0
        for i, it in enumerate(items):
            if it:
                r = op.first_row + i
                d.set_cell(op.table, r, op.amount_col, finance.format_like(rows[r][op.amount_col], t["lines"][k], op.currency))
                k += 1
        sid = op.summary_table or op.table
        srows = d.table_rows(sid)
        at = {k: getattr(op, f"{k}_row") for k in ("subtotal", "discount", "vat", "total")}
        sample = next((srows[r][-1] for r in at.values() if r is not None and 0 <= r < len(srows)), rows[op.first_row][op.amount_col])
        want = {"subtotal": t["subtotal"], "discount": t["discount"] if op.discount_percent or op.discount_amount else None,
                "vat": t["vat"] if op.vat_rate is not None else None, "total": t["total"]}
        rate = f" ({finance.plain(t['vat_rate'])}%)"
        label = {"subtotal": "Subtotal", "discount": "Discount" + (f" ({finance.plain(finance.dec(op.discount_percent))}%)" if op.discount_percent else ""), "vat": "VAT" + rate, "total": "Total"}
        prev = op.last_row if sid == op.table else -1
        shift = 0
        for key in ("subtotal", "discount", "vat", "total"):
            r = at[key]
            if r is not None:
                r += shift
                if not 0 <= r < len(d.table_rows(sid)):
                    raise DocError("bad_step", f"The {key} row is outside the table.")
                row = d.table_rows(sid)[r]
                if want[key] is not None:
                    d.set_cell(sid, r, len(row) - 1, finance.format_like(row[-1], want[key], op.currency))
                    if key == "vat":  # the label must name the rate that was used
                        for c, text in enumerate(row[:-1]):
                            if "%" in text:
                                d.set_cell(sid, r, c, re.sub(r"\d+(?:\.\d+)?\s*%", f"{finance.plain(t['vat_rate'])}%", text, count=1))
                                break
                elif key in ("discount", "vat"):
                    old = finance.parse_money(row[-1])
                    if old:
                        raise DocError("ambiguous", f"The table has a {key} of {row[-1]}, but no rate was given. Say what it should be.")
                prev = r
            elif want[key] is not None:
                src = d.table_rows(sid)
                width = len(src[0])
                later = [at[k] + shift for k in ("discount", "vat", "total") if at[k] is not None and at[k] + shift > prev]
                base = prev if prev >= 0 else (min(later) - 1 if later else len(src) - 1)
                values = [""] * width
                values[-1] = finance.format_like(sample, want[key], op.currency)
                values[max(0, width - 2)] = label[key]
                prev = d.add_row(sid, values, base)
                shift += 1
        self.calculations.append({k: [str(x) for x in v] if isinstance(v, list) else str(v) for k, v in t.items()})
        if skipped:
            self.notes.append(f"{skipped} row(s) without a readable quantity or price were left out of the calculation.")
        return f"Worked out {len(real)} line(s): subtotal {finance.show(t['subtotal'], op.currency)}, VAT {finance.show(t['vat'], op.currency)}, total {finance.show(t['total'], op.currency)}."

    def _format_text(self, op, d):
        n = d.format(op.targets, op.font, op.size, op.color, op.bold, op.italic, op.align)
        return f"Formatted {n} paragraph(s)."

    def _restyle_table(self, op, d):
        d.restyle_table(op.table, op.header_color or self.brand.get("color") or "1E3A8A", op.banded, op.grid)
        return "Restyled a table."

    def _page_setup(self, op, d):
        d.page_setup(op.orientation, op.size, op.margins_cm, op.border)
        return "Changed the page setup."

    def _header_footer(self, op, d):
        d.header_footer(op.header, op.footer, op.page_numbers)
        return "Updated the header and footer."

    def _logo(self) -> Path:
        logo = self.brand.get("logo_path")
        if not logo:
            raise DocError("no_logo", "No company logo is saved. Add one under Company details first.")
        return Path(logo)

    def _add_logo(self, op, d):
        d.insert_logo(self._logo(), op.width_cm, op.align)
        return "Added the company logo."

    # -- Excel ----------------------------------------------------------------
    def _set_cells(self, op, x):
        return f"Changed {x.set_cells(op.sheet, op.cells)} cell(s)."

    def _add_sheet_rows(self, op, x):
        x.add_rows(op.sheet, op.after_row, op.rows)
        return f"Added {len(op.rows)} row(s)."

    def _delete_sheet_rows(self, op, x):
        x.delete_rows(op.sheet, op.rows)
        return f"Removed {len(set(op.rows))} row(s)."

    def _add_sheet(self, op, x):
        x.add_sheet(op.name, op.rows, self.brand.get("color") or "1E3A8A")
        return f"Added the sheet “{op.name}”."

    def _format_cells(self, op, x):
        x.format_range(op.sheet, op.range, op.bold, op.color, op.fill, op.number_format, op.align, op.size)
        return f"Formatted {op.range}."

    def _remove_duplicates(self, op, x):
        gone = x.dedupe(op.sheet, op.header_row, op.columns)
        return f"Removed {len(gone)} repeated row(s)" + (f": rows {', '.join(map(str, gone[:20]))}." if gone else ".")

    def _sort_rows(self, op, x):
        x.sort(op.sheet, op.header_row, op.column, op.descending)
        return f"Sorted by column {op.column}."

    def _add_sheet_chart(self, op, x):
        x.add_chart(op.sheet, op.kind, op.title, op.labels, op.values, op.place_at)
        return f"Added the chart “{op.title}”."

    # -- PowerPoint --------------------------------------------------------------
    def _set_slide_text(self, op, s):
        s.set_text(op.target, op.lines)
        return "Changed text on a slide."

    def _set_slide_table_cells(self, op, s):
        for c in op.cells:
            s.set_cell(op.target, c.row, c.col, c.text)
        return f"Changed {len(op.cells)} table cell(s)."

    def _add_slide(self, op, s):
        v = op.slide
        s.add_slide(v.title, v.bullets, v.table, v.chart.model_dump() if v.chart else None, op.after, self.brand.get("color") or "1E3A8A")
        return f"Added the slide “{v.title}”."

    def _delete_slides(self, op, s):
        for i in op.slides:
            s.delete_slide(i)
        return f"Removed {len(op.slides)} slide(s)."

    def _reorder_slides(self, op, s):
        s.reorder(op.order)
        return "Reordered the slides."

    def _format_slides(self, op, s):
        s.format(op.slides, op.font, op.size, op.color, op.bold, op.title_color)
        return "Changed the look of the slides."

    # -- PDF, conversion and new files ----------------------------------------------
    def _pdf(self, name: str, op, it: Item) -> str:
        if name == "replace_text":
            n, warn = pdf.replace_text(it.path, op.find, op.new, op.match_case, op.whole_word)
            if not n:
                raise DocError("not_found", f"“{op.find}” was not found in the text of this PDF, so nothing was replaced.")
            self.notes += warn
            return f"Replaced “{op.find}” with “{op.new}” in {n} place(s)."
        if name == "select_pages":
            pdf.select(it.path, op.pages, it.path)
            return f"Kept {len(op.pages)} page(s) in the order asked."
        if name == "rotate_pages":
            pdf.rotate(it.path, op.pages, op.degrees)
            return f"Turned {len(op.pages) or 'all'} page(s) by {op.degrees} degrees."
        if name == "watermark":
            pdf.stamp(it.path, watermark=op.text)
            return f"Added the watermark “{op.text}”."
        if name == "header_footer":
            pdf.stamp(it.path, op.header, op.footer, op.page_numbers)
            return "Added the header and footer."
        if name == "add_logo":
            pdf.stamp(it.path, logo=self._logo())
            return "Added the company logo."
        return self._convert(op, it)

    def _convert(self, op, it: Item) -> str:
        self.flush(it)
        before = it.ext
        it.path, notes = convert.export(it.path, op.to.lower().lstrip("."), self.work)
        self.notes += notes
        return f"Converted {before.upper()} to {it.ext.upper()}."

    def _create(self, name: str, op) -> str:
        if op.new_file in self.files:
            raise DocError("bad_step", f"The id {op.new_file} is already used.")
        title = safe_name(op.name.rsplit(".", 1)[0] if op.name.lower().endswith((".docx", ".xlsx", ".pptx", ".pdf")) else op.name)
        ext = {"create_workbook": "xlsx", "extract_tables": "xlsx", "create_presentation": "pptx"}.get(name) or (op.to if name == "merge_files" else "docx")
        out = self.work / f"{op.new_file.replace('/', '_')}.{ext}"
        msg = f"Created “{title}”."
        if name == "create_document":
            create.build_docx({**op.model_dump(), "blocks": [{k: v for k, v in b.model_dump().items() if v not in (None, "", [])} for b in op.blocks]}, self.brand, out)
        elif name == "create_invoice":
            r = create.invoice(op.model_dump(), self.brand, out)
            self.missing += r["missing"]
            if r["calculation"]:
                self.calculations.append(r["calculation"])
        elif name == "create_workbook":
            create.build_xlsx([s.model_dump() for s in op.sheets], self.brand, out)
            bad = convert.recalc(out, self.work)
            if bad:
                self.notes.append(f"{bad} formula(s) end in an error. Open the file and check them.")
        elif name == "create_presentation":
            create.build_pptx({**op.model_dump(), "slides": [s.model_dump() for s in op.slides]}, self.brand, out)
        elif name == "merge_files":
            msg = self._merge(op, out)
        elif name == "extract_tables":
            tables = []
            for f in op.files:
                it = self.item(f)
                self.flush(it)
                if it.family == "xlsx":
                    tables += [(it.name, r) for _, r in tables_of([], ExcelFile(it.path))]
                else:
                    a = analyze(it.path, it.name)
                    if a["scan"] and not a["tables"]:
                        raise DocError("scanned", f"{it.name} is a scan, so its tables can't be copied out reliably. Convert it to Word and check the figures.")
                    tables += [(it.name, r) for _, r in tables_of(a["outline"])]
            _, notes = convert._tables_to_xlsx(tables, out)
            self.notes += notes
            msg = f"Copied {len(tables)} table(s) into “{title}”."
        self.files[op.new_file] = Item(op.new_file, out, title)
        self.files[op.new_file].touched = True
        self.last = op.new_file
        return msg

    def _merge(self, op, out: Path) -> str:
        its = [self.item(f) for f in op.files]
        for it in its:
            self.flush(it)
        if op.to == "docx":
            if any(i.family != "docx" for i in its):
                raise DocError("bad_step", "Only Word files can be joined into a Word file. Join them as a PDF instead.")
            shutil.copyfile(its[0].path, out)
            base = WordFile(out)
            for i in its[1:]:
                base.append(WordFile(i.path))
            base.save()
        else:
            parts = []
            for n, i in enumerate(its):
                folder = self.work / f"merge{n}"
                folder.mkdir()
                parts.append(i.path if i.ext == "pdf" else convert.export(i.path, "pdf", folder)[0])
            pdf.merge(parts, out)
        return f"Joined {len(its)} files."
