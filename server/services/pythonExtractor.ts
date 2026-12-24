import { HttpError } from '../lib/errors'
import { log } from '../lib/log'
import { env } from '../env'
import { z } from 'zod'
import { RuleSchema, normalizeRule, type RuleInput } from './rules'

const ACTION_TYPES: Record<string, RuleInput['rule_type']> = { BUY: 'entry', SELL: 'exit', FILTER: 'filter', TARGET: 'target', STOP_LOSS: 'stop_loss', HOLD: 'exit' }
const TIMEOUT_MS = 5 * 60_000
const Reply = z.object({ rules: z.array(z.record(z.string(), z.unknown())).max(200), warnings: z.array(z.string()).default([]), model: z.string().max(200), page_count: z.number().int().min(0) })
/** Problems with the document itself. Their messages are written for users, so they are passed on. */
const DOCUMENT_CODES = new Set(['NOT_A_PDF', 'PDF_UNREADABLE', 'PDF_ENCRYPTED', 'TOO_MANY_PAGES', 'PDF_PAGE_TOO_LARGE', 'NO_TEXT', 'PDF_TOO_COMPLEX', 'FILE_TOO_LARGE', 'EXTRACTION_TIMEOUT', 'EXTRACTOR_BUSY'])

type Fetcher = typeof fetch
let fetcher: Fetcher = (...a) => fetch(...a)
export const setPythonFetcher = (f: Fetcher) => { fetcher = f }   // test seam

const headers = (requestId?: string) => {
  const token = env().catalystCoreToken
  if (!token) { log('error', 'not_configured', { what: 'PDF reader', missing: ['CATALYST_CORE_TOKEN'] }); throw new HttpError(503, 'PDF_READER_UNAVAILABLE', 'Reading PDFs is not available because the server is not fully set up.') }
  return { 'x-catalyst-token': token, ...(requestId ? { 'x-request-id': requestId } : {}) }
}

export async function extractRulesWithPython(pdf: Buffer, requestId?: string): Promise<{ rules: RuleInput[]; warnings: string[]; model: string; pageCount: number }> {
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'strategy.pdf')
  let response: Response
  try {
    response = await fetcher(`${env().pythonModelUrl}/extract`, { method: 'POST', headers: headers(requestId), body: form, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (err) {
    if (err instanceof HttpError) throw err
    const slow = (err as Error).name === 'TimeoutError'
    log('error', 'pdf_reader_unreachable', { requestId, reason: (err as Error).name })
    throw slow ? new HttpError(504, 'EXTRACTION_TIMEOUT', 'Reading this PDF took too long. Try a shorter document.') : new HttpError(503, 'PDF_READER_UNAVAILABLE', 'The PDF reader is not running right now. Your file is saved, so you can try again in a few minutes.')
  }
  const body: any = await response.json().catch(() => null)
  if (!response.ok) {
    const code = body?.detail?.code, message = body?.detail?.message
    if (DOCUMENT_CODES.has(code) && typeof message === 'string') throw new HttpError([429, 504].includes(response.status) ? response.status : 422, code, message.slice(0, 300))
    log('error', 'pdf_reader_error', { requestId, status: response.status, code })
    throw new HttpError(response.status === 401 || response.status === 503 ? 503 : 502, 'PDF_READER_UNAVAILABLE', 'The PDF reader could not process this document. Try again in a few minutes.')
  }
  const reply = Reply.safeParse(body)
  if (!reply.success) { log('error', 'pdf_reader_bad_reply', { requestId }); throw new HttpError(502, 'PDF_READER_BAD_REPLY', 'The PDF reader sent an unexpected reply. Try again in a few minutes.') }

  const rules: RuleInput[] = []
  let invalid = 0
  for (const item of reply.data.rules as any[]) {
    const r = RuleSchema.safeParse({
      rule_type: ACTION_TYPES[item.action] ?? 'filter', metric: item.metric, period: item.period, operator: item.operator ?? '==', value: item.value ?? null,
      value_unit: item.value_unit ?? null, compare_metric: item.compare_metric ?? null, compare_period: item.compare_period ?? null,
      original_text: item.original_text, source_page: item.source_page, confidence: item.confidence, ambiguous: item.ambiguous,
      ambiguity_note: typeof item.ambiguity_note === 'string' ? item.ambiguity_note.slice(0, 500) : null, user_acknowledged: false,
    })
    if (r.success) rules.push(normalizeRule(r.data)); else invalid++
  }
  const warnings = reply.data.warnings.slice(0, 20).map(w => w.slice(0, 1200))
  if (invalid) warnings.push(`${invalid} candidate rule(s) were discarded because they were not valid.`)
  return { rules: rules.slice(0, 60), warnings, model: reply.data.model, pageCount: reply.data.page_count }
}

/** Used by the diagnostics: proves the reader is reachable and accepts our token. */
export async function pythonStatus(): Promise<{ status: 'ok' | 'not_configured' | 'unreachable' | 'token_rejected' | 'error'; scannedPdfs?: boolean; aiModel?: boolean }> {
  if (!env().catalystCoreToken) return { status: 'not_configured' }
  try {
    const r = await fetcher(`${env().pythonModelUrl}/ready`, { headers: headers(), redirect: 'error', signal: AbortSignal.timeout(5_000) })
    if (r.status === 401) return { status: 'token_rejected' }
    if (!r.ok) return { status: 'error' }
    const b: any = await r.json()
    return { status: 'ok', scannedPdfs: Boolean(b.scanned_pdf_support), aiModel: Boolean(b.ai_model_enabled) }
  } catch { return { status: 'unreachable' } }
}
