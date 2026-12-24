import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { HttpError } from '../lib/errors'
import { ensureStock, getCandles, isIsoDate, EXCHANGE_RE, SYMBOL_RE } from '../services/marketData'
import { runBacktest, validateParams } from '../engine/backtest'
import { addDays, loadConfirmedRules } from './analysis'

export const backtests = Router()
backtests.use(requireAuth)
const Body = z.object({
  strategyId: z.string().uuid(), symbol: z.string().regex(SYMBOL_RE), exchange: z.string().regex(EXCHANGE_RE),
  start: z.string().refine(isIsoDate), end: z.string().refine(isIsoDate),
  initialCapital: z.number().positive().max(1e10).default(1_000_000), positionPct: z.number().default(20),
  targetPct: z.number().optional(), stopPct: z.number().optional(), maxHoldDays: z.number().int().positive().nullable().optional(),
  commissionPct: z.number().default(0.1), slippagePct: z.number().default(0.05), ambiguousBar: z.enum(['stop', 'target']).default('stop'),
})

backtests.post('/', async (req, res, next) => {
  let jobId: string | null = null
  try {
    const b = Body.safeParse(req.body)
    if (!b.success) throw new HttpError(400, 'VALIDATION', 'Invalid request: ' + b.error.issues.map(i => i.path.join('.') + ' ' + i.message).join('; '))
    const d = b.data
    const { rules } = await loadConfirmedRules(req.db, d.strategyId)
    // targets / stops / holding period: explicit request values win, otherwise the strategy's own confirmed rules
    const fromRule = (m: string) => rules.find(r => r.metric === m && r.value !== null)?.value ?? null
    const targetPct = d.targetPct ?? fromRule('target_pct'), stopPct = d.stopPct ?? fromRule('stop_loss_pct')
    if (targetPct === null || stopPct === null) throw new HttpError(400, 'MISSING_EXITS', 'Provide targetPct and stopPct (the strategy does not define them).')
    const params = { start: d.start, end: d.end, initialCapital: d.initialCapital, positionPct: d.positionPct, targetPct, stopPct, maxHoldDays: d.maxHoldDays ?? fromRule('max_holding_days'), commissionPct: d.commissionPct, slippagePct: d.slippagePct, ambiguousBar: d.ambiguousBar }
    const bad = validateParams(params)
    if (bad) throw new HttpError(400, 'VALIDATION', bad)

    const stock = await ensureStock(d.symbol, d.exchange)
    const set = await getCandles(stock, addDays(d.start, -500), d.end)
    const { data: job, error } = await req.db!.from('backtest_jobs').insert({ user_id: req.user!.id, strategy_id: d.strategyId, stock_id: stock.id, start_date: d.start, end_date: d.end, params, status: 'running', data_source: set.source, data_fetched_at: set.fetchedAt }).select().single()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    jobId = job.id

    const candles = set.candles.filter(c => c.date <= d.end)
    const inRange = candles.filter(c => c.date >= d.start)
    if (inRange.length < 2) throw new HttpError(404, 'NO_DATA', 'Not enough price data inside the selected period.')
    const result = runBacktest(candles, rules, params)
    const warnings = [...result.warnings]
    if (set.gaps.length) warnings.push(`${set.gaps.length} gap(s) longer than 6 days exist in the price history; trades are only simulated on bars that exist.`)
    if (set.dropped) warnings.push(`${set.dropped} invalid price row(s) were ignored.`)
    if (inRange[0].date > addDays(d.start, 10)) warnings.push(`Price history only begins on ${inRange[0].date}, later than the requested start ${d.start}.`)
    warnings.push('Single-stock test on the selected symbol only (no survivorship adjustment possible). This is a historical simulation, not live trading, and past results do not predict future returns.')

    if (result.trades.length) {
      const { error: e1 } = await req.db!.from('backtest_trades').insert(result.trades.map(t => ({ job_id: job.id, user_id: req.user!.id, trade_no: t.tradeNo, entry_date: t.entryDate, exit_date: t.exitDate, entry_price: t.entryPrice, exit_price: t.exitPrice, target_price: t.targetPrice, stop_price: t.stopPrice, quantity: t.quantity, fees: t.fees, pnl: t.pnl, return_pct: t.returnPct, outcome: t.outcome, hold_days: t.holdDays })))
      if (e1) throw new HttpError(500, 'DB_ERROR', `Could not save trades: ${e1.message}`)
    }
    const m = result.metrics
    const { error: e2 } = await req.db!.from('backtest_results').insert({ job_id: job.id, user_id: req.user!.id, total_trades: m.totalTrades, winning_trades: m.winningTrades, losing_trades: m.losingTrades, win_rate: m.winRate, loss_rate: m.lossRate, target_hit_rate: m.targetHitRate, stop_hit_rate: m.stopHitRate, net_pnl: m.netPnl, avg_profit: m.avgProfit, avg_loss: m.avgLoss, max_drawdown: m.maxDrawdown, max_drawdown_pct: m.maxDrawdownPct, risk_reward: m.riskReward, metrics: { ...m, equity: result.equity, warnings, usedRules: result.usedRules, skippedRules: result.skippedRules } })
    if (e2) throw new HttpError(500, 'DB_ERROR', `Could not save results: ${e2.message}`)
    await req.db!.from('backtest_jobs').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', job.id)

    res.json({ jobId: job.id, stock, params, metrics: m, trades: result.trades, equity: result.equity, warnings, usedRules: result.usedRules, skippedRules: result.skippedRules, data: { source: set.source, fetchedAt: set.fetchedAt, firstBar: inRange[0].date, lastBar: inRange[inRange.length - 1].date, bars: inRange.length }, disclaimer: 'Historical simulation only. Not live trading and not investment advice.' })
  } catch (e) {
    if (jobId) await req.db!.from('backtest_jobs').update({ status: 'failed', error: e instanceof Error ? e.message.slice(0, 500) : 'failed' }).eq('id', jobId)
    next(e)
  }
})

backtests.get('/', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('backtest_jobs').select('*, stocks(symbol,exchange,name), strategies(name), backtest_results(*)').order('created_at', { ascending: false }).limit(50)
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    res.json({ jobs: data })
  } catch (e) { next(e) }
})

backtests.get('/:id', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('backtest_jobs').select('*, stocks(symbol,exchange,name), strategies(name), backtest_results(*), backtest_trades(*)').eq('id', req.params.id).maybeSingle()
    if (error) throw new HttpError(500, 'DB_ERROR', error.message)
    if (!data) throw new HttpError(404, 'NOT_FOUND', 'Backtest not found.')
    res.json({ job: data })
  } catch (e) { next(e) }
})