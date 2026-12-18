import { env, missingEnv } from '../env'
import { HttpError, notConfigured } from '../lib/errors'

export interface SymbolHit { symbol: string; name: string; exchange: string; mic_code?: string; country?: string; currency?: string; instrument_type?: string }
export interface Candle { date: string; open: number; high: number; low: number; close: number; volume: number | null }
export interface Fundamentals { pe_ratio?: number; pb_ratio?: number; roe?: number; debt_to_equity?: number; revenue_growth?: number; dividend_yield?: number }

type Fetcher = typeof fetch
let fetcher: Fetcher = (...a) => fetch(...a)
export const setFetcher = (f: Fetcher) => { fetcher = f }          // test seam
let sleeper = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
export const setSleeper = (f: (ms: number) => Promise<void>) => { sleeper = f }

// ---- sliding-window rate limiter (per process) ----
const stamps: number[] = []
async function takeSlot() {
  const limit = env().stockRatePerMin
  for (;;) {
    const now = Date.now()
    while (stamps.length && now - stamps[0] > 60_000) stamps.shift()
    if (stamps.length < limit) { stamps.push(now); return }
    const wait = 60_000 - (now - stamps[0]) + 25
    if (wait > 12_000) throw new HttpError(429, 'RATE_LIMITED', `Market-data rate limit reached (${limit}/min on your plan). Retry in ${Math.ceil(wait / 1000)}s.`, { retryAfterSec: Math.ceil(wait / 1000) })
    await sleeper(wait)
  }
}
export const _resetLimiter = () => { stamps.length = 0 }

async function td<T = any>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
  const e = env()
  if (!e.stockKey) throw notConfigured('Twelve Data', missingEnv(e).marketData)
  const url = new URL(e.stockBaseUrl + path)
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
  url.searchParams.set('apikey', e.stockKey)
  for (let attempt = 0; attempt < 2; attempt++) {
    await takeSlot()
    let res: Response
    try { res = await fetcher(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json' } }) }
    catch (err) { throw new HttpError(502, 'UPSTREAM_UNREACHABLE', `Could not reach Twelve Data: ${(err as Error).message}`) }
    let body: any
    try { body = await res.json() } catch { throw new HttpError(502, 'UPSTREAM_BAD_RESPONSE', `Twelve Data returned a non-JSON response (HTTP ${res.status}).`) }
    const code = body?.status === 'error' ? Number(body.code) || res.status : res.ok ? 0 : res.status
    if (!code) return body as T
    const msg: string = body?.message ?? `HTTP ${res.status}`
    if (code === 429) { if (attempt === 0) { await sleeper(Math.min(10_000, 1500)); continue }; throw new HttpError(429, 'RATE_LIMITED', 'Twelve Data rate limit exceeded. Please wait a minute and retry.') }
    if (code === 401) throw new HttpError(502, 'UPSTREAM_AUTH', 'Twelve Data rejected the API key (STOCK_API_KEY). Check the key in .env.local.')
    if (code === 403) throw new HttpError(403, 'PLAN_LIMIT', `Your Twelve Data plan does not include this data: ${msg}`)
    if (code === 404) throw new HttpError(404, 'NOT_FOUND', msg)
    if (code === 400) throw new HttpError(400, 'BAD_REQUEST', msg)
    throw new HttpError(502, 'UPSTREAM_ERROR', `Twelve Data error ${code}: ${msg}`)
  }
  throw new HttpError(502, 'UPSTREAM_ERROR', 'Twelve Data request failed.')
}

export async function searchSymbols(q: string): Promise<SymbolHit[]> {
  const r = await td<{ data?: any[] }>('/symbol_search', { symbol: q, outputsize: 20 })
  return (r.data ?? []).map(d => ({ symbol: d.symbol, name: d.instrument_name ?? d.symbol, exchange: d.exchange, mic_code: d.mic_code, country: d.country, currency: d.currency, instrument_type: d.instrument_type }))
}

const num = (v: unknown): number | null => { const n = typeof v === 'string' ? parseFloat(v) : (v as number); return Number.isFinite(n) ? n : null }

/** Parses a /time_series payload; rows with missing/invalid OHLC are dropped and counted. */
export function parseSeries(body: any): { candles: Candle[]; dropped: number } {
  const rows: any[] = Array.isArray(body?.values) ? body.values : []
  const out: Candle[] = []
  let dropped = 0
  for (const r of rows) {
    const o = num(r.open), h = num(r.high), l = num(r.low), c = num(r.close)
    const date = typeof r.datetime === 'string' ? r.datetime.slice(0, 10) : ''
    if (!date || o === null || h === null || l === null || c === null || h < l || o <= 0 || c <= 0) { dropped++; continue }
    out.push({ date, open: o, high: h, low: l, close: c, volume: num(r.volume) })
  }
  const seen = new Set<string>()
  const uniq = out.filter(c => (seen.has(c.date) ? false : (seen.add(c.date), true))).sort((a, b) => a.date.localeCompare(b.date))
  return { candles: uniq, dropped: dropped + (out.length - uniq.length) }
}

export async function timeSeries(symbol: string, exchange: string, start: string, end: string) {
  const body = await td('/time_series', { symbol, exchange, interval: '1day', start_date: start, end_date: end, outputsize: 5000, order: 'ASC' })
  return { ...parseSeries(body), meta: body?.meta as { currency?: string; exchange_timezone?: string } | undefined }
}

export async function quote(symbol: string, exchange: string) {
  const q = await td('/quote', { symbol, exchange })
  return { price: num(q.close), previousClose: num(q.previous_close), change: num(q.change), percentChange: num(q.percent_change), datetime: q.datetime as string | undefined, isMarketOpen: q.is_market_open as boolean | undefined, currency: q.currency as string | undefined }
}

/** Maps Twelve Data /statistics to our fundamentals. Fractions (ROE, growth, yield) are converted to percent. */
export function mapStatistics(s: any): Fundamentals {
  const st = s?.statistics ?? s ?? {}
  const pct = (v: unknown) => { const n = num(v); return n === null ? undefined : n * 100 }
  const raw = (v: unknown) => { const n = num(v); return n === null ? undefined : n }
  return {
    pe_ratio: raw(st.valuations_metrics?.trailing_pe), pb_ratio: raw(st.valuations_metrics?.price_to_book_mrq),
    roe: pct(st.financials?.return_on_equity_ttm), debt_to_equity: raw(st.financials?.balance_sheet?.total_debt_to_equity_mrq),
    revenue_growth: pct(st.financials?.income_statement?.quarterly_revenue_growth), dividend_yield: pct(st.dividends_and_splits?.forward_annual_dividend_yield),
  }
}
export async function statistics(symbol: string, exchange: string) { return mapStatistics(await td('/statistics', { symbol, exchange })) }

/** Probes whether the plan/exchange supports daily history for a symbol. Used by the diagnostics script and /api/health/market. */
export async function probeCoverage(symbol: string, exchange: string) {
  try {
    const r = await timeSeries(symbol, exchange, '2022-01-01', '2022-01-31')
    return { available: r.candles.length > 0, rows: r.candles.length, first: r.candles[0]?.date, note: r.candles.length ? 'ok' : 'no data returned' }
  } catch (e) {
    const h = e as HttpError
    return { available: false, rows: 0, code: h.code, note: h.message }
  }
}