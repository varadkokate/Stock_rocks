import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '../lib/supabase'
import { HttpError, dbError } from '../lib/errors'
import { TtlCache } from '../lib/cache'
import { lastCompleteDate, lastWeekday } from './calendar'
import { searchSymbols, statistics, timeSeries, type Candle, type Fundamentals, type SymbolHit } from './twelvedata'

export interface StockRow { id: string; symbol: string; exchange: string; name: string | null; currency: string | null }
export interface CandleSet { candles: Candle[]; source: string; fetchedAt: string; fromCache: boolean; dropped: number; gaps: { from: string; to: string; days: number }[] }

const searchCache = new TtlCache<SymbolHit[]>(10 * 60_000)
const fundCache = new TtlCache<{ values: Fundamentals; fetchedAt: string }>(6 * 3600_000)
export const SYMBOL_RE = /^[A-Za-z0-9.\-&_^]{1,20}$/
export const EXCHANGE_RE = /^[A-Za-z0-9]{2,12}$/
export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s

export async function search(q: string): Promise<SymbolHit[]> {
  const key = q.trim().toLowerCase()
  if (key.length < 1) return []
  const hit = searchCache.get(key)
  if (hit) return hit
  const r = await searchSymbols(q.trim())
  searchCache.set(key, r)
  return r
}

/** Validates symbol+exchange against Twelve Data and upserts it into the shared stocks table. */
export async function ensureStock(symbol: string, exchange: string, db: SupabaseClient = adminClient()): Promise<StockRow> {
  if (!SYMBOL_RE.test(symbol)) throw new HttpError(400, 'INVALID_SYMBOL', 'Invalid stock symbol.')
  if (!EXCHANGE_RE.test(exchange)) throw new HttpError(400, 'INVALID_EXCHANGE', 'Invalid exchange code.')
  const sym = symbol.toUpperCase(), ex = exchange.toUpperCase()
  const { data: existing, error: readError } = await db.from('stocks').select('id,symbol,exchange,name,currency,verified_at').eq('symbol', sym).eq('exchange', ex).maybeSingle()
  if (readError) throw dbError('stock read', readError)
  if (existing && Date.now() - Date.parse(existing.verified_at) < 30 * 86400_000) return existing as StockRow
  const hits = await search(sym)
  const m = hits.find(h => h.symbol.toUpperCase() === sym && h.exchange.toUpperCase() === ex)
  if (!m) throw new HttpError(404, 'INVALID_SYMBOL', `${ex}:${sym} was not found at Twelve Data. It may be misspelled or not covered by your plan.`)
  const { data, error } = await db.from('stocks').upsert({ symbol: sym, exchange: ex, name: m.name, currency: m.currency ?? null, country: m.country ?? null, instrument_type: m.instrument_type ?? null, mic_code: m.mic_code ?? null, verified_at: new Date().toISOString() }, { onConflict: 'symbol,exchange' }).select('id,symbol,exchange,name,currency').single()
  if (error) throw dbError('stock upsert', error)
  return data as StockRow
}

export function findGaps(candles: Candle[], maxCalendarDays = 6) {
  const gaps: CandleSet['gaps'] = []
  for (let i = 1; i < candles.length; i++) {
    const d = (Date.parse(candles[i].date) - Date.parse(candles[i - 1].date)) / 86400_000
    if (d > maxCalendarDays) gaps.push({ from: candles[i - 1].date, to: candles[i].date, days: d })
  }
  return gaps
}

async function readCached(db: SupabaseClient, stockId: string, start: string, end: string) {
  const rows: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('stock_prices').select('trade_date,open,high,low,close,volume,fetched_at').eq('stock_id', stockId).eq('interval', '1day').gte('trade_date', start).lte('trade_date', end).order('trade_date').range(from, from + 999)
    if (error) throw dbError('price cache read', error)
    rows.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return rows
}

/** True when the cached rows plausibly cover [start,end] (tolerating weekends/holidays and not-yet-published recent days). */
export function cacheCovers(rows: { trade_date: string }[], start: string, end: string, today = new Date().toISOString().slice(0, 10)) {
  if (!rows.length) return false
  const startOk = (Date.parse(rows[0].trade_date) - Date.parse(start)) / 86400_000 <= 7
  const effEnd = end > today ? today : end
  const endOk = (Date.parse(effEnd) - Date.parse(rows[rows.length - 1].trade_date)) / 86400_000 <= 5
  return startOk && endOk
}

/** True when consecutive bars are further apart than any holiday period explains, i.e. part of the history was never downloaded. */
export const hasHole = (rows: { trade_date: string }[], maxCalendarDays = 10) =>
  rows.some((r, i) => i > 0 && (Date.parse(r.trade_date) - Date.parse(rows[i - 1].trade_date)) / 86400_000 > maxCalendarDays)

/** True when a cached bar was downloaded before its session had finished, so its values may not be final. */
export const hasUnfinishedBar = (rows: { trade_date: string; fetched_at: string }[], exchange: string) =>
  rows.some(r => r.trade_date > lastCompleteDate(exchange, new Date(r.fetched_at)))

/** True when freshly downloaded closes sit on a different scale from the cached ones (stock split or bonus issue). */
export function scaleChanged(cached: { trade_date: string; close: number | string }[], fresh: Candle[]) {
  const old = new Map(cached.map(r => [r.trade_date, +r.close]))
  const ratios = fresh.flatMap(c => { const o = old.get(c.date); return o ? [c.close / o] : [] })
  return ratios.length > 0 && ratios.filter(x => Math.abs(x - 1) > 0.02).length > ratios.length / 2
}

// Remembers which ranges were just downloaded, so real gaps (holidays, suspensions, late listings) are not requested again and again.
const checked = new TtlCache<true>(6 * 3600_000, 5000)
const inFlight = new Map<string, Promise<CandleSet>>()
export const _resetMarketCaches = () => { checked.clear(); searchCache.clear(); fundCache.clear(); inFlight.clear() }

async function store(db: SupabaseClient, stockId: string, candles: Candle[]) {
  const fetchedAt = new Date().toISOString()
  for (let i = 0; i < candles.length; i += 500) {
    const chunk = candles.slice(i, i + 500).map(c => ({ stock_id: stockId, interval: '1day', trade_date: c.date, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume === null ? null : Math.round(c.volume), source: 'twelvedata', fetched_at: fetchedAt }))
    const { error } = await db.from('stock_prices').upsert(chunk, { onConflict: 'stock_id,interval,trade_date' })
    if (error) throw dbError('price cache write', error)
  }
}

export function getCandles(stock: StockRow, start: string, end: string, db: SupabaseClient = adminClient(), now = new Date()): Promise<CandleSet> {
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) return Promise.reject(new HttpError(400, 'INVALID_RANGE', 'Provide a valid start and end date (YYYY-MM-DD) with start <= end.'))
  const key = `${stock.id}|${start}|${end}`
  const running = inFlight.get(key)
  if (running) return running
  const p = loadCandles(stock, start, end, db, now).finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

async function loadCandles(stock: StockRow, start: string, end: string, db: SupabaseClient, now: Date): Promise<CandleSet> {
  const complete = lastCompleteDate(stock.exchange, now)
  const effEnd = end > complete ? complete : end
  if (start > effEnd) throw new HttpError(404, 'NO_DATA', `No completed trading day exists yet between ${start} and ${end}.`)
  let rows = await readCached(db, stock.id, start, effEnd)
  let fromCache = true, dropped = 0
  const wantsLatest = effEnd === complete
  const missing = !cacheCovers(rows, start, effEnd, complete) || hasHole(rows) || hasUnfinishedBar(rows, stock.exchange) || (wantsLatest && rows[rows.length - 1].trade_date < lastWeekday(effEnd))
  const memo = `${stock.id}|${start}|${effEnd}`
  if (missing && !(rows.length && checked.get(memo))) {
    const r = await timeSeries(stock.symbol, stock.exchange, start, effEnd)
    dropped = r.dropped
    const fresh = r.candles.filter(c => c.date <= effEnd)
    checked.set(memo, true)
    if (fresh.length) {
      if (scaleChanged(rows, fresh)) {
        // Prices were restated. Refresh everything held for this stock so old and new scales never mix.
        const { data: first } = await db.from('stock_prices').select('trade_date').eq('stock_id', stock.id).eq('interval', '1day').order('trade_date').limit(1).maybeSingle()
        const all = await timeSeries(stock.symbol, stock.exchange, first && first.trade_date < start ? first.trade_date : start, complete)
        await store(db, stock.id, all.candles.filter(c => c.date <= complete))
      } else await store(db, stock.id, fresh)
      rows = await readCached(db, stock.id, start, effEnd)
      fromCache = false
    }
  }
  const candles: Candle[] = rows.filter(r => r.trade_date <= effEnd).map(r => ({ date: r.trade_date, open: +r.open, high: +r.high, low: +r.low, close: +r.close, volume: r.volume === null ? null : +r.volume }))
  if (!candles.length) throw new HttpError(404, 'NO_DATA', `No daily price data is available for ${stock.exchange}:${stock.symbol} between ${start} and ${end}.`)
  const fetchedAt = rows.reduce((m, r) => (r.fetched_at > m ? r.fetched_at : m), rows[0].fetched_at)
  return { candles, source: 'Twelve Data (daily OHLCV)', fetchedAt, fromCache, dropped, gaps: findGaps(candles) }
}

export async function getFundamentals(stock: StockRow) {
  const k = `${stock.exchange}:${stock.symbol}`
  const hit = fundCache.get(k)
  if (hit) return hit
  const values = await statistics(stock.symbol, stock.exchange)
  const v = { values, fetchedAt: new Date().toISOString() }
  fundCache.set(k, v)
  return v
}