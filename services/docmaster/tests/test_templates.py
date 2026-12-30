"""Every template on the website, run through the real engine. The steps come from tests/docmaster.test.ts."""
import json
from pathlib import Path

import pytest

from docmaster import ops

CASES = json.loads((Path(__file__).parent / "fixtures" / "templates.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=[f"{c['template']}-{c['step']['args'].get('language', '')}" for c in CASES])
def test_template(case, client, storage):
    from test_api import execute as run

    ops.parse(case["step"]["op"], case["step"]["args"])
    r = run(client, storage, [], [case["step"]])
    assert r.status_code == 200, r.text
