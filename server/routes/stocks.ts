import { Router } from 'express'
import { requireAuth } from '../middleware/auth'
import { ensureStock, getCandles, isIsoDate, search } from '../services/marketData'
import { quote } from '../services/twelvedata'
import { HttpError } from '../lib/errors'

export const stocks = Router()
stocks.use(requireAuth)

stocks.get('/search', (req, res, next) => req.app.locals.limits.search(req, res, next), async (req, res, next) => {
  try {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim()
    if (q.length < 1) return res.json({ results: [], source: 'Twelve Data' })
    if (q.length > 40) throw new HttpError(400, 'BAD_REQUEST', 'Query too long.')
    res.json({ results: await search(q), source: 'Twelve Data (symbol_search)', fetchedAt: new Date().toISOString() })
  } catch (e) { next(e) }
})

stocks.get('/:exchange/:symbol/prices', (req, res, next) => req.app.locals.limits.market(req, res, next), async (req, res, next) => {
  try {
    const { exchange, symbol } = req.params
    const start = String(req.query.start ?? ''), end = String(req.query.end ?? '')
    if (!isIsoDate(start) || !isIsoDate(end)) throw new HttpError(400, 'INVALID_RANGE', 'start and end must be YYYY-MM-DD.')
    const stock = await ensureStock(symbol, exchange)
    const set = await getCandles(stock, start, end)
    res.json({ stock, candles: set.candles, source: set.source, fetchedAt: set.fetchedAt, fromCache: set.fromCache, gaps: set.gaps, dropped: set.dropped })
  } catch (e) { next(e) }
})

stocks.get('/:exchange/:symbol/quote', (req, res, next) => req.app.locals.limits.market(req, res, next), async (req, res, next) => {
  try {
    const stock = await ensureStock(req.params.symbol, req.params.exchange)
    const q = await quote(stock.symbol, stock.exchange)
    res.json({ stock, quote: q, source: 'Twelve Data (quote) - may be delayed depending on plan', fetchedAt: new Date().toISOString() })
  } catch (e) { next(e) }
})