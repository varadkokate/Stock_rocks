import { Router } from 'express'
import { env, missingEnv } from '../env'
import { requireAuth } from '../middleware/auth'
import { probeCoverage } from '../services/twelvedata'
import { EXCHANGE_RE, SYMBOL_RE } from '../services/marketData'
import { HttpError } from '../lib/errors'

export const health = Router()
health.get('/', (_req, res) => {
  const e = env(), m = missingEnv(e)
  res.json({ ok: true, services: { supabase: { configured: !m.supabase.length, missing: m.supabase }, pythonModel: { configured: Boolean(e.catalystCoreToken), runtime: e.pythonExecutable, model: process.env.CATALYST_MODEL || 'Qwen/Qwen2.5-1.5B-Instruct' }, marketData: { configured: !m.marketData.length, missing: m.marketData, provider: e.stockProvider } } })
})
/** Checks (using real API credits) whether the Twelve Data plan returns daily history for an exchange/symbol. */
health.get('/market', requireAuth, async (req, res, next) => {
  try {
    const symbol = String(req.query.symbol ?? 'RELIANCE'), exchange = String(req.query.exchange ?? 'NSE')
    if (!SYMBOL_RE.test(symbol) || !EXCHANGE_RE.test(exchange)) throw new HttpError(400, 'BAD_REQUEST', 'Invalid symbol or exchange.')
    res.json({ symbol, exchange, ...(await probeCoverage(symbol, exchange)) })
  } catch (e) { next(e) }
})
