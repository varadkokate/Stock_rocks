# Catalyst Core

Python service for PDF text/OCR, pretrained rule extraction, deterministic signals, and backtests.

## Setup

```powershell
py -3.11 -m venv .venv-catalyst
.\.venv-catalyst\Scripts\Activate.ps1
python -m pip install -r catalyst_core\requirements.txt
python -m uvicorn catalyst_core.api:app --host 127.0.0.1 --port 8789
```

The first extraction downloads `Qwen/Qwen2.5-1.5B-Instruct` and runs it locally. It sends no document to an AI API. PyMuPDF uses Tesseract for image-only page OCR; install Tesseract and English data for OCR support. Rule extraction only returns review candidates; backtests reject rules unless a user marks them verified.

For Vercel, deploy this FastAPI service separately to a Python-capable host and set `CATALYST_CORE_URL` in Vercel to its HTTPS URL. Vercel's Node API calls this service; the Qwen model runs on the Python host.

## Test

```powershell
python -m pytest tests_py -q
```

## Evaluation

`data/manual_eval.jsonl` is a small, manually labeled smoke set built from the repository's two demo PDFs. It is not large enough to support a high-accuracy claim. Use `python -m catalyst_core.evaluate` to compare exact rule fields, precision, recall, and F1. Add independently reviewed PDFs before using metrics as a production quality claim.
