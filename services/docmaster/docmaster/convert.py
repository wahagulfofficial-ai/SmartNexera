"""Turns one format into another. Lossy routes say so."""
import csv
import io
import shutil
from pathlib import Path

import openpyxl
from PIL import Image

from . import create, ocr, office, pdf
from .errors import DocError
from .excel import ExcelFile, show, store_results
from .formats import EXPORTS, decode_text, ext_of, family
from .slides import SlideFile
from .textutil import NUM
from .word import WordFile

OFFICE = {"docx", "xlsx", "pptx"}


def to_working(src: Path, ext: str, work: Path) -> tuple[Path, list[str]]:
    """A copy in the format DocMaster edits: docx, xlsx, pptx, pdf or a picture."""
    fam = family(ext)
    dest = work / f"{src.stem}.{fam}"
    if ext in OFFICE or ext == "pdf":
        if src != dest:
            shutil.copyfile(src, dest)
        return dest, []
    if fam == "image":
        return src, []
    if ext in ("txt", "md"):
        _text_to_docx(decode_text(src.read_bytes()), ext == "md", dest)
        return dest, []
    if ext == "csv":
        _csv_to_xlsx(src, dest)
        return dest, []
    if ext in ("doc", "rtf", "odt", "xls", "ods", "ppt", "odp"):
        made = office.convert(src, fam, work)
        return made, [f"This .{ext} file was opened as {fam.upper()} for editing. Small layout differences are possible."]
    raise DocError("unsupported", f"Files of type .{ext} are not supported.")


def _csv_to_xlsx(src: Path, dest: Path) -> None:
    text = decode_text(src.read_bytes())
    head = [ln for ln in text.splitlines()[:50] if ln.strip()]
    # The separator that splits the most lines into the same number of cells.
    def score(sep: str) -> tuple[int, int]:
        counts = [len(r) for r in csv.reader(head, delimiter=sep)]
        common = max(set(counts), key=counts.count, default=1)
        return (counts.count(common) if common > 1 else 0, common)
    sep = max(",;\t|", key=score)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Data"
    from .excel import to_value
    for row in csv.reader(io.StringIO(text), delimiter=sep):
        # A CSV cell that looks like a formula stays text, so opening it can't run anything.
        ws.append([v if v.startswith("=") else to_value(v) for v in row])
    for r in ws.iter_rows():
        for c in r:
            if isinstance(c.value, str) and c.value.startswith("="):
                c.data_type = "s"
    wb.save(dest)


def _text_to_docx(text: str, markdown: bool, dest: Path) -> None:
    blocks: list[dict] = []
    if not markdown:
        blocks = [{"type": "paragraph", "text": p} for p in text.replace("\r\n", "\n").split("\n")]
    else:
        lines = text.replace("\r\n", "\n").split("\n")
        i = 0
        while i < len(lines):
            ln = lines[i]
            s = ln.strip()
            if s.startswith("#"):
                n = len(s) - len(s.lstrip("#"))
                blocks.append({"type": "heading", "level": min(n, 3), "text": s[n:].strip()})
            elif s[:2] in ("- ", "* ", "+ "):
                if blocks and blocks[-1]["type"] == "bullets":
                    blocks[-1]["items"].append(s[2:])
                else:
                    blocks.append({"type": "bullets", "items": [s[2:]]})
            elif s.startswith("|") and i + 1 < len(lines) and set(lines[i + 1].strip()) <= set("|-: "):
                rows = [[c.strip() for c in s.strip("|").split("|")]]
                i += 2
                while i < len(lines) and lines[i].strip().startswith("|"):
                    rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                    i += 1
                blocks.append({"type": "table", "rows": rows})
                continue
            elif s:
                if blocks and blocks[-1]["type"] == "paragraph" and i and lines[i - 1].strip():
                    blocks[-1]["text"] += " " + s
                else:
                    blocks.append({"type": "paragraph", "text": s})
            i += 1
    create.build_docx({"blocks": blocks, "letterhead": False, "page_numbers": False}, {}, dest)


def blocks_to_text(outline: list[dict], markdown: bool) -> str:
    out = []
    for b in outline:
        if b["type"] == "paragraph":
            style = b.get("style", "").lower()
            t = b["text"]
            if markdown and (style == "title" or style.startswith("heading")):
                level = 1 if style == "title" else int("".join(c for c in style if c.isdigit()) or 1)
                t = "#" * level + " " + t
            elif "list bullet" in style:
                t = "- " + t
            out.append(t)
        elif b["type"] == "table":
            rows = [[c.replace("\n", " ").replace("|", "\\|" if markdown else "|") for c in r] for r in b["rows"]]
            if markdown and rows:
                out.append("\n".join(["| " + " | ".join(rows[0]) + " |", "|" + " --- |" * len(rows[0])] + ["| " + " | ".join(r) + " |" for r in rows[1:]]))
            else:
                out.append("\n".join("\t".join(r) for r in rows))
        elif b["type"] in ("page", "slide"):
            out.append(b.get("text") or "\n".join(s["text"] if "text" in s else "\n".join("\t".join(r) for r in s.get("rows", [])) for s in b.get("shapes", [])))
    return ("\n\n" if markdown else "\n").join(out).strip() + "\n"


def recalc(path: Path, work: Path) -> int:
    """Works out every formula and stores the results in the file. Returns the number of formula errors."""
    copy = office.convert(path, "xlsx", work / "recalc")
    return store_results(path, copy)


def export(path: Path, to: str, work: Path) -> tuple[Path, list[str]]:
    src = ext_of(path.name)
    fam = family(src)
    to = {"jpeg": "jpg", "word": "docx", "excel": "xlsx", "powerpoint": "pptx"}.get(to, to)
    if to == src:
        return path, []
    if to not in EXPORTS.get(fam, []):
        raise DocError("unsupported", f"{src.upper()} can't be turned into {to.upper()} here.")
    dest = work / f"{path.stem}.{to}"
    if fam == "image":
        return _image(path, to, dest)
    if fam == "pdf":
        return _pdf(path, to, dest)
    if to in ("txt", "md"):
        o = WordFile(path).outline() if fam == "docx" else SlideFile(path).outline()
        dest.write_text(blocks_to_text(o, to == "md"), encoding="utf-8")
        return dest, ["Only text and tables are kept in this format."]
    if fam == "docx" and to == "xlsx":
        return _tables_to_xlsx([(b["id"], b["rows"]) for b in WordFile(path).outline() if b["type"] == "table"], dest)
    if fam == "xlsx" and to == "csv":
        x = ExcelFile(path)
        with dest.open("w", newline="", encoding="utf-8-sig") as f:
            csv.writer(f).writerows(x.rows(x.wb.worksheets[0]))
        more = len(x.wb.worksheets) - 1
        return dest, [f"CSV holds one sheet. “{x.wb.worksheets[0].title}” was exported, {more} other sheet(s) were not."] if more else []
    if fam == "xlsx" and to == "docx":
        x = ExcelFile(path)
        blocks = []
        for ws in x.wb.worksheets:
            rows = [r for r in x.rows(ws, 2000) if any(r)]
            if rows:
                blocks += [{"type": "heading", "text": ws.title}, {"type": "table", "rows": rows}]
        create.build_docx({"blocks": blocks, "letterhead": False, "orientation": "landscape" if any(len(b["rows"][0]) > 7 for b in blocks if b["type"] == "table") else "portrait"}, {}, dest)
        return dest, ["Values were copied, not formulas."]
    return office.convert(path, to, work), []


def _tables_to_xlsx(tables: list[tuple[str, list[list[str]]]], dest: Path) -> tuple[Path, list[str]]:
    if not tables:
        raise DocError("no_tables", "No tables were found in this document.")
    create.build_xlsx([{"name": f"Table {i + 1}", "rows": [[_num(c) for c in r] for r in rows]} for i, (_, rows) in enumerate(tables)], {}, dest)
    return dest, [f"{len(tables)} table(s) were copied, one per sheet."]


def _num(cell: str):
    """'1,250.00' becomes a number. 'QAR 5' and phone numbers stay text."""
    from .excel import to_value
    s = str(cell or "").strip()
    return to_value(s) if NUM.fullmatch(s) else s.lstrip("=")


def _pdf(path: Path, to: str, dest: Path) -> tuple[Path, list[str]]:
    pages = pdf.pages(path)
    scans = [i for i, p in enumerate(pages) if p["scanned"]]
    notes = []
    if to == "xlsx":
        if scans:
            raise DocError("scanned", "This PDF is a scan, so tables can't be copied out reliably. Convert it to Word and check the figures.")
        return _tables_to_xlsx([(p["id"], t) for p in pages for t in p["tables"]], dest)
    read = ocr.read_pdf(path, scans) if scans else {}
    if read:
        low = min(r["confidence"] for r in read.values())
        notes.append(f"{len(read)} scanned page(s) were read by text recognition (lowest confidence {low}%). Check names and figures against the original.")
    if len(scans) > len(read):
        notes.append(f"{len(scans) - len(read)} scanned page(s) were not read, because of the page limit.")
    if to in ("txt", "md"):
        dest.write_text("\n\n".join(read[i]["text"] if i in read else p["text"] for i, p in enumerate(pages)) + "\n", encoding="utf-8")
        return dest, notes
    if len(scans) == len(pages):
        blocks = []
        for i in sorted(read):
            blocks += ([{"type": "page_break"}] if blocks else []) + [{"type": "paragraph", "text": t} for t in read[i]["text"].split("\n")]
    else:
        blocks = pdf.to_blocks(path)
        for i in sorted(read):
            blocks += [{"type": "heading", "level": 2, "text": f"Page {i + 1} (scanned)"}] + [{"type": "paragraph", "text": t} for t in read[i]["text"].split("\n")]
        notes.append("The text and tables were rebuilt for Word. Pictures and exact positions are not carried over.")
    create.build_docx({"blocks": blocks, "letterhead": False, "page_numbers": False}, {}, dest)
    return dest, notes


def _image(path: Path, to: str, dest: Path) -> tuple[Path, list[str]]:
    frames = ocr.load_image(path)
    if to == "pdf":
        frames[0].save(dest, "PDF", resolution=150, save_all=True, append_images=frames[1:])
        return dest, []
    reads = [ocr.read(f) for f in frames]
    text = "\n\n".join(r["text"] for r in reads)
    if not text.strip():
        raise DocError("no_text", "No readable text was found in this picture.")
    note = f"The text was read from a picture (confidence {min(r['confidence'] for r in reads)}%). Check names and figures against the original."
    if to == "txt":
        dest.write_text(text + "\n", encoding="utf-8")
    else:
        create.build_docx({"blocks": [{"type": "paragraph", "text": t} for t in text.split("\n") if t.strip()], "letterhead": False, "page_numbers": False}, {}, dest)
    return dest, [note]


def preview(path: Path, work: Path) -> Path:
    """The PDF shown on screen. It is made from the finished file itself, so it shows what will be downloaded."""
    ext = ext_of(path.name)
    if ext == "pdf":
        return path
    if family(ext) == "image":
        dest = work / "preview.pdf"
        frames = [f for f in ocr.load_image(path)]
        for f in frames:
            f.thumbnail((2400, 2400), Image.LANCZOS)
        frames[0].save(dest, "PDF", resolution=150, save_all=True, append_images=frames[1:])
        return dest
    if ext in ("txt", "md", "csv"):
        path, _ = to_working(path, ext, work)
    return office.convert(path, "pdf", work / "preview")
