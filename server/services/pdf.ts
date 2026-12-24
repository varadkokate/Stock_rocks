import { extractText, getDocumentProxy } from 'unpdf'
import { HttpError } from '../lib/errors'

export interface PdfText { pages: { page: number; text: string }[]; pageCount: number; text: string }
export const MAX_PDF_BYTES = 10 * 1024 * 1024
export const MAX_PAGES = 200

export function assertPdf(buf: Buffer) {
  if (buf.length === 0) throw new HttpError(400, 'EMPTY_FILE', 'The uploaded file is empty.')
  if (buf.length > MAX_PDF_BYTES) throw new HttpError(413, 'FILE_TOO_LARGE', 'PDF exceeds the 10 MB limit.')
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'NOT_A_PDF', 'The file is not a valid PDF (missing %PDF header).')
}

export async function extractPdfText(buf: Buffer): Promise<PdfText> {
  assertPdf(buf)
  try {
    const doc = await getDocumentProxy(new Uint8Array(buf))
    if (doc.numPages > MAX_PAGES) throw new HttpError(413, 'TOO_MANY_PAGES', `PDF has ${doc.numPages} pages; the limit is ${MAX_PAGES}.`)
    const r = await extractText(doc, { mergePages: false })
    const pages = (r.text as string[]).map((t, i) => ({ page: i + 1, text: t.trim() }))
    const text = pages.map(p => `[Page ${p.page}]\n${p.text}`).join('\n\n')
    if (pages.every(p => p.text.length < 3)) throw new HttpError(422, 'NO_TEXT_LAYER', 'No readable text was found. Scanned/image-only PDFs are not supported - upload a PDF with selectable text.')
    return { pages, pageCount: r.totalPages, text }
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(422, 'PDF_UNREADABLE', `The PDF could not be read (it may be corrupt or password-protected): ${(e as Error).message}`)
  }
}