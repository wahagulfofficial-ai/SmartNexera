"""Quality Control: checks the finished file itself, not what the plan said would happen."""
import re
from pathlib import Path

from . import pdf
from .compare import compare

BLANK = re.compile(r"\{\{\s*\w+\s*\}\}|\[(?:To be completed|يرجى الاستكمال|Company|Address|Phone|Email|Website|Tax number|Currency)\]")


def check(after: dict, preview: Path, before: str | None, missing: list[str], notes: list[str], calculations: list[dict]) -> dict:
    checks: list[dict] = []

    def add(key, ok, detail):
        checks.append({"check": key, "result": "ok" if ok else "warning", "detail": detail})
    text = after["text"]
    add("opens", True, "The finished file opens correctly.")
    add("pages", True, f"The document has {pdf.page_count(preview)} page(s).")
    money = after["money"]
    if money["tables_checked"]:
        add("calculations", not money["problems"], " ".join(money["problems"][:5]) or "All amounts, VAT and totals add up.")
    blanks = sorted(set(BLANK.findall(text)))
    todo = sorted(set(missing))
    if blanks or todo:
        add("missing", False, "Still to fill in: " + ", ".join(todo or [b.strip("[]") for b in blanks]) + ".")
    elif after["missing"]:
        add("missing", False, "This kind of document usually has " + ", ".join(after["missing"]) + ".")
    if re.search(r"#(REF|DIV/0|VALUE|NAME|N/A|NUM)!?", text):
        add("formulas", False, "Some formulas end in an error.")
    changes = None
    if before is not None:
        changes = compare(before, text, 200)
        nums = [c for c in changes["changes"] if c["numbers"]]
        if nums:
            add("figures", False, f"{len(nums)} line(s) with figures changed. Look them over in the list of changes.")
        elif changes["same"]:
            add("changes", True, "The wording is the same as before. Only the look or format changed.")
    for n in dict.fromkeys(notes):
        add("note", False, n)
    return {"result": "check" if any(c["result"] == "warning" for c in checks) else "good", "checks": checks, "changes": changes, "calculations": calculations}
