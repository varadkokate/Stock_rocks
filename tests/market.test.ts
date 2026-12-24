import { beforeEach, describe, expect, it } from 'vitest'
import { resetEnvCache } from '../server/env'
import { lastCompleteDate, lastWeekday } from '../server/services/calendar'
import { _resetMarketCaches, getCandles, hasHole, scaleChanged, type StockRow } from '../server/services/marketData'
import { _resetLimiter, parseSeries, setFetcher, setSleeper } from '../server/services/twelvedata'

const INFY: StockRow = { id: 's1', symbol: 'INFY', exchange: 'NSE', name: 'Infosys', currency: 'INR' }
const DAY = 86400_000, iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const weekdays = (from: string, to: string) => { const out: string[] = []; for (let t = Date.parse(from); t <= Date.parse(to); t += DAY) if (![0, 6].includes(new Date(t).getUTCDay())) out.push(iso(t)); return out }

/** Minimal stand-in for the stock_prices table. */
function table(initial: { trade_date: string; close: number; fetched_at?: string }[] = []) {
  const rows = new Map(initial.map(r => [r.trade_date, { open: r.close, high: r.close, low: r.close, volume: 1, fetched_at: r.fetched_at ?? '2026-12-24T18:00:00Z', ...r }]))
  const query = () => {
    let gte = '', lte = '9999', lo = 0, hi = Infinity
    const run = () => ({ data: [...rows.values()].filter(r => r.trade_date >= gte && r.trade_date <= lte).sort((a, b) => a.trade_date.localeCompare(b.trade_date)).slice(lo, hi + 1), error: null })
    const q: any = { select: () => q, eq: () => q, gte: (_: string, v: string) => (gte = v, q), lte: (_: string, v: string) => (lte = v, q), order: () => q, range: (a: number, b: number) => (lo = a, hi = b, Promise.resolve(run())), limit: (n: number) => (hi = n - 1, q), maybeSingle: () => Promise.resolve({ data: run().data[0] ?? null, error: null }) }
    q.upsert = (chunk: any[]) => { chunk.forEach(r => rows.set(r.trade_date, r)); return Promise.resolve({ error: null }) }
    return q
  }
  return { rows, db: { from: query } as any }
}
let calls: { start: string; end: string }[]
/** The provider answers with weekday bars at a fixed price, inside the requested range only. */
const provider = (price = 100, dates = weekdays('2018-01-01', '2026-12-31')) => setFetcher((async (u: URL) => {
  const start = u.searchParams.get('start_date')!, end = u.searchParams.get('end_date')!; calls.push({ start, end })
  return Response.json({ values: dates.filter(d => d >= start && d <= end).map(d => ({ datetime: d, open: price, high: price, low: price, close: price, volume: 5 })) })
}) as never)

beforeEach(() => { process.env.STOCK_API_KEY = 'k'; process.env.STOCK_API_RATE_PER_MIN = '100'; resetEnvCache(); _resetLimiter(); _resetMarketCaches(); setSleeper(async () => {}); calls = []; provider() })

describe('completed trading days', () => {
  it('today counts only after the exchange has closed and prices have settled', () => {
    expect(lastCompleteDate('NSE', new Date('2026-12-24T09:59:00Z'))).toBe('2026-12-23')   // 15:29 in India
    expect(lastCompleteDate('NSE', new Date('2026-12-24T10:30:00Z'))).toBe('2026-12-23')   // 16:00, still settling
    expect(lastCompleteDate('NSE', new Date('2026-12-24T10:46:00Z'))).toBe('2026-12-24')   // 16:16
    expect(lastCompleteDate('NASDAQ', new Date('2026-07-01T20:46:00Z'))).toBe('2026-07-01') // 16:46 in New York, summer time
    expect(lastCompleteDate('SOMEWHERE', new Date('2026-12-24T23:59:00Z'))).toBe('2026-12-23')
    expect(lastWeekday('2026-12-27')).toBe('2026-12-25')
  })
})

describe('price history', () => {
  it('refetches when years are missing in the middle', async () => {
    const t = table([...weekdays('2018-01-01', '2018-03-30'), ...weekdays('2023-06-01', '2023-12-29')].map(d => ({ trade_date: d, close: 100 })))
    expect(hasHole([...t.rows.values()])).toBe(true)
    const r = await getCandles(INFY, '2018-01-01', '2023-12-29', t.db, new Date('2026-12-24T18:00:00Z'))
    expect(calls).toHaveLength(1); expect(r.candles).toHaveLength(weekdays('2018-01-01', '2023-12-29').length); expect(r.gaps).toEqual([])
  })
  it('never stores or returns today\'s unfinished candle, and replaces one saved earlier', async () => {
    const noon = new Date('2026-12-24T06:30:00Z')   // 12:00 in India
    const t = table()
    const r = await getCandles(INFY, '2026-12-01', '2026-12-24', t.db, noon)
    expect(r.candles.at(-1)!.date).toBe('2026-12-23'); expect(t.rows.has('2026-12-24')).toBe(false)
    const bad = table(weekdays('2026-12-01', '2026-12-22').map(d => ({ trade_date: d, close: 77, fetched_at: '2026-12-22T06:30:00Z' })))
    _resetMarketCaches(); provider(77.5)
    const fixed = await getCandles(INFY, '2026-12-01', '2026-12-22', bad.db, new Date('2026-12-24T18:00:00Z'))
    expect(fixed.candles.at(-1)).toMatchObject({ date: '2026-12-22', close: 77.5 })
  })
  it('does not serve a days-old candle as the latest one', async () => {
    const t = table(weekdays('2026-12-01', '2026-12-18').map(d => ({ trade_date: d, close: 100 })))
    const r = await getCandles(INFY, '2026-12-01', '2026-12-24', t.db, new Date('2026-12-24T18:00:00Z'))
    expect(r.candles.at(-1)!.date).toBe('2026-12-24')
  })
  it('refreshes the whole history after a split, so scales never mix', async () => {
    const t = table(weekdays('2022-01-03', '2024-12-31').map(d => ({ trade_date: d, close: 200 })))   // before a 2-for-1 split
    provider(100)
    await getCandles(INFY, '2024-01-01', '2026-06-30', t.db, new Date('2026-12-24T18:00:00Z'))
    expect(new Set([...t.rows.values()].map(r => +r.close))).toEqual(new Set([100]))
    expect(scaleChanged([{ trade_date: '2024-01-01', close: 100 }], [{ date: '2024-01-01', open: 1, high: 1, low: 1, close: 100.5, volume: 1 }])).toBe(false)
  })
  it('does not spend credits again on a gap that is real', async () => {
    provider(100, [...weekdays('2024-01-01', '2024-02-01'), ...weekdays('2024-06-03', '2024-07-31')])   // trading was suspended
    const t = table(), go = () => getCandles(INFY, '2024-01-01', '2024-07-31', t.db, new Date('2026-12-24T18:00:00Z'))
    const first = await go(); await go(); await go()
    expect(calls).toHaveLength(1); expect(first.gaps).toHaveLength(1)
  })
  it('answers identical simultaneous requests with one download', async () => {
    const t = table()
    await Promise.all([1, 2, 3].map(() => getCandles(INFY, '2024-01-01', '2024-07-31', t.db, new Date('2026-12-24T18:00:00Z'))))
    expect(calls).toHaveLength(1)
  })
})

describe('provider answers', () => {
  it('drops impossible bars instead of repairing them', () => {
    const v = (o: object) => ({ datetime: '2024-01-02', open: 10, high: 12, low: 9, close: 11, volume: 5, ...o })
    const bad = [v({ high: 10.5 }), v({ low: 10.5 }), v({ low: 0 }), v({ close: 'NaN' }), v({ datetime: '2024-02-31' }), v({ datetime: 'yesterday' })]
    expect(parseSeries({ values: bad })).toEqual({ candles: [], dropped: 6 })
    expect(parseSeries({ values: [v({}), v({ close: 10 })] })).toMatchObject({ dropped: 1, candles: [{ close: 11 }] })
  })
  it('never repeats provider text or the key to the user', async () => {
    for (const code of [400, 401, 403, 404, 429, 500]) {
      _resetMarketCaches(); setFetcher((async () => Response.json({ status: 'error', code, message: 'apikey=SECRET123 internal detail' })) as never)
      const e: any = await getCandles(INFY, '2024-01-01', '2024-02-01', table().db, new Date('2026-12-24T18:00:00Z')).catch(x => x)
      expect(e.status).toBeGreaterThanOrEqual(400); expect(e.message).not.toMatch(/SECRET|internal detail|STOCK_API/)
    }
  })
  it('a provider timeout is a clear 502', async () => {
    setFetcher((async () => { throw new DOMException('timed out', 'TimeoutError') }) as never)
    await expect(getCandles(INFY, '2024-01-01', '2024-02-01', table().db, new Date('2026-12-24T18:00:00Z'))).rejects.toMatchObject({ status: 502, code: 'UPSTREAM_UNREACHABLE' })
  })
})
