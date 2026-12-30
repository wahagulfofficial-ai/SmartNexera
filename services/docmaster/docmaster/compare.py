"""What changed between two documents, line by line, with number changes called out."""
import difflib

from .textutil import numbers_in


def compare(a: str, b: str, limit: int = 300) -> dict:
    la, lb = ([x.strip() for x in t.split("\n") if x.strip()] for t in (a, b))
    out, added, removed, changed = [], 0, 0, 0
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, la, lb, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        old, new = la[i1:i2], lb[j1:j2]
        for k in range(max(len(old), len(new))):
            o, n = old[k] if k < len(old) else "", new[k] if k < len(new) else ""
            kind = "changed" if o and n else "removed" if o else "added"
            changed, removed, added = changed + (kind == "changed"), removed + (kind == "removed"), added + (kind == "added")
            if len(out) < limit:
                out.append({"kind": kind, "before": o[:600], "after": n[:600], "numbers": sorted(numbers_in(o)) != sorted(numbers_in(n))})
    return {"added": added, "removed": removed, "changed": changed, "same": not out, "changes": out, "cut": added + removed + changed > len(out)}
