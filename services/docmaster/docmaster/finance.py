"""Money maths with exact decimals. The AI never does arithmetic: it says which numbers, this code works them out."""
import re
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from .errors import DocError
from .textutil import western_digits

THREE_DECIMALS = {"KWD", "BHD", "OMR", "JOD", "TND"}


def dec(value) -> Decimal:
    try:
        d = Decimal(str(value))
    except InvalidOperation as e:
        raise DocError("bad_number", f"“{value}” is not a number.") from e
    if not d.is_finite():
        raise DocError("bad_number", f"“{value}” is not a number.")
    return d


def parse_money(text: str) -> Decimal | None:
    """Reads 'QAR 1,250.00', '(35.5)', '٤٥٠' and '5 pcs'. None when the text holds no single number."""
    s = western_digits(str(text or "")).replace("\u00a0", " ").strip()
    found = re.findall(r"\d[\d,]*(?:\.\d+)?|\.\d+", s)
    if len(found) != 1:
        return None
    n = Decimal(found[0].replace(",", ""))
    if re.match(r"^\(.*\)$", s) or re.search(r"-\s*[A-Za-z$€£]*\s*[\d.]", s):
        n = -n
    return n


def places(currency: str | None) -> int:
    return 3 if (currency or "").upper() in THREE_DECIMALS else 2


def money(d: Decimal, currency: str | None = None) -> Decimal:
    return d.quantize(Decimal(1).scaleb(-places(currency)), ROUND_HALF_UP)


def show(d: Decimal, currency: str | None = None) -> str:
    return f"{money(d, currency):,}"


def plain(d: Decimal) -> str:
    s = f"{d:f}"
    return s.rstrip("0").rstrip(".") if "." in s else s


def format_like(old: str, value: Decimal, currency: str | None = None) -> str:
    """The new amount written the way the old cell was: same currency text, position and decimals."""
    m = re.search(r"[-(]?\d[\d,]*(\.\d+)?\)?", western_digits(old or ""))
    if not m:
        return show(value, currency)
    decimals = len(m.group(1)) - 1 if m.group(1) else (0 if value == value.to_integral_value() else places(currency))
    q = value.quantize(Decimal(1).scaleb(-max(decimals, 0)), ROUND_HALF_UP)
    if q != money(value, currency):
        q = money(value, currency)
    text = f"{q:,}" if "," in m.group(0) or abs(q) >= 1000 else f"{q}"
    return old[: m.start()] + text + old[m.end():]


def totals(items: list[dict], discount_percent=None, discount_amount=None, vat_rate=None, currency: str | None = None) -> dict:
    """items: [{quantity, unit_price, discount_percent?}]. Discount comes off before VAT."""
    lines, sub = [], Decimal(0)
    for it in items:
        q, u = dec(it["quantity"]), dec(it["unit_price"])
        d = dec(it.get("discount_percent") or 0)
        if not 0 <= d <= 100:
            raise DocError("bad_number", "A discount must be between 0 and 100 percent.")
        amount = money(q * u * (1 - d / 100), currency)
        lines.append(amount)
        sub += amount
    if discount_percent and discount_amount:
        raise DocError("bad_number", "Give the discount as a percentage or an amount, not both.")
    disc = money(sub * dec(discount_percent) / 100, currency) if discount_percent else money(dec(discount_amount or 0), currency)
    if disc < 0 or disc > sub:
        raise DocError("bad_number", "The discount is larger than the subtotal.")
    rate = dec(vat_rate or 0)
    if not 0 <= rate <= 100:
        raise DocError("bad_number", "The VAT rate must be between 0 and 100 percent.")
    taxable = sub - disc
    vat = money(taxable * rate / 100, currency)
    return {"lines": lines, "subtotal": sub, "discount": disc, "taxable": taxable, "vat_rate": rate, "vat": vat, "total": taxable + vat}


# -- checking tables that are already in a document ---------------------------
_HEAD = {
    "qty": r"^(qty|quantity|q'?ty|units?|nos?\.?|pcs|الكمية|كمية|العدد|تعداد|मात्रा)\b",
    "price": r"(unit\s*(price|cost|rate)|^price|^rate\b|^u/?price|سعر الوحدة|السعر|^سعر|قیمت|दर)",
    "amount": r"(amount|line\s*total|^total|^sum|extended|المبلغ|الإجمالي|الاجمالي|المجموع|رقم|राशि)",
}
_LABEL = {
    "total": r"(grand\s*total|total\s*(due|payable|amount)|amount\s*due|net\s*total|balance\s*due|^total\b|الإجمالي|الاجمالي|المجموع الكلي|کل رقم)",
    "subtotal": r"(sub\s*-?\s*total|المجموع الفرعي|المجموع قبل)",
    "discount": r"(discount|الخصم|خصم|رعایت)",
    "vat": r"(\bvat\b|\btax\b|\bgst\b|ضريبة|ٹیکس)",
}


def _label(cells: list[str]) -> str | None:
    text = " ".join(c for c in cells if parse_money(c) is None or re.search(r"[A-Za-z\u0600-\u06FF]{3}", c)).strip()
    for key in ("subtotal", "discount", "vat", "total"):
        if re.search(_LABEL[key], text, re.I):
            return key
    return None


def columns(rows: list[list[str]]) -> dict | None:
    """Finds the header row and the quantity, unit price and amount columns of an item table."""
    for i, row in enumerate(rows[:15]):
        cols: dict[str, int] = {}
        for j, c in enumerate(row):
            t = re.sub(r"\s+", " ", str(c)).strip()
            if not t or len(t) > 40:
                continue
            for key in ("price", "qty", "amount"):
                if key not in cols and re.search(_HEAD[key], t, re.I):
                    cols[key] = j
                    break
        if len(cols) == 3:
            return {"header": i, **cols}
    return None


def check_table(rows: list[list[str]], where: str = "") -> dict | None:
    """Checks line amounts, subtotal, VAT and total. None when this isn't an item table."""
    cols = columns(rows)
    if not cols:
        return None
    problems, sub, n, found = [], Decimal(0), 0, {}
    tol = Decimal("0.01")
    for i in range(cols["header"] + 1, len(rows)):
        row = [str(c or "") for c in rows[i]]
        width = len(row)
        q, u, a = (parse_money(row[cols[k]]) if cols[k] < width else None for k in ("qty", "price", "amount"))
        label = _label(row)
        if label and (q is None or u is None):
            nums = [x for x in (parse_money(c) for c in row if not re.search(r"%", c)) if x is not None]
            if nums:
                found[label] = nums[-1]
                pct = re.search(r"(\d+(?:\.\d+)?)\s*%", western_digits(" ".join(row)))
                if label == "vat" and pct:
                    found["vat_rate"] = Decimal(pct.group(1))
            continue
        if q is None or u is None:
            continue
        n += 1
        if a is None:
            problems.append(f"{where}row {i + 1}: no amount for {plain(q)} x {show(u)}.")
            sub += money(q * u)
            continue
        if abs(money(q * u) - a) > tol:
            problems.append(f"{where}row {i + 1}: {plain(q)} x {show(u)} is {show(q * u)}, but the document says {show(a)}.")
        sub += a
    if not n:
        return None
    if "subtotal" in found and abs(found["subtotal"] - sub) > tol:
        problems.append(f"{where}the line amounts add up to {show(sub)}, but the subtotal says {show(found['subtotal'])}.")
    base = found.get("subtotal", sub) - abs(found.get("discount", Decimal(0)))
    if "vat" in found and "vat_rate" in found:
        want = money(base * found["vat_rate"] / 100)
        if abs(want - found["vat"]) > tol:
            problems.append(f"{where}VAT at {plain(found['vat_rate'])}% of {show(base)} is {show(want)}, but the document says {show(found['vat'])}.")
    if "total" in found:
        want = base + found.get("vat", Decimal(0))
        if abs(want - found["total"]) > tol:
            problems.append(f"{where}the total should be {show(want)}, but the document says {show(found['total'])}.")
    return {"lines": n, "sum": str(sub), "problems": problems, "checked": sorted(k for k in found if k != "vat_rate")}
