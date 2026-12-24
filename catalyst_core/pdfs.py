from __future__ import annotations
import io
import pymupdf

class PdfTextError(ValueError):
    pass

def extract_pdf(data: bytes, *, ocr: bool = True, language: str = "eng") -> tuple[str, list[str]]:
    if not data.startswith(b"%PDF-"):
        raise PdfTextError("Upload a valid PDF file.")
    pages, warnings = [], []
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
        if doc.page_count > 200:
            raise PdfTextError("PDF exceeds the 200-page limit.")
        for idx, page in enumerate(doc, 1):
            text = page.get_text("text").strip()
            if len(text) < 20 and ocr:
                try:
                    from pymupdf4llm.ocr import rapidocr_api
                    text = page.get_textpage_ocr(language=language, dpi=220, full=True, ocr_function=rapidocr_api.exec_ocr).extractText().strip()
                except Exception as exc:
                    try:
                        text = page.get_textpage_ocr(language=language, dpi=220, full=True).extractText().strip()
                    except Exception:
                        warnings.append(f"Page {idx}: OCR unavailable ({exc}). Install RapidOCR or Tesseract with language data.")
            pages.append(f"[Page {idx}]\n{text}")
        doc.close()
    except PdfTextError:
        raise
    except Exception as exc:
        raise PdfTextError(f"Could not read PDF: {exc}") from exc
    if not any(len(p.splitlines()[-1]) > 2 for p in pages):
        raise PdfTextError("No readable text found. OCR may require Tesseract installed on the server.")
    return "\n\n".join(pages), warnings
