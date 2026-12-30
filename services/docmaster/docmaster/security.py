"""Checks on uploaded files before anything opens them.

Uploaded files are untrusted. Office macros and embedded programs are removed from the working copy
(the original stays as uploaded), links that would make the converter fetch something are cut, and
archives that unpack to an unreasonable size are refused.
"""
import io
import posixpath
import re
import zipfile

from defusedxml import ElementTree as SafeET
from lxml import etree

from .config import settings
from .errors import DocError

MAX_ENTRIES = 5000
MAX_RATIO = 200

_ACTIVE = re.compile(r"(vbaProject|vbaData|/activeX/|/embeddings/.*\.bin$|attachedToolbars|\.exe$|\.dll$|\.js$|\.vbs$|\.bat$|\.cmd$|\.ps1$)", re.I)
_REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"


def check_zip(data: bytes) -> None:
    """Refuses ZIP bombs, path traversal and encrypted entries."""
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as e:
        raise DocError("corrupt", "This file is damaged and can't be opened.") from e
    infos = z.infolist()
    if len(infos) > MAX_ENTRIES:
        raise DocError("zip_bomb", "This archive holds too many files.")
    total = 0
    for i in infos:
        name = i.filename.replace("\\", "/")
        if name.startswith("/") or ".." in name.split("/") or re.match(r"^[A-Za-z]:", name):
            raise DocError("unsafe_path", "This archive contains unsafe file paths, so it was not opened.")
        if i.flag_bits & 0x1:
            raise DocError("password", "This archive is protected with a password.")
        total += i.file_size
        if i.file_size > 10_000_000 and i.compress_size and i.file_size / i.compress_size > MAX_RATIO:
            raise DocError("zip_bomb", "This file unpacks to an unsafe size, so it was not opened.")
    if total > settings().max_unpacked_bytes:
        raise DocError("zip_bomb", "This file unpacks to an unsafe size, so it was not opened.")


def clean_office(data: bytes) -> tuple[bytes, list[str]]:
    """Copy of an OOXML file without macros, embedded programs or auto-loading links."""
    check_zip(data)
    src = zipfile.ZipFile(io.BytesIO(data))
    dropped: set[str] = {i.filename for i in src.infolist() if _ACTIVE.search(i.filename)}
    notes: list[str] = []
    cut_links = 0
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            if info.filename in dropped or info.is_dir():
                continue
            body = src.read(info.filename)
            if info.filename.endswith((".xml", ".rels")):
                try:
                    SafeET.fromstring(body)  # refuses entity tricks
                except SafeET.ParseError:
                    pass
                except Exception as e:
                    raise DocError("unsafe_xml", "This file contains unsafe content, so it was not opened.") from e
            if info.filename.endswith(".rels"):
                root = etree.fromstring(body, etree.XMLParser(resolve_entities=False, no_network=True))
                base = posixpath.dirname(posixpath.dirname(info.filename))
                changed = False
                for rel in list(root):
                    target = rel.get("Target", "")
                    full = posixpath.normpath(posixpath.join(base, target)).lstrip("/") if not target.startswith("/") else target.lstrip("/")
                    kind = rel.get("Type", "").rsplit("/", 1)[-1]
                    if rel.get("TargetMode") == "External" and kind != "hyperlink":
                        rel.set("Target", "about:blank")
                        cut_links += 1
                        changed = True
                    elif full in dropped:
                        root.remove(rel)
                        changed = True
                if changed:
                    body = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            elif info.filename == "[Content_Types].xml":
                root = etree.fromstring(body, etree.XMLParser(resolve_entities=False, no_network=True))
                for el in list(root):
                    if el.get("PartName", "").lstrip("/") in dropped:
                        root.remove(el)
                    elif "macroEnabled" in (el.get("ContentType") or ""):
                        el.set("ContentType", re.sub(
                            r"application/vnd\.ms-(word\.document|excel\.sheet|powerpoint\.presentation)\.macroEnabled\.main\+xml",
                            lambda m: {
                                "word.document": "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
                                "excel.sheet": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
                                "powerpoint.presentation": "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
                            }[m.group(1)],
                            el.get("ContentType"),
                        ))
                body = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            dst.writestr(info.filename, body)
    if dropped:
        notes.append("Macros or embedded programs were found. They were never run and are left out of edited copies.")
    if cut_links:
        notes.append("Links that load content from outside the file were switched off.")
    return out.getvalue(), notes


def pdf_notes(data: bytes) -> list[str]:
    if re.search(rb"/(JavaScript|JS|Launch|EmbeddedFile|RichMedia)\b", data):
        return ["This PDF contains scripts, attachments or launch actions. They are never run."]
    return []


def safe_name(name: str, fallback: str = "document") -> str:
    name = re.sub(r"[\x00-\x1f\\/:*?\"<>|]+", " ", name or "").strip(" .")
    return re.sub(r"\s+", " ", name)[:120] or fallback
