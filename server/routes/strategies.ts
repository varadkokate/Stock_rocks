import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { validId } from '../middleware/params'
import { HttpError, dbError } from '../lib/errors'
import { log } from '../lib/log'
import { adminClient } from '../lib/supabase'
import { assertPdf, MAX_PDF_BYTES } from '../services/pdf'
import { extractRulesWithPython } from '../services/pythonExtractor'
import { RuleSchema, confirmationProblems, normalizeRule } from '../services/rules'

export const strategies = Router()
strategies.use(requireAuth)
strategies.param('id', validId)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 5, fieldSize: 10_000, parts: 8, headerPairs: 50 } })
const Meta = z.object({ name: z.string().trim().min(1).max(160), description: z.string().max(2000), category: z.enum(['Value', 'Growth', 'Quality', 'Technical', 'Hybrid']) })
const NewStrategy = Meta.extend({ description: Meta.shape.description.default(''), category: Meta.shape.category.default('Hybrid') })
const safeName = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/\.{2,}/g, '.').replace(/^\.+/, '').slice(-100) || 'strategy.pdf'
const showName = (n: string) => n.replace(/[\u0000-\u001f\u007f<>]/g, '').slice(0, 200) || 'strategy.pdf'
const BUCKET = 'strategy-pdfs'

/** The database functions report expected situations through these codes; everything else is a real fault. */
const known = (where: string, error: { code?: string; message?: string }) =>
  error.code === 'P0002' ? new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    : error.code === '55006' ? new HttpError(409, 'EXTRACTION_RUNNING', 'This document is being read right now. Wait for it to finish.')
      : error.code === '23514' ? new HttpError(422, 'NEEDS_REVIEW', 'Some rules still need your review before this strategy can be confirmed.')
        : error.code === '54000' ? new HttpError(409, 'STRATEGY_LIMIT', 'You have reached the limit of 200 strategies. Delete one you no longer need.')
          : dbError(where, error)

strategies.get('/', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('strategies').select('*, extracted_rules(count)').order('updated_at', { ascending: false })
    if (error) throw dbError('strategies list', error)
    res.json({ strategies: data })
  } catch (e) { next(e) }
})

strategies.post('/', (req, res, next) => req.app.locals.limits.upload(req, res, next), upload.single('file'), async (req, res, next) => {
  try {
    const meta = NewStrategy.safeParse(req.body)
    if (!meta.success) throw new HttpError(400, 'VALIDATION', meta.error.issues[0].message)
    if (!req.file) throw new HttpError(400, 'NO_FILE', 'Attach a PDF in the "file" field.')
    assertPdf(req.file.buffer)
    const db = req.db!, userId = req.user!.id
    const { data: row, error } = await db.from('strategies').insert({ user_id: userId, ...meta.data, pdf_filename: showName(req.file.originalname), pdf_size_bytes: req.file.size }).select().single()
    if (error) throw known('strategy insert', error)
    const path = `${userId}/${row.id}/${safeName(req.file.originalname)}`
    const undo = async (withFile: boolean) => {
      if (withFile) await db.storage.from(BUCKET).remove([path])
      await db.from('strategies').delete().eq('id', row.id)
    }
    const up = await db.storage.from(BUCKET).upload(path, req.file.buffer, { contentType: 'application/pdf', upsert: false })
    if (up.error) { await undo(false); log('error', 'storage_error', { requestId: req.requestId, message: up.error.message }); throw new HttpError(502, 'STORAGE_ERROR', 'The PDF could not be stored. Try uploading it again.') }
    const { data: linked, error: linkError } = await db.rpc('attach_strategy_pdf', { p_strategy: row.id, p_path: path })
    if (linkError || !linked?.length) { await undo(true); throw dbError('attach pdf', linkError) }
    res.status(201).json({ strategy: linked[0] })
  } catch (e) { next(e) }
})

strategies.get('/:id', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('strategies').select('*, extracted_rules(*)').eq('id', req.params.id).maybeSingle()
    if (error) throw dbError('strategy read', error)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    data.extracted_rules.sort((a: any, b: any) => a.position - b.position)
    res.json({ strategy: data })
  } catch (e) { next(e) }
})

strategies.patch('/:id', async (req, res, next) => {
  try {
    const p = Meta.partial().safeParse(req.body)
    if (!p.success) throw new HttpError(400, 'VALIDATION', p.error.issues[0].message)
    if (!Object.keys(p.data).length) throw new HttpError(400, 'VALIDATION', 'Nothing to change.')
    const { data, error } = await req.db!.from('strategies').update(p.data).eq('id', req.params.id).select().maybeSingle()
    if (error) throw dbError('strategy update', error)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    res.json({ strategy: data })
  } catch (e) { next(e) }
})

strategies.delete('/:id', async (req, res, next) => {
  try {
    const db = req.db!
    const { data, error } = await db.from('strategies').delete().eq('id', req.params.id).select('pdf_path').maybeSingle()
    if (error) throw dbError('strategy delete', error)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    if (data.pdf_path) {
      // Remove the file only when it is certain that no copy of the strategy still uses it.
      const { count, error: countError } = await db.from('strategies').select('id', { count: 'exact', head: true }).eq('pdf_path', data.pdf_path)
      if (!countError && count === 0) {
        const gone = await db.storage.from(BUCKET).remove([data.pdf_path])
        if (gone.error) log('warn', 'orphaned_pdf', { requestId: req.requestId, message: gone.error.message })
      }
    }
    res.json({ ok: true })
  } catch (e) { next(e) }
})

strategies.post('/:id/duplicate', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.rpc('duplicate_strategy', { p_strategy: req.params.id })
    if (error) throw known('strategy duplicate', error)
    res.status(201).json({ strategy: data[0] })
  } catch (e) { next(e) }
})

const columns = (r: ReturnType<typeof normalizeRule>) => ({ id: r.id ?? null, rule_type: r.rule_type, metric: r.metric, period: r.period ?? null, operator: r.operator, value: r.value, value_unit: r.value_unit ?? null, compare_metric: r.compare_metric ?? null, compare_period: r.compare_period ?? null, original_text: r.original_text, source_page: r.source_page ?? null, confidence: r.confidence, ambiguous: r.ambiguous, ambiguity_note: r.ambiguity_note ?? null, user_acknowledged: !!r.user_acknowledged })

/** Reads the stored PDF and stores the candidates UNCONFIRMED for user review. */
strategies.post('/:id/extract', (req, res, next) => req.app.locals.limits.extract(req, res, next), async (req, res, next) => {
  const id = String(req.params.id), userId = req.user!.id
  let claimed = false
  try {
    // Ownership is checked as the user first; only then are the server-only functions called, with the verified user id.
    const { data: s, error } = await req.db!.from('strategies').select('id,pdf_path').eq('id', id).maybeSingle()
    if (error) throw dbError('strategy read', error)
    if (!s) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    if (!s.pdf_path) throw new HttpError(400, 'NO_PDF', 'This strategy has no PDF.')
    const begun = await adminClient().rpc('begin_extraction', { p_user: userId, p_strategy: id })
    if (begun.error) throw dbError('begin extraction', begun.error)
    if (!begun.data) throw new HttpError(409, 'EXTRACTION_RUNNING', 'This document is already being read. Wait for it to finish.')
    claimed = true
    const file = await req.db!.storage.from(BUCKET).download(s.pdf_path)
    if (file.error || !file.data) { log('error', 'storage_error', { requestId: req.requestId, message: file.error?.message }); throw new HttpError(502, 'STORAGE_ERROR', 'The stored PDF could not be opened. Try again, or upload it again.') }
    const pdf = Buffer.from(await file.data.arrayBuffer())
    assertPdf(pdf)
    const result = await extractRulesWithPython(pdf, req.requestId)
    const { data: rules, error: saveError } = await adminClient().rpc('finish_extraction', { p_user: userId, p_strategy: id, p_rules: result.rules.map(columns), p_page_count: result.pageCount, p_model: result.model })
    if (saveError) throw known('finish extraction', saveError)
    res.json({ rules: rules ?? [], pageCount: result.pageCount, warnings: result.warnings, model: result.model })
  } catch (e) {
    if (claimed) {
      const { error } = await adminClient().rpc('fail_extraction', { p_user: userId, p_strategy: id, p_message: e instanceof HttpError ? e.message : 'The document could not be read.' })
      if (error) log('error', 'database_error', { where: 'fail extraction', code: error.code })
    }
    next(e)
  }
})

/** Saves the user's edited rule list in one transaction; with confirm=true applies the confirmation gate. Quotes from the PDF are kept by the database, never taken from the client. */
strategies.put('/:id/rules', async (req, res, next) => {
  try {
    const body = z.object({ rules: z.array(RuleSchema).max(60), confirm: z.boolean().default(false) }).safeParse(req.body)
    if (!body.success) throw new HttpError(400, 'VALIDATION', `Rule ${Number(body.error.issues[0].path[1] ?? 0) + 1}: ${body.error.issues[0].message}`)
    const rules = body.data.rules.map(normalizeRule)
    if (body.data.confirm) { const probs = confirmationProblems(rules); if (probs.length) throw new HttpError(422, 'NEEDS_REVIEW', probs[0], { problems: probs }) }
    const { data, error } = await req.db!.rpc('save_strategy_rules', { p_strategy: req.params.id, p_rules: rules.map(columns), p_confirm: body.data.confirm })
    if (error) throw known('save rules', error)
    res.json({ rules: data ?? [], confirmed: body.data.confirm })
  } catch (e) { next(e) }
})
