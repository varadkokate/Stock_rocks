"""Reads one PDF from stdin and prints one JSON result. Runs in its own process, so a hostile or very heavy document
can be stopped without affecting the web service."""
from __future__ import annotations

import json
import os
import sys


def _limit_memory() -> None:
    try:
        import resource
        limit = int(os.getenv("CATALYST_WORKER_MEMORY_MB", "1536")) * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    except (ImportError, ValueError, OSError):
        pass  # not available on Windows; the time limit still applies


def main() -> None:
    from .extractor import extract_rules, llm_enabled
    if not llm_enabled():
        _limit_memory()
    from .pdfs import PdfTextError, read_pdf
    out = os.fdopen(os.dup(1), "w", encoding="utf-8")
    os.dup2(2, 1)  # library chatter goes to stderr, never into the result
    try:
        pdf = read_pdf(sys.stdin.buffer.read())
        rules = extract_rules(pdf.text)
        rules.warnings = pdf.warnings + rules.warnings
        rules.page_count = pdf.page_count
        result = {"ok": True, "result": rules.model_dump()}
    except PdfTextError as exc:
        result = {"ok": False, "code": exc.code, "message": str(exc)}
    except MemoryError:
        result = {"ok": False, "code": "PDF_TOO_COMPLEX", "message": "This PDF needs too much memory to read."}
    json.dump(result, out)
    out.flush()


if __name__ == "__main__":
    main()
