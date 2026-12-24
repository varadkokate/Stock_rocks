from __future__ import annotations
import json, sys
from .pdfs import read_pdf
from .extractor import extract_rules

def main():
    raw = sys.stdin.buffer.read(10 * 1024 * 1024 + 1)
    if len(raw) > 10 * 1024 * 1024:
        raise SystemExit("PDF exceeds 10 MB.")
    pdf = read_pdf(raw)
    result = extract_rules(pdf.text)
    print(json.dumps({"pageCount": pdf.page_count, "warnings": pdf.warnings + result.warnings,
                      "model": result.model, "rules": [r.model_dump() for r in result.rules]}))

if __name__ == "__main__": main()
