"""Text recognition for scans and photos, with how sure the engine was of each word."""
import shutil
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageOps, UnidentifiedImageError

from .config import settings
from .errors import DocError
from .textutil import numbers_in

Image.MAX_IMAGE_PIXELS = 120_000_000
LANGS = "eng+ara+urd+hin"
SURE = 70


def load_image(path: Path) -> list[Image.Image]:
    try:
        img = Image.open(path)
        frames = []
        for i in range(min(getattr(img, "n_frames", 1), 100)):
            img.seek(i)
            frames.append(ImageOps.exif_transpose(img).convert("RGB"))
        return frames
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as e:
        raise DocError("corrupt", "This picture is damaged or too large to open.") from e


def _langs() -> str:
    import pytesseract
    have = set(pytesseract.get_languages(config=""))
    return "+".join(x for x in LANGS.split("+") if x in have) or "eng"


def _dark_on_light(img: Image.Image) -> Image.Image:
    """Turns light text on a dark band (table headings, totals) into dark on light. It is skipped by the reader otherwise."""
    grey = img.convert("L")
    around = grey.resize((max(1, grey.width // 6), max(1, grey.height // 6)), Image.BOX).filter(ImageFilter.MedianFilter(7))
    mask = around.point(lambda v: 255 if v < 120 else 0)
    if not mask.getbbox():
        return grey
    # The band becomes white and its edge goes, or the reader takes the whole band for a picture.
    lifted = ImageChops.subtract(grey, around.resize(grey.size, Image.BILINEAR)).point(lambda v: max(0, 255 - 2 * v))
    edge = mask.filter(ImageFilter.MaxFilter(5)).resize(grey.size, Image.NEAREST)
    out = Image.composite(Image.new("L", grey.size, 255), grey, edge)
    return Image.composite(lifted, out, mask.resize(grey.size, Image.NEAREST))


def read(img: Image.Image) -> dict:
    """{text, confidence, uncertain: [words]}"""
    if not shutil.which("tesseract"):
        raise DocError("no_ocr", "Text recognition is not installed on the server.")
    import pytesseract
    if max(img.size) < 1600:
        k = 1600 / max(img.size)
        img = img.resize((int(img.width * k), int(img.height * k)), Image.LANCZOS)
    img = _dark_on_light(img)
    langs = _langs()
    try:
        d = pytesseract.image_to_data(img, lang="eng", output_type=pytesseract.Output.DICT, timeout=60)
        conf = [float(c) for c, t in zip(d["conf"], d["text"]) if t.strip() and float(c) >= 0]
        if not conf or sum(conf) / len(conf) < 75:  # English alone reads badly: try all languages
            d2 = pytesseract.image_to_data(img, lang=langs, output_type=pytesseract.Output.DICT, timeout=90)
            conf2 = [float(c) for c, t in zip(d2["conf"], d2["text"]) if t.strip() and float(c) >= 0]
            if conf2 and (not conf or sum(conf2) / len(conf2) >= sum(conf) / len(conf) or len(conf2) > len(conf)):
                d, conf = d2, conf2
    except RuntimeError as e:
        raise DocError("timeout", "Reading this scan took too long.") from e
    lines: dict[tuple, list[str]] = {}
    unsure = []
    for i, t in enumerate(d["text"]):
        if not t.strip():
            continue
        lines.setdefault((d["block_num"][i], d["par_num"][i], d["line_num"][i]), []).append(t)
        if float(d["conf"][i]) < SURE:
            unsure.append({"text": t, "confidence": round(float(d["conf"][i])), "number": bool(numbers_in(t))})
    unsure.sort(key=lambda w: (not w["number"], w["confidence"]))
    return {"text": "\n".join(" ".join(ws) for ws in lines.values()), "confidence": round(sum(conf) / len(conf)) if conf else 0, "uncertain": unsure[:40]}


def read_pdf(path: Path, which: list[int]) -> dict[int, dict]:
    from .pdf import render
    return {i: read(render(path, i, 220)) for i in which[: settings().max_ocr_pages]}
