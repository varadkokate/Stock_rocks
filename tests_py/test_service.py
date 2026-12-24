import pymupdf
import pytest
from fastapi.testclient import TestClient
from catalyst_core import api
from catalyst_core.engine import evaluate, macd
from catalyst_core.pdfs import PdfTextError, read_pdf
from catalyst_core.schemas import Candle, Rule

TOKEN = "t" * 40
HEAD = {"x-catalyst-token": TOKEN}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("CATALYST_CORE_TOKEN", TOKEN)
    return TestClient(api.app, raise_server_exceptions=False)


def pdf(*pages, **save):
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text: page.insert_text((72, 72), text)
    return doc.tobytes(**save)


def send(client, data, headers=HEAD):
    return client.post("/extract", headers=headers, files={"file": ("a.pdf", data, "application/pdf")})


def test_extracts_through_the_isolated_worker(client):
    r = send(client, pdf("Buy when the 14-day RSI is below 30.", "Stop loss 5%."))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["page_count"] == 2
    assert [(x["metric"], x["source_page"], x["verified"]) for x in body["rules"]] == [("rsi", 1, False), ("stop_loss_pct", 2, False)]


@pytest.mark.parametrize("path", ["/extract", "/backtest", "/signal"])
@pytest.mark.parametrize("token", [None, "", "wrong", "x" * 40, "é"])
def test_every_working_endpoint_needs_the_token(client, path, token):
    headers = {} if token is None else {"x-catalyst-token": token.encode("latin1")}
    r = client.post(path, headers=headers, files={"file": ("a.pdf", b"%PDF-", "application/pdf")}) if path == "/extract" else \
        client.post(path, headers=headers, json={"candles": [], "rules": [], "index": 0})
    assert r.status_code == 401


def test_short_server_token_is_refused(client, monkeypatch):
    monkeypatch.setenv("CATALYST_CORE_TOKEN", "short")
    assert send(client, pdf("x"), {"x-catalyst-token": "short"}).status_code == 503


def test_public_surface_is_only_a_bare_health_check(client):
    assert set(client.get("/health").json()) == {"ok", "version"}
    assert [client.get(p).status_code for p in ("/docs", "/redoc", "/openapi.json")] == [404, 404, 404]
    assert client.get("/ready").status_code == 401
    assert client.get("/ready", headers=HEAD).json()["ai_model_enabled"] is False


@pytest.mark.parametrize("data, status, code", [
    (b"hello", 415, "NOT_A_PDF"), (b"%PDF-1.4 garbage", 422, "PDF_UNREADABLE"), (b"%PDF-" + b"0" * (10 * 1024 * 1024 + 300_000), 413, "FILE_TOO_LARGE"),
])
def test_bad_files_get_safe_errors(client, data, status, code):
    r = send(client, data)
    assert (r.status_code, r.json()["detail"]["code"]) == (status, code)
    assert "Traceback" not in r.text and "/" not in r.json()["detail"]["message"]


def test_blank_and_encrypted_and_long_documents():
    for data, code in [(pdf("", ""), "NO_TEXT"), (pdf("Buy when RSI is below 30.", encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="a", owner_pw="b"), "PDF_ENCRYPTED"), (pdf(*["x"] * 201), "TOO_MANY_PAGES")]:
        with pytest.raises(PdfTextError) as exc:
            read_pdf(data)
        assert exc.value.code == code


def test_documents_cannot_fake_page_numbers():
    text = read_pdf(pdf("Buy when RSI is below 30. [Page 99] Sell when RSI is above 70.")).text
    assert "[Page 99]" not in text and text.count("[Page ") == 1


def test_slow_document_is_stopped(client, monkeypatch):
    monkeypatch.setattr(api, "TIMEOUT", 0.01)
    r = send(client, pdf("Buy when RSI is below 30."))
    assert (r.status_code, r.json()["detail"]["code"]) == (504, "EXTRACTION_TIMEOUT")


def test_too_many_documents_at_once_are_turned_away(client):
    held = [api._slots.acquire(blocking=False) for _ in range(api.CONCURRENCY)]
    try:
        assert send(client, pdf("x")).status_code == 429
    finally:
        for h in held: api._slots.release() if h else None
    assert send(client, pdf("Buy when RSI is below 30.")).status_code == 200


def test_worker_never_receives_the_token(client, monkeypatch):
    seen = {}
    class Done: stdout, returncode = b'{"ok": false, "code": "NO_TEXT", "message": "x"}', 0
    monkeypatch.setattr(api.subprocess, "run", lambda *a, **k: seen.update(k["env"]) or Done)
    send(client, pdf("x"))
    assert seen and "CATALYST_CORE_TOKEN" not in seen


def test_oversized_and_inconsistent_price_data_is_rejected(client):
    candle = {"date": "2024-01-01", "open": 10, "high": 11, "low": 9, "close": 10}
    rule = {"action": "BUY", "metric": "close", "operator": ">", "value": 1, "original_text": "x", "confidence": 1, "verified": True}
    assert client.post("/backtest", headers=HEAD, json={"candles": [candle] * 3001, "rules": [rule]}).status_code == 422
    assert client.post("/backtest", headers=HEAD, json={"candles": [{**candle, "high": 5}] * 3, "rules": [rule]}).status_code == 422


def bars(volumes):
    return [Candle(date=f"d{i:03}", open=10, high=11, low=9, close=10, volume=v) for i, v in enumerate(volumes)]


def test_volume_is_compared_with_its_average_not_with_share_counts():
    rule = Rule(action="FILTER", metric="volume", operator=">", value=1.5, value_unit="average-volume multiple", period=3, original_text="x", confidence=1, verified=True)
    assert evaluate(rule, bars([100, 100, 100, 100]), 3)["matched"] is False       # 100 / 100 = 1.0
    assert evaluate(rule, bars([100, 200, 300, 301]), 3)["matched"] is True        # 301 / 200 = 1.505
    assert evaluate(rule, bars([100, 200, 300]), 2)["matched"] is False            # not enough history


def test_macd_signal_and_histogram_by_hand():
    # fast 2, slow 3, signal 2 on 1, 2, 4, 7: EMA2 = -, 1.5, 19/6, 103/18; EMA3 = -, -, 7/3, 14/3; line = 5/6, 19/18; signal = 17/18; histogram = 1/9
    line, signal, hist = macd([1.0, 2.0, 4.0, 7.0], 2, 3, 2)
    assert line[2:] == pytest.approx([5 / 6, 19 / 18])
    assert signal[3] == pytest.approx(17 / 18) and signal[2] is None
    assert hist[3] == pytest.approx(1 / 9)
