"""The whole engine over HTTP, with stand-in storage: fetch, edit, check, deliver. Also what it must refuse."""
import io
import zipfile

import openpyxl
import pytest
from docx import Document

from docmaster.errors import DocError
from docmaster.security import check_zip, clean_office


def analyze(client, storage, name, data):
    return client.post("/v1/analyze", json={"file": {"url": storage.put("in", data), "name": name}, "preview": {"url": storage.url("pre")}})


def execute(client, storage, files, steps, **more):
    refs = [{"id": f"f{i + 1}", "url": storage.put(f"in{i}", d), "name": n} for i, (n, d) in enumerate(files)]
    return client.post("/v1/execute", json={"files": refs, "steps": steps, "output": {"url": storage.url("out")}, "preview": {"url": storage.url("pre")}, **more})


def test_secret_is_needed(client):
    assert client.get("/healthz").json()["configured"] is True
    for h in ("", "Bearer wrong"):
        assert client.get("/v1/formats", headers={"authorization": h}).status_code == 401


def test_edit_and_deliver(client, storage, invoice):
    f = invoice()
    before = f.read_bytes()
    a = analyze(client, storage, "invoice.docx", f).json()
    assert a["preview"] and storage.files["/pre"][:5] == b"%PDF-"
    r = execute(client, storage, [("invoice.docx", f)], [{"op": "replace_text", "file": "f1", "args": {"find": "Al Noor Trading LLC", "new": "Gulf Star WLL"}}], before_text=a["analysis"]["text"]).json()
    assert r["ext"] == "docx" and r["quality"]["result"] == "good", r
    assert r["quality"]["changes"]["changed"] == 2
    out = Document(io.BytesIO(storage.files["/out"]))
    assert out.paragraphs[2].text == "Customer: Gulf Star WLL"
    assert storage.files["/in0"] == before


def test_failed_step_delivers_nothing(client, storage, invoice):
    r = execute(client, storage, [("invoice.docx", invoice())], [{"op": "replace_text", "file": "f1", "args": {"find": "INV-1042", "new": "X"}}, {"op": "replace_text", "file": "f1", "args": {"find": "missing", "new": "X"}}])
    assert r.status_code == 422 and "Step 2" in r.json()["message"] and "/out" not in storage.files


def test_text_formats_come_back_as_they_were(client, storage):
    r = execute(client, storage, [("list.csv", b"Item,Qty\nFan,2\nPump,3\n")], [{"op": "set_cells", "file": "f1", "args": {"cells": {"B2": "5"}}}]).json()
    assert r["ext"] == "csv" and storage.files["/out"].decode("utf-8-sig").replace("\r", "") == "Item,Qty\nFan,5\nPump,3\n"
    r = execute(client, storage, [("n.txt", "Hello Ahmed\n\nBye".encode())], [{"op": "replace_text", "file": "f1", "args": {"find": "Ahmed", "new": "Sara"}}]).json()
    assert r["ext"] == "txt" and b"Hello Sara" in storage.files["/out"]


def test_new_invoice_and_several_results(client, storage):
    steps = [{"op": "create_invoice", "args": {"new_file": "n1", "name": "Invoice", "kind": "invoice", "items": [{"description": "Fan", "quantity": "2", "unit_price": "50"}], "vat_rate": "5"}},
             {"op": "create_workbook", "args": {"new_file": "n2", "name": "Book", "sheets": [{"name": "S", "rows": [["A", "B"], ["x", "2"]], "total_columns": ["B"]}]}}]
    r = execute(client, storage, [], steps, result=["n1", "n2"], brand={"company_name": "Wahat"}).json()
    assert r["ext"] == "zip" and r["creates"] and len(r["analysis"]["files"]) == 2
    assert sorted(zipfile.ZipFile(io.BytesIO(storage.files["/out"])).namelist()) == ["Book.xlsx", "Invoice.docx"]
    assert any(c["check"] == "missing" for c in r["quality"]["checks"])
    assert r["quality"]["calculations"][0]["total"] in ("105.00", "105")


def zipped(files):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        for n, d in files.items():
            z.writestr(n, d)
    return b.getvalue()


def test_archive_of_documents(client, storage, invoice):
    data = zipped({"a/invoice.docx": invoice().read_bytes(), "b.csv": "A,B\n1,2\n", "run.exe": "MZ"})
    a = analyze(client, storage, "all.zip", data).json()["analysis"]
    assert [f["id"] for f in a["files"]] == ["f1.1", "f1.2"] and any("run.exe" in w for w in a["warnings"])
    r = execute(client, storage, [("all.zip", data)], [{"op": "extract_tables", "args": {"files": ["f1.1", "f1.2"], "new_file": "n", "name": "Tables"}}]).json()
    assert r["ext"] == "xlsx" and len(openpyxl.load_workbook(io.BytesIO(storage.files["/out"])).worksheets) == 2


@pytest.mark.parametrize("url", ["http://169.254.169.254/latest", "https://evil.example.com/x", "file:///etc/passwd", "http://user@127.0.0.1/x", "https://127.0.0.1.evil.com/x"])
def test_only_our_storage_is_reached(client, url):
    r = client.post("/v1/analyze", json={"file": {"url": url, "name": "a.pdf"}})
    assert r.status_code == 422 and r.json()["error"] == "bad_url"


def test_redirects_are_not_followed(client, storage):
    r = client.post("/v1/analyze", json={"file": {"url": storage.url("redirect"), "name": "a.pdf"}})
    assert r.json()["error"] == "missing_file"


@pytest.mark.parametrize("name,data,code", [
    ("a.docx", b"MZ\x90\x00 not a document", None), ("a.exe", b"MZ", "unsupported"), ("a.pdf", b"", "empty"), ("a.pdf", b"%PDF-1.4 broken", None),
    ("a.docx", b"PK\x03\x04broken", "corrupt"), ("a.png", b"\x89PNG\r\n\x1a\nbroken", None), ("a.zip", zipped({"../../etc/x.txt": "x"}), "unsafe_path"),
])
def test_bad_files_are_refused_kindly(client, storage, name, data, code):
    r = analyze(client, storage, name, data)
    assert r.status_code == 422, r.text
    assert code is None or r.json()["error"] == code
    assert "Traceback" not in r.text


def test_too_large(client, storage, monkeypatch):
    monkeypatch.setenv("DOCMASTER_MAX_FILE_MB", "1")
    assert analyze(client, storage, "a.txt", b"x" * 1100000).json()["error"] == "too_large"


def test_zip_bomb():
    with pytest.raises(DocError) as e:
        check_zip(zipped({"a.txt": b"0" * 60_000_000}))
    assert e.value.code == "zip_bomb"


def test_macros_and_remote_links_are_removed(invoice):
    src = zipfile.ZipFile(io.BytesIO(invoice().read_bytes()))
    files = {n: src.read(n) for n in src.namelist()}
    files["word/vbaProject.bin"] = b"macro"
    rel = files["word/_rels/document.xml.rels"].decode()
    files["word/_rels/document.xml.rels"] = rel.replace("</Relationships>", '<Relationship Id="rId900" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/><Relationship Id="rId901" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="http://evil.example.com/t.dotm" TargetMode="External"/></Relationships>')
    out, notes = clean_office(zipped(files))
    z = zipfile.ZipFile(io.BytesIO(out))
    assert "word/vbaProject.bin" not in z.namelist() and b"evil.example.com" not in b"".join(z.read(n) for n in z.namelist())
    assert len(notes) == 2
    Document(io.BytesIO(out))


def test_entity_expansion_is_refused(invoice):
    src = zipfile.ZipFile(io.BytesIO(invoice().read_bytes()))
    files = {n: src.read(n) for n in src.namelist()}
    files["word/document.xml"] = b'<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>'
    with pytest.raises(DocError):
        clean_office(zipped(files))
