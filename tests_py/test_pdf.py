from pathlib import Path
import pytest
from catalyst_core.pdfs import extract_pdf, PdfTextError

DATA = Path(__file__).resolve().parents[1] / "catalyst_core" / "data"

def test_pymupdf_extracts_demo_pdf_text_and_page_markers():
    text, warnings = extract_pdf((DATA / "demo_20_day_range_breakout.pdf").read_bytes(), ocr=False)
    assert "[Page 1]" in text
    assert "highest high" in text
    assert warnings == []

def test_non_pdf_rejected():
    with pytest.raises(PdfTextError):
        extract_pdf(b"not a pdf")
