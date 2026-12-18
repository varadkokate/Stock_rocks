import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { HttpError } from '../lib/errors'
import { adminClient } from '../lib/supabase'
import { assertPdf, extractPdfText, MAX_PDF_BYTES } from '../services/pdf'
import { extractRules } from '../services/openai'
import { RuleSchema, confirmationProblems, normalizeRule } from '../services/rules'

export const strategies = Router()
strategies.use(requireAuth)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PDF_BYTES, files: 1 } })
const Meta = z.object({ name: z.string().trim().min(1).max(160), description: z.string().max(2000).default(''), category: z.enum(['Value', 'Growth', 'Quality', 'Technical', 'Hybrid']).default('Hybrid') })
const idOk = (id: string) => /^[0-9a-f-]{36}$/i.test(id)
const safeName = (n: string) => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 100) || 'strategy.pdf'

strategies.get('/', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('strategies').select('*, extracted_rules(count)').order('updated_at', { ascending: false })
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    res.json({ strategies: data })
  } catch (e) { next(e) }
})

strategies.post('/', upload.single('file'), async (req, res, next) => {
  try {
    const meta = Meta.safeParse(req.body)
    if (!meta.success) throw new HttpError(400, 'VALIDATION', meta.error.issues[0].message)
    if (!req.file) throw new HttpError(400, 'NO_FILE', 'Attach a PDF in the "file" field.')
    assertPdf(req.file.buffer)
    const userId = req.user!.id
    const { data: row, error } = await req.db!.from('strategies').insert({ user_id: userId, ...meta.data, pdf_filename: req.file.originalname.slice(0, 200), pdf_size_bytes: req.file.size, status: 'uploaded' }).select().single()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    const path = `${userId}/${row.id}/${safeName(req.file.originalname)}`
    const up = await req.db!.storage.from('strategy-pdfs').upload(path, req.file.buffer, { contentType: 'application/pdf', upsert: false })
    if (up.error) { await req.db!.from('strategies').delete().eq('id', row.id); throw new HttpError(500, 'STORAGE_ERROR', `PDF upload failed: ${up.error.message}`) }
    const { data: upd } = await req.db!.from('strategies').update({ pdf_path: path }).eq('id', row.id).select().single()
    res.status(201).json({ strategy: upd ?? { ...row, pdf_path: path } })
  } catch (e) { next(e) }
})

strategies.get('/:id', async (req, res, next) => {
  try {
    if (!idOk(req.params.id)) throw new HttpError(400, 'BAD_ID', 'Invalid id.')
    const { data, error } = await req.db!.from('strategies').select('*, extracted_rules(*)').eq('id', req.params.id).maybeSingle()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    data.extracted_rules.sort((a: any, b: any) => a.position - b.position)
    res.json({ strategy: data })
  } catch (e) { next(e) }
})

strategies.patch('/:id', async (req, res, next) => {
  try {
    const p = Meta.partial().safeParse(req.body)
    if (!p.success) throw new HttpError(400, 'VALIDATION', p.error.issues[0].message)
    const { data, error } = await req.db!.from('strategies').update(p.data).eq('id', req.params.id).select().maybeSingle()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    res.json({ strategy: data })
  } catch (e) { next(e) }
})

strategies.delete('/:id', async (req, res, next) => {
  try {
    const { data } = await req.db!.from('strategies').select('pdf_path').eq('id', req.params.id).maybeSingle()
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    const { error } = await req.db!.from('strategies').delete().eq('id', req.params.id)
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    // only remove the file if no other strategy (duplicate) still references it
    if (data.pdf_path) {
      const { count } = await req.db!.from('strategies').select('id', { count: 'exact', head: true }).eq('pdf_path', data.pdf_path)
      if (!count) await req.db!.storage.from('strategy-pdfs').remove([data.pdf_path])
    }
    res.json({ ok: true })
  } catch (e) { next(e) }
})

strategies.post('/:id/duplicate', async (req, res, next) => {
  try {
    const { data: s } = await req.db!.from('strategies').select('*, extracted_rules(*)').eq('id', req.params.id).maybeSingle()
    if (!s) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    const { extracted_rules, id, created_at, updated_at, ...rest } = s
    const { data: copy, error } = await req.db!.from('strategies').insert({ ...rest, name: `${s.name} (copy)`.slice(0, 160) }).select().single()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    if (extracted_rules.length) {
      const rows = extracted_rules.map(({ id: _i, created_at: _c, updated_at: _u, strategy_id: _s, ...r }: any) => ({ ...r, strategy_id: copy.id }))
      const { error: e2 } = await req.db!.from('extracted_rules').insert(rows)
      if (e2) throw new HttpError(500, 'DB_ERROR', e2.message)
    }
    res.status(201).json({ strategy: copy })
  } catch (e) { next(e) }
})

/** Reads the stored PDF, extracts its text, asks the configured AI provider for structured rules, and stores them UNCONFIRMED for user review. */
strategies.post('/:id/extract', async (req, res, next) => {
  const db = req.db!
  try {
    const { data: s } = await db.from('strategies').select('*').eq('id', req.params.id).maybeSingle()
    if (!s) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    if (!s.pdf_path) throw new HttpError(400, 'NO_PDF', 'This strategy has no PDF.')
    await db.from('strategies').update({ status: 'extracting', extraction_error: null }).eq('id', s.id)
    const dl = await db.storage.from('strategy-pdfs').download(s.pdf_path)
    if (dl.error || !dl.data) throw new HttpError(500, 'STORAGE_ERROR', `Could not read the stored PDF: ${dl.error?.message}`)
    const pdf = await extractPdfText(Buffer.from(await dl.data.arrayBuffer()))
    const result = await extractRules(pdf.text)
    await db.from('extracted_rules').delete().eq('strategy_id', s.id)
    if (result.rules.length) {
      const rows = result.rules.map((r, i) => ({ strategy_id: s.id, user_id: req.user!.id, position: i, rule_type: r.rule_type, metric: r.metric, period: r.period, operator: r.operator, value: r.value, value_unit: r.value_unit ?? null, compare_metric: r.compare_metric, compare_period: r.compare_period, original_text: r.original_text, source_page: r.source_page ?? null, confidence: r.confidence, ambiguous: r.ambiguous, ambiguity_note: r.ambiguity_note ?? null, confirmed: false }))
      const { error } = await db.from('extracted_rules').insert(rows)
      if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    }
    await db.from('strategies').update({ status: 'needs_review', page_count: pdf.pageCount, extraction_model: result.model }).eq('id', s.id)
    const { data: out } = await db.from('extracted_rules').select('*').eq('strategy_id', s.id).order('position')
    res.json({ rules: out ?? [], pageCount: pdf.pageCount, warnings: result.warnings, model: result.model })
  } catch (e) {
    const msg = e instanceof HttpError ? e.message : 'Extraction failed.'
    await db.from('strategies').update({ status: 'failed', extraction_error: msg }).eq('id', req.params.id)
    next(e)
  }
})

/** Replaces the rule list with the user's edited version; with confirm=true applies the confirmation gate. original_text is preserved from the database, never taken from the client. */
strategies.put('/:id/rules', async (req, res, next) => {
  try {
    const body = z.object({ rules: z.array(RuleSchema).max(60), confirm: z.boolean().default(false) }).safeParse(req.body)
    if (!body.success) throw new HttpError(400, 'VALIDATION', body.error.issues[0].message)
    const { data: s } = await req.db!.from('strategies').select('id').eq('id', req.params.id).maybeSingle()
    if (!s) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
    const { data: existing } = await req.db!.from('extracted_rules').select('id,original_text,source_page').eq('strategy_id', s.id)
    const orig = new Map((existing ?? []).map((x: any) => [x.id, x]))
    // the verbatim PDF quote of an existing rule can never be altered by the client
    const rules = body.data.rules.map(r => { const o = r.id ? orig.get(r.id) : undefined; return normalizeRule(o ? { ...r, original_text: o.original_text, source_page: o.source_page } : r) })
    if (body.data.confirm) { const probs = confirmationProblems(rules); if (probs.length) throw new HttpError(422, 'NEEDS_REVIEW', probs[0], { problems: probs }) }
    await req.db!.from('extracted_rules').delete().eq('strategy_id', s.id)
    if (rules.length) {
      const rows = rules.map((r, i) => ({ strategy_id: s.id, user_id: req.user!.id, position: i, rule_type: r.rule_type, metric: r.metric, period: r.period, operator: r.operator, value: r.value, value_unit: r.value_unit ?? null, compare_metric: r.compare_metric, compare_period: r.compare_period, original_text: r.original_text, source_page: r.source_page ?? null, confidence: r.confidence, ambiguous: r.ambiguous, ambiguity_note: r.ambiguity_note ?? null, user_acknowledged: !!r.user_acknowledged, confirmed: body.data.confirm }))
      const { error } = await req.db!.from('extracted_rules').insert(rows)
      if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    }
    await req.db!.from('strategies').update({ status: body.data.confirm ? 'confirmed' : 'needs_review' }).eq('id', s.id)
    const { data } = await req.db!.from('extracted_rules').select('*').eq('strategy_id', s.id).order('position')
    res.json({ rules: data ?? [], confirmed: body.data.confirm })
  } catch (e) { next(e) }
})
