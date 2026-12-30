"""Which formats are supported, and how a file's real type is recognised from its bytes."""
import io
import zipfile

from .errors import DocError

WORD = {"docx", "doc", "rtf", "odt", "txt", "md"}
SHEET = {"xlsx", "xls", "csv", "ods"}
SLIDES = {"pptx", "ppt", "odp"}
IMAGE = {"png", "jpg", "jpeg", "webp", "tiff", "tif"}
SUPPORTED = WORD | SHEET | SLIDES | IMAGE | {"pdf", "zip"}

MIME = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "pdf": "application/pdf",
    "odt": "application/vnd.oasis.opendocument.text",
    "ods": "application/vnd.oasis.opendocument.spreadsheet",
    "odp": "application/vnd.oasis.opendocument.presentation",
    "rtf": "application/rtf",
    "txt": "text/plain; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
    "csv": "text/csv; charset=utf-8",
    "png": "image/png",
    "zip": "application/zip",
}

# What each working format can be exported to. The website shows only these.
EXPORTS = {
    "docx": ["docx", "pdf", "odt", "rtf", "txt", "md", "xlsx"],
    "xlsx": ["xlsx", "pdf", "ods", "csv", "docx"],
    "pptx": ["pptx", "pdf", "odp", "txt"],
    "pdf": ["pdf", "docx", "xlsx", "txt", "md"],
    "image": ["pdf", "docx", "txt"],
}


def ext_of(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def family(ext: str) -> str:
    if ext in WORD:
        return "docx"
    if ext in SHEET:
        return "xlsx"
    if ext in SLIDES:
        return "pptx"
    if ext in IMAGE:
        return "image"
    return ext


def _zip_kind(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = set(z.namelist())
            if "mimetype" in names and z.getinfo("mimetype").file_size < 200:
                m = z.read("mimetype").decode("ascii", "ignore")
                for key, ext in (("opendocument.text", "odt"), ("opendocument.spreadsheet", "ods"), ("opendocument.presentation", "odp")):
                    if key in m:
                        return ext
            if "word/document.xml" in names:
                return "docx"
            if "xl/workbook.xml" in names:
                return "xlsx"
            if "ppt/presentation.xml" in names:
                return "pptx"
            return "zip"
    except (zipfile.BadZipFile, KeyError) as e:
        raise DocError("corrupt", "This file is damaged and can't be opened.") from e


def detect(data: bytes, name: str) -> str:
    """Real type from the bytes. The file name only decides between plain-text types."""
    ext = ext_of(name)
    if ext not in SUPPORTED:
        raise DocError("unsupported", f"Files of type .{ext or 'unknown'} are not supported.")
    if not data:
        raise DocError("empty", "This file is empty.")
    real = None
    if data[:1024].lstrip()[:5] == b"%PDF-" or b"%PDF-" in data[:1024]:
        real = "pdf"
    elif data[:4] == b"PK\x03\x04":
        real = _zip_kind(data)
    elif data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        if b"E\x00n\x00c\x00r\x00y\x00p\x00t\x00e\x00d\x00P\x00a\x00c\x00k\x00a\x00g\x00e" in data:
            raise DocError("password", "This file is protected with a password. Remove the password and upload it again.")
        real = ext if ext in {"doc", "xls", "ppt"} else None
    elif data[:5] == b"{\\rtf":
        real = "rtf"
    elif data[:8] == b"\x89PNG\r\n\x1a\n":
        real = "png"
    elif data[:3] == b"\xff\xd8\xff":
        real = "jpg"
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        real = "webp"
    elif data[:4] in (b"II*\x00", b"MM\x00*"):
        real = "tiff"
    elif ext in {"txt", "md", "csv"} and b"\x00" not in data[:4096].replace(b"\xff\xfe", b"")[:4096] or data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        real = ext if ext in {"txt", "md", "csv"} else None
    if real is None:
        raise DocError("mismatch", f"The contents of this file don't match its .{ext} name, so it was not opened.")
    if family(real) != family(ext):
        raise DocError("mismatch", f"This file is named .{ext} but is really a {real.upper()} file. Rename it and upload it again.")
    return real


def decode_text(data: bytes) -> str:
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", "replace")
    for enc in ("utf-8-sig", "cp1256" if any(b >= 0xC0 for b in data[:4000]) else "cp1252"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", "replace")
