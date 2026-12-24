import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { HttpError, dbError } from '../lib/errors'
import { ensureStock, getCandles } from '../services/marketData'
import { quote } from '../services/twelvedata'
import { loadConfirmedRules } from './analysis'
import { signalSeries } from '../engine/evaluate'

export const paperTrading = Router()
paperTrading.use(requireAuth)

const Run = z.object({
  strategyId: z.string().uuid(),
  symbol: z.string().regex(/^[A-Za-z0-9.\-&_^]{1,20}$/),
  exchange: z.string().regex(/^[A-Za-z0-9]{2,12}$/),
  capital: z.number().positive().max(1e10).default(100_000),
  positionPct: z.number().positive().max(100).default(20),
  commissionPct: z.number().min(0).max(5).default(0.1),
  slippagePct: z.number().min(0).max(5).default(0.05),
})

/** One manual evaluation tick; opens/closes virtual positions only and never submits broker orders. */
paperTrading.post('/run', (req, res, next) => req.app.locals.limits.market(req, res, next), async (req, res, next) => {
  try {
    const b = Run.safeParse(req.body)
    if (!b.success) throw new HttpError(400, 'VALIDATION', b.error.issues[0]?.message ?? 'Invalid paper-trading request.')
    const d = b.data
    const { rules, strategy } = await loadConfirmedRules(req.db!, d.strategyId)
    const stock = await ensureStock(d.symbol, d.exchange)
    const today = new Date().toISOString().slice(0, 10)
    const start = new Date(Date.now() - 2000 * 86400_000).toISOString().slice(0, 10)
    const prices = await getCandles(stock, start, today)
    const current = prices.candles.at(-1)
    if (!current) throw new HttpError(404, 'NO_DATA', 'No completed daily candle is available for this symbol.')
    const live = await quote(stock.symbol, stock.exchange)
    if (live.price === null || !Number.isFinite(live.price) || live.price <= 0) throw new HttpError(502, 'NO_QUOTE', 'The market-data provider did not return a usable price.')
    const age = (Date.now() - Date.parse(current.date)) / 86400_000
    if (age > 10) throw new HttpError(409, 'STALE_DATA', `The latest daily candle is from ${current.date}, which is too old to judge the rules today.`)
    const { data: existing, error: readError } = await req.db!.from('paper_positions').select('*').eq('strategy_id', strategy.id).eq('stock_id', stock.id).eq('status', 'open').maybeSingle()
    if (readError) throw dbError('paper position read', readError)

    const entry = signalSeries(rules, prices.candles, ['entry', 'filter'])
    const exit = signalSeries(rules, prices.candles, ['exit'], 'any')
    const idx = prices.candles.length - 1
    const targetPct = rules.find(r => r.metric === 'target_pct' && r.value !== null)?.value ?? null
    const stopPct = rules.find(r => r.metric === 'stop_loss_pct' && r.value !== null)?.value ?? null
    const holdingRule = rules.find(r => r.metric === 'max_holding_days' && r.value !== null)?.value ?? null
    let action = 'MONITOR', position: any = existing

    if (existing) {
      const entryDateIndex = prices.candles.findIndex(c => c.date >= existing.entry_date)
      const heldDays = entryDateIndex < 0 ? 0 : Math.max(1, idx - entryDateIndex + 1)
      // An open position keeps the exits it was opened with, even if the strategy is edited later.
      const target = existing.target_pct === null ? null : +existing.target_pct, stop = existing.stop_pct === null ? null : +existing.stop_pct
      const targetHit = target !== null && live.price >= +existing.entry_price * (1 + target / 100)
      const stopHit = stop !== null && live.price <= +existing.entry_price * (1 - stop / 100)
      const signalExit = exit.signal[idx]
      const timeExit = holdingRule !== null && heldDays >= holdingRule
      const reason = stopHit ? 'Stop Loss' : targetHit ? 'Target Hit' : signalExit ? 'Rule Exit' : timeExit ? 'Time Exit' : null
      if (reason) {
        const exitPrice = live.price * (1 - d.slippagePct / 100)
        const exitFee = +existing.quantity * exitPrice * d.commissionPct / 100
        const grossPnl = (+existing.quantity * (exitPrice - +existing.entry_price))
        const totalFees = +existing.entry_fee + exitFee
        const patch = { status: 'closed', exit_price: exitPrice, exit_at: new Date().toISOString(), exit_reason: reason, exit_fee: exitFee, pnl: grossPnl - totalFees, last_price: live.price, last_evaluated_at: new Date().toISOString() }
        const { data, error } = await req.db!.from('paper_positions').update(patch).eq('id', existing.id).eq('status', 'open').select().maybeSingle()
        if (error) throw dbError('paper positions', error)
        if (!data) throw new HttpError(409, 'POSITION_CHANGED', 'This paper position changed during evaluation. Refresh and retry.')
        position = data
        action = `CLOSED: ${reason}`
      } else {
        const { data, error } = await req.db!.from('paper_positions').update({ last_price: live.price, last_evaluated_at: new Date().toISOString() }).eq('id', existing.id).eq('status', 'open').select().single()
        if (error) throw dbError('paper positions', error)
        position = data
      }
    } else if (entry.signal[idx]) {
      const entryPrice = live.price * (1 + d.slippagePct / 100)
      const quantity = Math.floor(d.capital * d.positionPct / 100 / entryPrice)
      if (quantity < 1) throw new HttpError(400, 'POSITION_TOO_SMALL', 'The virtual position size is less than one share.')
      const entryFee = quantity * entryPrice * d.commissionPct / 100
      const row = { user_id: req.user!.id, strategy_id: strategy.id, stock_id: stock.id, entry_date: today, entry_price: entryPrice, quantity, entry_fee: entryFee, target_pct: targetPct, stop_pct: stopPct, status: 'open', last_price: live.price, last_evaluated_at: new Date().toISOString() }
      const { data, error } = await req.db!.from('paper_positions').insert(row).select().single()
      if (error) {
        if (error.code === '23505') throw new HttpError(409, 'POSITION_EXISTS', 'An open paper position already exists for this strategy and stock.')
        throw dbError('paper position insert', error)
      }
      position = data
      action = 'OPENED'
    }

    res.json({ action, position, stock, quote: live, signalDate: current.date, dataSource: 'Twelve Data quote and daily OHLCV', quoteMayBeDelayed: true, quoteTime: live.datetime ?? null, skippedRules: [...entry.skipped, ...exit.skipped].map(r => r.original_text), simulatedOnly: true })
  } catch (e) { next(e) }
})

paperTrading.get('/', async (req, res, next) => {
  try {
    const { data, error } = await req.db!.from('paper_positions').select('*, stocks(symbol,exchange,name), strategies(name)').order('created_at', { ascending: false }).limit(100)
    if (error) throw dbError('paper positions', error)
    res.json({ positions: data ?? [] })
  } catch (e) { next(e) }
})
