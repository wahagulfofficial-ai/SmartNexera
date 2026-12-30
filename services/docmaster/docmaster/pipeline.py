"""The orchestrator. Fetches files, hands each step to its specialist, checks the result and delivers it."""
import io
import re
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import urlparse

import httpx

from . import convert, ops
from .agents import LanguageAgent
from .analyze import analyze
from .config import settings
from .errors import DocError
from .execute import Desk
from .formats import MIME, SUPPORTED, detect, ext_of, family
from .llm import LLM, Usage, ready
from .quality import check
from .security import check_zip, clean_office, pdf_notes, safe_name

MAX_ZIP_FILES = 25


def _allowed(url: str) -> str:
    u = urlparse(url)
    host = (u.hostname or "").lower()
    hosts = settings().storage_hosts
    local = host in ("localhost", "127.0.0.1") and host in hosts
    if (u.scheme != "https" and not local) or host not in hosts or u.username:
        raise DocError("bad_url", "This storage address is not allowed.")
    return url


def fetch(url: str) -> bytes:
    limit = settings().max_file_bytes
    buf = bytearray()
    try:
        with httpx.stream("GET", _allowed(url), timeout=60, follow_redirects=False) as r:
            if r.status_code != 200:
                raise DocError("missing_file", "The file could not be read from storage.")
            for part in r.iter_bytes():
                buf += part
                if len(buf) > limit:
                    raise DocError("too_large", f"This file is larger than {limit // 1048576} MB.")
    except httpx.HTTPError as e:
        raise DocError("missing_file", "The file could not be read from storage.") from e
    return bytes(buf)


def store(url: str, path: Path, mime: str) -> None:
    try:
        r = httpx.put(_allowed(url), content=path.read_bytes(), headers={"content-type": mime, "x-upsert": "true"}, timeout=120, follow_redirects=False)
    except httpx.HTTPError as e:
        raise DocError("not_saved", "The finished file could not be saved. Nothing was changed.") from e
    if r.status_code not in (200, 201):
        raise DocError("not_saved", "The finished file could not be saved. Nothing was changed.")


def load(data: bytes, name: str, fid: str, work: Path) -> list[tuple[str, Path, str, list[str]]]:
    """Checks a file and returns [(id, working copy, name, notes)]. A ZIP gives one entry per document inside."""
    ext = detect(data, name)
    folder = work / re.sub(r"\W", "_", fid)
    folder.mkdir(parents=True, exist_ok=True)
    if ext == "zip":
        check_zip(data)
        out, skipped = [], []
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = [i for i in z.infolist() if not i.is_dir() and not Path(i.filename).name.startswith((".", "~$")) and "__MACOSX" not in i.filename]
            for i in names[:MAX_ZIP_FILES]:
                inner = safe_name(Path(i.filename.replace("\\", "/")).name)
                if ext_of(inner) not in SUPPORTED or ext_of(inner) == "zip":
                    skipped.append(inner)
                    continue
                out += load(z.read(i), inner, f"{fid}.{len(out) + 1}", work)
        if not out:
            raise DocError("empty_zip", "This archive holds no documents that can be opened.")
        if skipped or len(names) > MAX_ZIP_FILES:
            out[0][3].append("Some files in the archive were skipped: " + ", ".join(skipped[:10]) + ("" if len(names) <= MAX_ZIP_FILES else f" and everything after the first {MAX_ZIP_FILES}") + ".")
        return out
    notes: list[str] = []
    if ext in ("docx", "xlsx", "pptx"):
        data, notes = clean_office(data)
    elif ext in ("odt", "ods", "odp"):
        check_zip(data)
    elif ext == "pdf":
        notes = pdf_notes(data)
    src = folder / f"source.{ext}"
    src.write_bytes(data)
    path, more = convert.to_working(src, ext, folder)
    return [(fid, path, name, notes + more)]


def _public(a: dict) -> dict:
    """The analysis kept with the version. The outline is cut so a huge file can't fill the database."""
    size, out = 0, []
    for b in a["outline"]:
        size += len(str(b))
        if size > 400_000:
            break
        out.append(b)
    return {**a, "outline": out, "text": a["text"][:200_000], "outline_cut": len(out) < len(a["outline"])}


def _examine(data: bytes, name: str, fid: str, work: Path) -> tuple[dict, Path | None]:
    """The analysis of a stored file, and its working copy (None for an archive)."""
    parts = load(data, name, fid, work)
    if detect(data, name) != "zip":
        _, path, n, notes = parts[0]
        return analyze(path, n, notes), path
    each = [analyze(p, n, notes) for _, p, n, notes in parts]
    texts = sum(len(x["text"]) for x in each)
    return {
        **each[0], "format": "zip", "type": "archive", "financial": any(x["financial"] for x in each), "pages": None, "missing": [], "scan": None,
        "outline": [{"id": fid, "type": "archive_file", "name": n, "format": x["format"], "document": x["type"], "text": x["text"][:3000]} for (fid, _, n, _), x in zip(parts, each)],
        "text": "\n\n".join(x["text"] for x in each), "warnings": [w for x in each for w in x["warnings"]],
        "words": sum(x["words"] for x in each), "tables": sum(x["tables"] for x in each),
        "money": {"tables_checked": sum(x["money"]["tables_checked"] for x in each), "problems": [p for x in each for p in x["money"]["problems"]]},
        "files": [{"id": fid, "name": n, "analysis": _public(x)} for (fid, _, n, _), x in zip(parts, each)] if texts < 600_000 else [],
    }, None


def run_analyze(req: dict) -> dict:
    with tempfile.TemporaryDirectory(prefix="dm-") as tmp:
        work = Path(tmp)
        f = req["file"]
        data = fetch(f["url"])
        a, path = _examine(data, f["name"], f.get("id", "f1"), work)
        if path is not None and req.get("preview"):
            store(req["preview"]["url"], convert.preview(path, work), "application/pdf")
        return {"analysis": _public(a), "preview": path is not None, "ext": detect(data, f["name"]), "size": len(data)}


# Files in these formats are edited as Word, Excel or PowerPoint and then turned back into what they were.
KEEP = {"txt", "md", "csv", "odt", "ods", "odp", "rtf"}


def run_execute(req: dict) -> dict:
    usage = Usage()
    with tempfile.TemporaryDirectory(prefix="dm-") as tmp:
        work = Path(tmp)
        brand = dict(req.get("brand") or {})
        if brand.get("logo_url"):
            logo = work / "logo"
            raw = fetch(brand.pop("logo_url"))
            kind = detect(raw, "logo.png") if raw[:4] == b"\x89PNG" else detect(raw, "logo.jpg")
            logo = logo.with_suffix(f".{kind}")
            logo.write_bytes(raw)
            brand["logo_path"] = logo
        desk = Desk(work, brand, LanguageAgent(LLM(usage)) if ready() else None)
        was: dict[str, tuple[str, str]] = {}
        for f in req.get("files", []):
            for fid, path, name, notes in load(fetch(f["url"]), f["name"], f["id"], work):
                desk.add(fid, path, name)
                was[fid] = (path.suffix[1:].lower(), ext_of(name))
                desk.notes += [n for n in notes if "opened as" in n or "Macros" in n]
        log = []
        for i, s in enumerate(req["steps"]):
            op = ops.parse(s["op"], s.get("args") or {})
            try:
                log.append({"step": i + 1, "op": s["op"], "agent": op.agent, "done": desk.run(s.get("file"), op)})
            except DocError as e:
                # All or nothing: a half-finished document is never delivered.
                raise DocError(e.code, f"Step {i + 1} could not be done: {e.message} No new version was made.") from e
        wanted = [r for r in req.get("result") or [] if r in desk.files and desk.files[r].touched] or ([desk.last] if desk.last else [])
        if not wanted:
            raise DocError("nothing", "There was nothing to do.")
        items = [desk.files[w] for w in dict.fromkeys(wanted)]
        for n, it in enumerate(items):
            desk.flush(it)
            working, original = was.get(it.id, ("", ""))
            if original in KEEP and it.ext == working:
                folder = work / f"back{n}"
                folder.mkdir()
                it.path, notes = convert.export(it.path, original, folder)
                desk.notes += [x for x in notes if original != "csv" or "one sheet" in x]
        main = items[0]
        stem = _stem(main.name)
        final, ext = main.path, main.ext
        if len(items) > 1:
            final, ext = work / "result.zip", "zip"
            used: set[str] = set()
            with zipfile.ZipFile(final, "w", zipfile.ZIP_DEFLATED) as z:
                for it in items:
                    n = _stem(it.name)
                    while f"{n}.{it.ext}" in used:
                        n += " (2)"
                    used.add(f"{n}.{it.ext}")
                    z.write(it.path, f"{n}.{it.ext}")
        size = final.stat().st_size
        if size > settings().max_file_bytes:
            raise DocError("too_large", "The finished file is too large to save.")
        # The finished file is opened again from its bytes, exactly as it will be next time.
        try:
            analysis, path = _examine(final.read_bytes(), f"{stem}.{ext}", "f1", work / "check")
            pre = convert.preview(path or main.path, work / "check")
        except DocError as e:
            raise DocError("check_failed", "The finished file did not pass its check, so it was not saved. The earlier version is unchanged.") from e
        same_kind = main.id in was and len(items) == 1 and family(ext) == was[main.id][0]
        quality = check(analysis, pre, req.get("before_text") if same_kind else None, desk.missing, desk.notes, desk.calculations)
        store(req["output"]["url"], final, MIME.get(ext, "application/octet-stream"))
        store(req["preview"]["url"], pre, "application/pdf")
        return {"ext": ext, "mime": MIME.get(ext, "application/octet-stream"), "size": size, "stem": stem, "creates": main.id not in was,
                "log": log, "quality": quality, "analysis": _public(analysis), "usage": usage.dict()}


def _stem(name: str) -> str:
    return safe_name(re.sub(r"\.[A-Za-z0-9]{2,5}$", "", name))
