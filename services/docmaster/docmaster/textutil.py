"""Text helpers shared by the editors."""
import re

ARABIC = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]")
DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹٫٬", "01234567890123456789.,")
NUM = re.compile(r"(?<![\w.])[-(]?\d[\d,\u00a0]*(?:\.\d+)?|(?<![\w.])\.\d+")


def is_rtl(text: str) -> bool:
    letters = [c for c in text if c.isalpha()]
    return bool(letters) and sum(1 for c in letters if ARABIC.match(c)) > len(letters) / 2


def western_digits(s: str) -> str:
    return s.translate(_DIGITS)


def numbers_in(text: str) -> list[str]:
    """Every number in the text in one normal form: 1,250.00 and 1250 are the same number."""
    out = []
    for m in NUM.finditer(western_digits(text or "")):
        s = m.group(0).replace(",", "").replace("\u00a0", "").lstrip("(")
        neg = s.startswith("-")
        s = s.lstrip("-")
        if "." in s:
            s = s.rstrip("0").rstrip(".")
        s = s.lstrip("0") or "0"
        if s.startswith("."):
            s = "0" + s
        out.append(("-" if neg else "") + s)
    return out


def language_of(text: str) -> str:
    letters = [c for c in text if c.isalpha()]
    if not letters:
        return "unknown"
    n = len(letters)
    if sum(1 for c in letters if DEVANAGARI.match(c)) > n * 0.3:
        return "hi"
    if sum(1 for c in letters if ARABIC.match(c)) > n * 0.3:
        urdu = sum(text.count(c) for c in "ٹڈڑںھہےگچپ")
        return "ur" if urdu > n * 0.04 else "ar"
    return "en" if sum(1 for c in letters if c.isascii()) > n * 0.9 else "other"


def find_all(hay: str, needle: str, match_case: bool, whole: bool = False) -> list[tuple[int, int]]:
    if not needle:
        return []
    pat = re.escape(needle).replace(r"\ ", r"\s+")
    if whole:
        pat = rf"(?<!\w){pat}(?!\w)"
    return [m.span() for m in re.finditer(pat, hay, 0 if match_case else re.I)]
