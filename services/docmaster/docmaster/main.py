"""HTTP API of the document engine. Only the website calls it, with a shared secret. It keeps no files and no database."""
import hmac
import logging
import threading
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import agents, compare, formats, llm, pipeline
from .config import settings
from .errors import DocError

log = logging.getLogger("docmaster")
app = FastAPI(title="SmartNexera DocMaster engine", docs_url=None, redoc_url=None, openapi_url=None)
# Converting is heavy on memory, so only a few jobs run at once on one machine.
_slots = threading.BoundedSemaphore(3)


def guard(authorization: str = Header(default="")) -> None:
    want = settings().secret
    if len(want) < 24:
        raise HTTPException(503, "not_configured")
    if not hmac.compare_digest(authorization.encode(), f"Bearer {want}".encode()):
        raise HTTPException(401, "unauthorized")


class FileRef(BaseModel):
    id: str = Field(default="f1", pattern=r"^[A-Za-z0-9_.-]{1,40}$")
    url: str
    name: str = Field(max_length=260)


class Target(BaseModel):
    url: str


class AnalyzeIn(BaseModel):
    file: FileRef
    preview: Target | None = None


class Ai(BaseModel):
    provider: Literal["anthropic", "openai"] | None = None
    model: str | None = Field(default=None, max_length=80)


class PlanFile(BaseModel):
    id: str
    name: str
    analysis: dict


class PlanIn(BaseModel):
    instruction: str = Field(min_length=1, max_length=8000)
    files: list[PlanFile] = Field(default=[], max_length=10)
    brand: dict = {}
    history: list[dict] = []
    ai: Ai | None = None
    today: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class Step(BaseModel):
    op: str
    file: str | None = None
    args: dict = {}


class ExecuteIn(BaseModel):
    files: list[FileRef] = Field(default=[], max_length=10)
    steps: list[Step] = Field(min_length=1, max_length=60)
    result: list[str] = []
    brand: dict = {}
    ai: Ai | None = None
    before_text: str | None = None
    output: Target
    preview: Target


class CompareIn(BaseModel):
    before: str
    after: str


@app.exception_handler(DocError)
async def doc_error(_, e: DocError):
    return JSONResponse({"error": e.code, "message": e.message}, status_code=422)


@app.exception_handler(Exception)
async def other_error(_, e: Exception):
    log.exception("job failed")
    return JSONResponse({"error": "internal", "message": "Something went wrong while working on this document. The original is unchanged."}, status_code=500)


def _limited(fn, arg):
    if not _slots.acquire(timeout=60):
        raise DocError("busy", "Many documents are being processed right now. Please try again in a minute.")
    try:
        return fn(arg)
    finally:
        _slots.release()


@app.get("/healthz")
async def health():
    return {"ok": True, "ai": llm.ready(), "configured": len(settings().secret) >= 24 and bool(settings().storage_hosts)}


@app.post("/v1/analyze", dependencies=[Depends(guard)])
async def analyze(body: AnalyzeIn):
    return await run_in_threadpool(_limited, pipeline.run_analyze, body.model_dump())


@app.post("/v1/plan", dependencies=[Depends(guard)])
async def plan(body: PlanIn):
    def work():
        model = llm.LLM(choice=body.ai and body.ai.model_dump())
        out = agents.make_plan(model, body.instruction, [f.model_dump() for f in body.files], body.brand, body.history, body.today)
        return {**out, "usage": model.spent()}
    return await run_in_threadpool(work)


@app.post("/v1/execute", dependencies=[Depends(guard)])
async def execute(body: ExecuteIn):
    return await run_in_threadpool(_limited, pipeline.run_execute, body.model_dump())


@app.post("/v1/compare", dependencies=[Depends(guard)])
async def compare_texts(body: CompareIn):
    return await run_in_threadpool(compare.compare, body.before, body.after)


@app.get("/v1/formats", dependencies=[Depends(guard)])
async def supported():
    return {"supported": sorted(formats.SUPPORTED), "exports": formats.EXPORTS}
