import { HttpError } from '../lib/errors'

export const MAX_PDF_BYTES = 10 * 1024 * 1024

/** Cheap checks on the file itself. The document is only opened by the isolated Python reader. */
export function assertPdf(buf: Buffer) {
  if (buf.length === 0) throw new HttpError(400, 'EMPTY_FILE', 'The uploaded file is empty.')
  if (buf.length > MAX_PDF_BYTES) throw new HttpError(413, 'FILE_TOO_LARGE', 'PDF exceeds the 10 MB limit.')
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, 'NOT_A_PDF', 'The file is not a valid PDF (missing %PDF header).')
}
