import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

SECRET = "test-secret-that-is-long-enough"


@pytest.fixture(autouse=True)
def env(monkeypatch):
    monkeypatch.setenv("DOCMASTER_SECRET", SECRET)
    monkeypatch.setenv("DOCMASTER_STORAGE_HOSTS", "localhost,127.0.0.1")
    for k in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "DOCMASTER_AI_PROVIDER", "DOCMASTER_AI_MODEL"):
        monkeypatch.delenv(k, raising=False)


class Storage:
    """A stand-in for private storage: signed GET and PUT over HTTP."""

    def __init__(self):
        self.files: dict[str, bytes] = {}
        me = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): ...

            def do_GET(self):
                if self.path == "/redirect":
                    self.send_response(302)
                    self.send_header("location", "http://169.254.169.254/")
                    self.end_headers()
                    return
                d = me.files.get(self.path)
                self.send_response(200 if d is not None else 404)
                self.send_header("content-length", str(len(d or b"")))
                self.end_headers()
                self.wfile.write(d or b"")

            def do_PUT(self):
                me.files[self.path] = self.rfile.read(int(self.headers["content-length"]))
                self.send_response(200)
                self.send_header("content-length", "0")
                self.end_headers()
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def url(self, name):
        return f"http://127.0.0.1:{self.http.server_port}/{name}"

    def put(self, name, data):
        self.files["/" + name] = data.read_bytes() if isinstance(data, Path) else data
        return self.url(name)


@pytest.fixture
def storage():
    s = Storage()
    yield s
    s.http.shutdown()


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from docmaster.main import app
    c = TestClient(app, raise_server_exceptions=False)
    c.headers["authorization"] = f"Bearer {SECRET}"
    return c


@pytest.fixture
def invoice(tmp_path):
    """A Word invoice made with plain python-docx, as a customer would send it. One total is wrong on purpose when asked."""
    from docx import Document

    def make(total="1,155.00"):
        d = Document()
        d.add_heading("TAX INVOICE", 0)
        d.add_paragraph("Invoice No: INV-1042")
        p = d.add_paragraph("Customer: ")
        p.add_run("Al Noor ").bold = True
        p.add_run("Trading LLC")
        d.add_paragraph("Date: 12/11/2026")
        rows = [["Item", "Qty", "Unit Price", "Amount"], ["Air filter", "10", "50.00", "500.00"], ["Compressor oil", "4", "150.00", "600.00"], ["", "", "Subtotal", "1,100.00"], ["", "", "VAT 5%", "55.00"], ["", "", "Total", total]]
        t = d.add_table(rows=len(rows), cols=4)
        t.style = "Table Grid"
        for r, row in enumerate(rows):
            for c, v in enumerate(row):
                t.cell(r, c).text = v
        d.sections[0].footer.paragraphs[0].text = "Al Noor Trading LLC"
        f = tmp_path / "invoice.docx"
        d.save(f)
        return f
    return make
