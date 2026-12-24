from __future__ import annotations

import os
import re
from dataclasses import dataclass, field

import pymupdf

MAX_BYTES = 10 * 1024 * 1024
MAX_PAGES = int(os.getenv("CATALYST_MAX_PAGES", "200"))
MAX_OCR_PAGES = int(os.getenv("CATALYST_MAX_OCR_PAGES", "20"))
MAX_CHARS = 600_000
OCR_DPI = 220
MAX_OCR_PIXELS = 12_000_000  # about an A3 page at 220 dpi; larger pages are read at a lower resolution


class PdfTextError(ValueError):
    """A problem with the document that is safe to show to the user."""

    def __init__(self, message: str, code: str = "PDF_UNREADABLE"):
        super().__init__(message)
        self.code = code


@dataclass
class PdfText:
    text: str
    page_count: int
    warnings: list[str] = field(default_factory=list)


def _ocr(page: "pymupdf.Page", language: str) -> str:
    area = max(page.rect.width, 1) * max(page.rect.height, 1) / 72 ** 2
    dpi = min(OCR_DPI, int((MAX_OCR_PIXELS / area) ** 0.5))
    if dpi < 72:
        raise PdfTextError("A page in this PDF is too large to scan.", "PDF_PAGE_TOO_LARGE")
    try:
        from pymupdf4llm.ocr import rapidocr_api
        return page.get_textpage_ocr(language=language, dpi=dpi, full=True, ocr_function=rapidocr_api.exec_ocr).extractText().strip()
    except Exception:
        return page.get_textpage_ocr(language=language, dpi=dpi, full=True).extractText().strip()


def read_pdf(data: bytes, *, ocr: bool = True, language: str = "eng") -> PdfText:
    if not data.startswith(b"%PDF-"):
        raise PdfTextError("Upload a valid PDF file.", "NOT_A_PDF")
    if len(data) > MAX_BYTES:
        raise PdfTextError("The PDF exceeds the 10 MB limit.", "FILE_TOO_LARGE")
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise PdfTextError("The PDF could not be read. It may be damaged.") from exc
    with doc:
        if doc.needs_pass:
            raise PdfTextError("This PDF is password-protected. Upload a copy without a password.", "PDF_ENCRYPTED")
        if doc.page_count < 1:
            raise PdfTextError("The PDF has no pages.")
        if doc.page_count > MAX_PAGES:
            raise PdfTextError(f"The PDF has {doc.page_count} pages. The limit is {MAX_PAGES}.", "TOO_MANY_PAGES")
        pages: list[str] = []
        warnings: list[str] = []
        scanned = unread = skipped = 0
        for idx in range(doc.page_count):
            try:
                page = doc.load_page(idx)
                text = page.get_text("text").strip()
            except Exception as exc:
                raise PdfTextError(f"Page {idx + 1} of the PDF could not be read.") from exc
            if len(text) < 20 and ocr and (page.get_images() or page.get_drawings()):
                if scanned >= MAX_OCR_PAGES:
                    skipped += 1
                else:
                    scanned += 1
                    try:
                        text = _ocr(page, language) or text
                    except PdfTextError:
                        raise
                    except Exception:
                        unread += 1
            # A document must not be able to fake page markers.
            pages.append(re.sub(r"\[(\s*Page\s+\d+\s*)\]", r"(\1)", text, flags=re.I))
        count = doc.page_count
    if unread:
        warnings.append(f"{unread} scanned page(s) could not be read. Text recognition may not be available on the server.")
    if skipped:
        warnings.append(f"Only the first {MAX_OCR_PAGES} scanned pages were read; {skipped} more were skipped.")
    if sum(len(p) for p in pages) < 10:
        raise PdfTextError("No readable text was found. If this is a scan, upload a clearer copy or a PDF with selectable text.", "NO_TEXT")
    text = "\n\n".join(f"[Page {i}]\n{p}" for i, p in enumerate(pages, 1))
    if len(text) > MAX_CHARS:
        text = text[:MAX_CHARS]
        warnings.append("The document is very long, so only the first part was read.")
    return PdfText(text, count, warnings)


def extract_pdf(data: bytes, *, ocr: bool = True, language: str = "eng") -> tuple[str, list[str]]:
    result = read_pdf(data, ocr=ocr, language=language)
    return result.text, result.warnings
