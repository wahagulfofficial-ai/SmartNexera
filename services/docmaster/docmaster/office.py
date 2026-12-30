"""LibreOffice in a controlled setup: own profile per run, macros off, no links loaded, no secrets in its environment."""
import os
import shutil
import signal
import subprocess
import tempfile
from pathlib import Path

from .config import settings
from .errors import DocError

_PROFILE = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>0</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>1</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>
</oor:items>"""

FILTERS = {
    "csv": 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1',
    "txt": "txt:Text (encoded):UTF8",
    "docx": "docx:MS Word 2007 XML",
    "xlsx": "xlsx:Calc MS Excel 2007 XML",
    "pptx": "pptx:Impress MS PowerPoint 2007 XML",
}


def convert(src: Path, to: str, out_dir: Path) -> Path:
    """Converts with LibreOffice and returns the new file. Raises if nothing usable came out."""
    exe = shutil.which("soffice") or shutil.which("libreoffice")
    if not exe:
        raise DocError("no_office", "The document converter is not installed on the server.")
    out_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="lo-") as tmp:
        prof = Path(tmp) / "profile" / "user"
        prof.mkdir(parents=True)
        (prof / "registrymodifications.xcu").write_text(_PROFILE, encoding="utf-8")
        work = Path(tmp) / "out"
        work.mkdir()
        inp = Path(tmp) / f"input{src.suffix.lower()}"
        shutil.copyfile(src, inp)
        env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": tmp, "TMPDIR": tmp, "LANG": "C.UTF-8",
            "http_proxy": "http://127.0.0.1:9", "https_proxy": "http://127.0.0.1:9",
        }
        cmd = [exe, f"-env:UserInstallation=file://{tmp}/profile", "--headless", "--norestore", "--nolockcheck",
               "--convert-to", FILTERS.get(to, to), "--outdir", str(work), str(inp)]
        proc = subprocess.Popen(cmd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            proc.communicate(timeout=settings().office_timeout)
        except subprocess.TimeoutExpired as e:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
            raise DocError("timeout", "This document took too long to convert.") from e
        made = sorted(work.glob(f"*.{to}"))
        if not made or made[0].stat().st_size == 0:
            raise DocError("convert_failed", f"This document could not be converted to {to.upper()}.")
        dest = out_dir / f"{src.stem}.{to}"
        if to == "csv" and len(made) > 1:  # one file per sheet: keep the first, the caller warns
            dest = out_dir / f"{src.stem}.csv"
        shutil.copyfile(made[0], dest)
        return dest
