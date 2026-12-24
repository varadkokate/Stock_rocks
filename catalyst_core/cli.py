from __future__ import annotations
import json, sys
from .pdfs import extract_pdf
from .extractor import extract_rules

def main():
    raw = sys.stdin.buffer.read(10 * 1024 * 1024 + 1)
    if len(raw) > 10 * 1024 * 1024:
        raise SystemExit("PDF exceeds 10 MB.")
    text, warnings = extract_pdf(raw)
    result = extract_rules(text)
    print(json.dumps({"pageCount": text.count("[Page "), "warnings": warnings + result.warnings,
                      "model": result.model, "rules": [r.model_dump() for r in result.rules]}))

if __name__ == "__main__": main()
