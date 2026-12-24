from __future__ import annotations
import hmac
import os
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from .pdfs import extract_pdf, PdfTextError
from .extractor import extract_rules, MODEL_ID
from .schemas import BacktestRequest, RuleSet, SignalRequest
from .engine import backtest, evaluate

app = FastAPI(title="Catalyst Core", version="0.1.0")

def require_service_token(token: str | None) -> None:
    expected = os.getenv("CATALYST_CORE_TOKEN")
    if not expected:
        raise HTTPException(503, "Catalyst Core service token is not configured.")
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(401, "Invalid Catalyst Core service token.")

@app.get("/health")
def health():
    return {"ok": True, "extractor_model": MODEL_ID, "execution_requires_verified_rules": True}

@app.post("/extract", response_model=RuleSet)
async def extract(file: UploadFile = File(...), x_catalyst_token: str | None = Header(default=None)):
    require_service_token(x_catalyst_token)
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(415, "Upload a PDF file.")
    raw = await file.read(10 * 1024 * 1024 + 1)
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(413, "PDF exceeds 10 MB.")
    try:
        text, warnings = extract_pdf(raw)
        result = extract_rules(text)
        result.warnings = warnings + result.warnings
        result.page_count = text.count("[Page ")
        return result
    except PdfTextError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, f"Extraction failed: {exc}") from exc

@app.post("/backtest")
def run_backtest(request: BacktestRequest, x_catalyst_token: str | None = Header(default=None)):
    require_service_token(x_catalyst_token)
    if not request.rules or any(not r.verified for r in request.rules):
        raise HTTPException(422, "Backtest accepts only user-verified rules.")
    try:
        return backtest(request.candles, request.rules, request.initial_capital,
                        request.brokerage_bps, request.tax_bps, request.slippage_bps,
                        request.start_index)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

@app.post("/signal")
def signal(request: SignalRequest, x_catalyst_token: str | None = Header(default=None)):
    require_service_token(x_catalyst_token)
    if not request.rules or any(not r.verified for r in request.rules):
        raise HTTPException(422, "Signals require user-verified rules.")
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
