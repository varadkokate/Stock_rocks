import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { HttpError } from '../lib/errors'
import { ensureStock, getCandles, getFundamentals, isIsoDate, EXCHANGE_RE, SYMBOL_RE } from '../services/marketData'
import { evaluateRule, isEvaluable, isFundamental, type RuleEvaluation } from '../engine/evaluate'
import { explainEvaluations } from '../services/openai'
import { env } from '../env'
import type { RuleInput } from '../services/rules'

export const analysis = Router()
analysis.use(requireAuth)
const Body = z.object({ strategyId: z.string().uuid(), symbol: z.string().regex(SYMBOL_RE), exchange: z.string().regex(EXCHANGE_RE), start: z.string().refine(isIsoDate), end: z.string().refine(isIsoDate), aiExplanations: z.boolean().default(true) })
const WARMUP_DAYS = 500
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400_000).toISOString().slice(0, 10)

export async function loadConfirmedRules(db: any, strategyId: string): Promise<{ rules: (RuleInput & { id: string })[]; strategy: any }> {
  const { data: s } = await db.from('strategies').select('id,name,status').eq('id', strategyId).maybeSingle()
  if (!s) throw new HttpError(404, 'NOT_FOUND', 'Strategy not found.')
  if (s.status !== 'confirmed') throw new HttpError(409, 'NOT_CONFIRMED', 'Review and confirm this strategy\'s rules before running analysis.')
  const { data: rows } = await db.from('extracted_rules').select('*').eq('strategy_id', strategyId).eq('confirmed', true).order('position')
  if (!rows?.length) throw new HttpError(409, 'NO_RULES', 'This strategy has no confirmed rules.')
  return { strategy: s, rules: rows.map((r: any) => ({ ...r, value: r.value === null ? null : +r.value })) }
}

analysis.post('/', async (req, res, next) => {
  try {
    const b = Body.safeParse(req.body)
    if (!b.success) throw new HttpError(400, 'VALIDATION', 'Invalid request: ' + b.error.issues.map(i => i.path.join('.')).join(', '))
    const { strategyId, symbol, exchange, start, end } = b.data
    if (start > end) throw new HttpError(400, 'INVALID_RANGE', 'Start date must be on or before end date.')
    const { rules, strategy } = await loadConfirmedRules(req.db, strategyId)
    const stock = await ensureStock(symbol, exchange)
    const set = await getCandles(stock, addDays(start, -WARMUP_DAYS), end)
    const idx = set.candles.reduce((m, c, i) => (c.date <= end ? i : m), -1)
    if (idx < 0 || set.candles[idx].date < start) throw new HttpError(404, 'NO_DATA', `No price data inside ${start} to ${end} for ${stock.exchange}:${stock.symbol}.`)

    const evaluable = rules.filter(isEvaluable)
    let fund: Awaited<ReturnType<typeof getFundamentals>> | null = null, fundNote: string | null = null
    if (evaluable.some(r => isFundamental(r.metric))) {
      try { fund = await getFundamentals(stock) } catch (e) { fundNote = e instanceof HttpError ? e.message : 'Fundamentals unavailable.' }
    }
    const evals: (RuleEvaluation & { ruleId: string })[] = evaluable.map((r, i) => ({ ...evaluateRule(r, i, set.candles, idx, fund), ruleId: r.id }))
    const params = rules.filter(r => !isEvaluable(r)).map(r => ({ type: r.rule_type, metric: r.metric, value: r.value, original_text: r.original_text }))

    let explanationSource: 'ai' | 'deterministic' = 'deterministic'
    const aiMap = b.data.aiExplanations && env().openaiKey
      ? await explainEvaluations(evals.map(e => ({ id: String(e.index), rule: e.original_text, metric: e.metric, operator: e.operator, required: e.required, actual: e.actual, result: e.result, calculation: e.calculation, dataSource: e.dataSource, asOf: e.dataTimestamp })))
      : new Map<string, string>()
    const finalEvals = evals.map(e => { const t = aiMap.get(String(e.index)); if (t) explanationSource = 'ai'; return { ...e, explanation: t ?? e.explanation, explanationSource: t ? 'ai' as const : 'deterministic' as const } })

    const passed = finalEvals.filter(e => e.result === 'PASS').length, failed = finalEvals.filter(e => e.result === 'FAIL').length, insufficient = finalEvals.length - passed - failed
    const decided = passed + failed
    const summary = { compliancePct: decided ? Math.round((passed / decided) * 1000) / 10 : null, passed, failed, insufficient, asOf: set.candles[idx].date, exitParameters: params, notes: [...(fundNote ? [`Fundamental data unavailable: ${fundNote}`] : []), ...(set.gaps.length ? [`${set.gaps.length} gap(s) longer than 6 days in price history.`] : []), 'Fundamental values are the latest available snapshot, not point-in-time for the selected period.'] }
    const fetchedAt = fund && fund.fetchedAt > set.fetchedAt ? fund.fetchedAt : set.fetchedAt

    const { data: report, error } = await req.db!.from('analysis_reports').insert({ user_id: req.user!.id, strategy_id: strategyId, stock_id: stock.id, start_date: start, end_date: end, rules_passed: passed, rules_failed: failed, rules_insufficient: insufficient, summary, data_source: set.source, data_fetched_at: fetchedAt }).select().single()
    if (error) throw new HttpError(500, 'DB_ERROR', `Could not save report: ${error.message}`)
    if (finalEvals.length) {
      const { error: e2 } = await req.db!.from('rule_evaluations').insert(finalEvals.map(e => ({ report_id: report.id, user_id: req.user!.id, rule_id: e.ruleId, original_text: e.original_text, metric: e.metric, operator: e.operator, required_value: e.required, actual_value: e.actual, result: e.result, calculation: e.calculation, explanation: e.explanation, explanation_source: e.explanationSource, data_source: e.dataSource, data_timestamp: e.dataTimestamp })))
      if (e2) throw new HttpError(500, 'DB_ERROR', `Could not save evaluations: ${e2.message}`)
    }
    res.json({ reportId: report.id, stock, strategy, period: { start, end }, summary, evaluations: finalEvals, explanationSource, data: { source: set.source, fetchedAt, lastCandle: set.candles[idx].date, fromCache: set.fromCache } })
  } catch (e) { next(e) }
})

analysis.get('/', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('analysis_reports').select('*, stocks(symbol,exchange,name), strategies(name)').order('created_at', { ascending: false }).limit(50)
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    res.json({ reports: data })
  } catch (e) { next(e) }
})

analysis.get('/:id', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('analysis_reports').select('*, stocks(symbol,exchange,name), strategies(name), rule_evaluations(*)').eq('id', req.params.id).maybeSingle()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Report not found.')
    res.json({ report: data })
  } catch (e) { next(e) }
})