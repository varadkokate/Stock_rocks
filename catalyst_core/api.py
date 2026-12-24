from __future__ import annotations

import hmac
import json
import logging
import os
import subprocess
import sys
import threading
import time
import uuid
from importlib.util import find_spec
from pathlib import Path

from fastapi import FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from .engine import backtest, evaluate
from .extractor import PARSER_ID, llm_enabled
from .pdfs import MAX_BYTES
from .schemas import BacktestRequest, RuleSet, SignalRequest

VERSION = "0.2.0"
MIN_TOKEN = 32
TIMEOUT = float(os.getenv("CATALYST_EXTRACT_TIMEOUT_SEC", "240" if llm_enabled() else "90"))
CONCURRENCY = max(1, int(os.getenv("CATALYST_MAX_CONCURRENCY", "2")))
MAX_BODY = MAX_BYTES + 256 * 1024
ROOT = Path(__file__).resolve().parent.parent

log = logging.getLogger("catalyst")
if not log.handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(message)s"))
    log.addHandler(_handler)
    log.setLevel(logging.INFO)
    log.propagate = False
_slots = threading.BoundedSemaphore(CONCURRENCY)

# Interactive docs are off: this service is only called by the Quantora API.
app = FastAPI(title="Catalyst Core", version=VERSION, docs_url=None, redoc_url=None, openapi_url=None)


def problem(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message})


def event(name: str, **fields) -> None:
    """One JSON line per event. Never pass document text, tokens or file names here."""
    log.info(json.dumps({"service": "catalyst", "event": name, **fields}))


def require_service_token(token: str | None) -> None:
    expected = os.getenv("CATALYST_CORE_TOKEN") or ""
    if len(expected) < MIN_TOKEN:
        raise problem(503, "NOT_CONFIGURED", f"Catalyst Core needs a service token of at least {MIN_TOKEN} characters.")
    if not token or not hmac.compare_digest(token.encode("utf-8", "replace"), expected.encode("utf-8")):
        raise problem(401, "BAD_SERVICE_TOKEN", "Invalid Catalyst Core service token.")


@app.middleware("http")
async def guard(request: Request, call_next):
    request_id = (request.headers.get("x-request-id") or uuid.uuid4().hex)[:64]
    length = request.headers.get("content-length")
    started = time.monotonic()
    if request.method == "POST" and (length is None or not length.isdigit()):
        response = JSONResponse({"detail": {"code": "LENGTH_REQUIRED", "message": "The request must state its size."}}, 411)
    elif length and length.isdigit() and int(length) > MAX_BODY:
        response = JSONResponse({"detail": {"code": "FILE_TOO_LARGE", "message": "The PDF exceeds the 10 MB limit."}}, 413)
    else:
        try:
            response = await call_next(request)
        except Exception as exc:
            event("unhandled_error", request_id=request_id, error=type(exc).__name__)
            response = JSONResponse({"detail": {"code": "INTERNAL", "message": "Unexpected server error."}}, 500)
    if request.url.path != "/health":
        event("request", request_id=request_id, method=request.method, path=request.url.path, status=response.status_code, ms=round((time.monotonic() - started) * 1000))
    response.headers["x-request-id"] = request_id
    return response


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, exc: RequestValidationError):
    where = ".".join(str(x) for x in exc.errors()[0].get("loc", ())) if exc.errors() else ""
    return JSONResponse({"detail": {"code": "VALIDATION", "message": f"Invalid request: {where}"}}, 422)


@app.get("/health")
def health():
    """Liveness only. Says nothing about configuration, because it is public."""
    return {"ok": True, "version": VERSION}


@app.get("/ready")
def ready(x_catalyst_token: str | None = Header(default=None)):
    """Readiness, for the Quantora API: also proves that both services share the same token."""
    require_service_token(x_catalyst_token)
    return {"ok": True, "version": VERSION, "parser": PARSER_ID, "ai_model_enabled": llm_enabled(),
            "ai_model_available": bool(find_spec("transformers") and find_spec("torch")),
            "scanned_pdf_support": bool(find_spec("rapidocr_onnxruntime")), "concurrency": CONCURRENCY, "timeout_sec": TIMEOUT}


def run_worker(raw: bytes) -> dict:
    env = {**os.environ}
    env.pop("CATALYST_CORE_TOKEN", None)  # the process that touches untrusted files never sees the secret
    try:
        done = subprocess.run([sys.executable, "-m", "catalyst_core.worker"], input=raw, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=TIMEOUT, cwd=ROOT, env=env)
    except subprocess.TimeoutExpired as exc:
        raise problem(504, "EXTRACTION_TIMEOUT", "Reading this PDF took too long. Try a shorter document.") from exc
    try:
        return json.loads(done.stdout)
    except ValueError as exc:
        event("worker_failed", exit_code=done.returncode)
        raise problem(422, "PDF_TOO_COMPLEX", "This PDF could not be processed safely.") from exc


@app.post("/extract", response_model=RuleSet)
async def extract(file: UploadFile = File(...), x_catalyst_token: str | None = Header(default=None)):
    require_service_token(x_catalyst_token)
    raw = await file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise problem(413, "FILE_TOO_LARGE", "The PDF exceeds the 10 MB limit.")
    if not raw.startswith(b"%PDF-"):
        raise problem(415, "NOT_A_PDF", "Upload a valid PDF file.")
    if not _slots.acquire(blocking=False):
        raise problem(429, "EXTRACTOR_BUSY", "Other documents are being read right now. Try again in a minute.")
    try:
        done = await run_in_threadpool(run_worker, raw)
    finally:
        _slots.release()
    if not done["ok"]:
        raise problem(422, done["code"], done["message"])
    return RuleSet.model_validate(done["result"])


@app.post("/backtest")
def run_backtest(request: BacktestRequest, x_catalyst_token: str | None = Header(default=None)):
    require_service_token(x_catalyst_token)
    if not request.rules or any(not r.verified for r in request.rules):
        raise problem(422, "UNVERIFIED_RULES", "Backtest accepts only user-verified rules.")
    try:
        return backtest(request.candles, request.rules, request.initial_capital,
                        request.brokerage_bps, request.tax_bps, request.slippage_bps,
                        request.start_index)
    except ValueError as exc:
        raise problem(422, "VALIDATION", str(exc)) from exc


@app.post("/signal")
def signal(request: SignalRequest, x_catalyst_token: str | None = Header(default=None)):
    require_service_token(x_catalyst_token)
    if not request.rules or any(not r.verified for r in request.rules):
        raise problem(422, "UNVERIFIED_RULES", "Signals require user-verified rules.")
    if request.index >= len(request.candles):
        raise problem(422, "VALIDATION", "index is outside the price data.")
    checks = [evaluate(rule, request.candles, request.index) for rule in request.rules]
    buys = [(rule, result) for rule, result in zip(request.rules, checks) if rule.action in {"BUY", "FILTER"}]
    sells = [(rule, result) for rule, result in zip(request.rules, checks) if rule.action == "SELL"]
    if any(result["status"] == "UNVERIFIED" for result in checks):
        return {"signal": "NO_MATCH", "checks": checks}
    if any(result["matched"] for rule, result in sells):
        label = "SELL"
    elif any(rule.action == "BUY" for rule, _ in buys) and all(result["matched"] for _, result in buys):
        label = "BUY"
    else:
        label = "HOLD" if any(result.get("actual") is not None for result in checks) else "NO_MATCH"
    return {"signal": label, "checks": checks, "date": request.candles[request.index].date}
