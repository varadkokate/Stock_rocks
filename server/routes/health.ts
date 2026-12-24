import { Router } from 'express'
import { env, missingEnv } from '../env'
import { requireAuth } from '../middleware/auth'
import { probeCoverage } from '../services/twelvedata'
import { EXCHANGE_RE, SYMBOL_RE } from '../services/marketData'
import { pythonStatus } from '../services/pythonExtractor'
import { HttpError } from '../lib/errors'

export const health = Router()
/** Public: only says that the API is up. */
health.get('/', (_req, res) => { res.json({ ok: true }) })
/** Signed-in users: which parts work, without naming settings, addresses or versions. */
health.get('/services', requireAuth, async (_req, res, next) => {
  try {
    const m = missingEnv(env())
    res.json({ services: { database: { configured: !m.supabase.length }, marketData: { configured: !m.marketData.length, mayBeDelayed: true }, pdfReader: await pythonStatus() }, checkedAt: new Date().toISOString() })
  } catch (e) { next(e) }
})
/** Checks (using real API credits) whether the Twelve Data plan returns daily history for an exchange/symbol. */
health.get('/market', requireAuth, (req, res, next) => req.app.locals.limits.market(req, res, next), async (req, res, next) => {
  try {
    const symbol = String(req.query.symbol ?? 'RELIANCE'), exchange = String(req.query.exchange ?? 'NSE')
    if (!SYMBOL_RE.test(symbol) || !EXCHANGE_RE.test(exchange)) throw new HttpError(400, 'BAD_REQUEST', 'Invalid symbol or exchange.')
    res.json({ symbol, exchange, ...(await probeCoverage(symbol, exchange)) })
  } catch (e) { next(e) }
})
