import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PDFDocument from 'pdfkit'
import { loadEnv, missingEnv, resetEnvCache } from '../server/env'
import { _resetLimiter, mapStatistics, parseSeries, searchSymbols, setFetcher, setSleeper, timeSeries } from '../server/services/twelvedata'
import { cacheCovers, findGaps, isIsoDate } from '../server/services/marketData'
import { extractPdfText } from '../server/services/pdf'
import { confirmationProblems, normalizeRule, quoteInSource, RuleSchema } from '../server/services/rules'
import { explanationIsGrounded, extractRules, setOpenAIClient } from '../server/services/openai'
import { createApp } from '../server/app'
import type { AddressInfo } from 'node:net'

const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const makePdf = (lines: string[]) => new Promise<Buffer>(res => { const d = new PDFDocument(); const b: Buffer[] = []; d.on('data', x => b.push(x)); d.on('end', () => res(Buffer.concat(b))); lines.forEach(l => d.text(l)); d.end() })

beforeEach(() => { process.env.STOCK_API_KEY = 'test-key'; process.env.STOCK_API_RATE_PER_MIN = '8'; resetEnvCache(); _resetLimiter(); setSleeper(async () => {}) })
afterEach(() => { setOpenAIClient(null) })

describe('env validation', () => {
  it('reports missing credentials without throwing; supports new key names', () => {
    const m = missingEnv(loadEnv({} as NodeJS.ProcessEnv))
    expect(m.supabase).toContain('NEXT_PUBLIC_SUPABASE_URL'); expect(m.openai).toContain('OPENAI_API_KEY'); expect(m.marketData).toContain('STOCK_API_KEY')
    const e = loadEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', SUPABASE_SECRET_KEY: 'sb_secret_x' } as never)
    expect(e.supabaseAnonKey).toBe('sb_publishable_x'); expect(e.supabaseServiceKey).toBe('sb_secret_x'); expect(e.openaiModel).toBe('gpt-4.1')
  })
  it('rejects unsupported provider and bad URLs', () => {
    expect(() => loadEnv({ STOCK_API_PROVIDER: 'other' } as never)).toThrow(); expect(() => loadEnv({ STOCK_API_BASE_URL: 'nope' } as never)).toThrow()
  })
})

describe('Twelve Data client', () => {
  it('parses series, dropping invalid rows and duplicates, sorted ascending', () => {
    const r = parseSeries({ values: [{ datetime: '2024-01-03', open: '10', high: '12', low: '9', close: '11', volume: '100' }, { datetime: '2024-01-02', open: '10', high: '11', low: '9', close: '10', volume: '90' }, { datetime: '2024-01-04', open: null, high: '1', low: '1', close: '1' }, { datetime: '2024-01-02', open: '10', high: '11', low: '9', close: '10' }] })
    expect(r.candles.map(c => c.date)).toEqual(['2024-01-02', '2024-01-03']); expect(r.dropped).toBe(2)
  })
  it('maps statistics (fractions -> percent)', () => {
    const f = mapStatistics({ statistics: { valuations_metrics: { trailing_pe: 21.5, price_to_book_mrq: 3 }, financials: { return_on_equity_ttm: 0.18, income_statement: { quarterly_revenue_growth: 0.12 }, balance_sheet: { total_debt_to_equity_mrq: 0.6 } }, dividends_and_splits: { forward_annual_dividend_yield: 0.012 } } })
    expect(f.pe_ratio).toBe(21.5); expect(f.roe).toBeCloseTo(18); expect(f.revenue_growth).toBeCloseTo(12); expect(f.dividend_yield).toBeCloseTo(1.2); expect(f.debt_to_equity).toBe(0.6)
  })
  it('search maps results and sends the key server-side only', async () => {
    let seen = ''
    setFetcher((async (u: URL) => { seen = String(u); return jsonRes({ data: [{ symbol: 'RELIANCE', instrument_name: 'Reliance', exchange: 'NSE', country: 'India', currency: 'INR', instrument_type: 'Common Stock' }] }) }) as never)
    const r = await searchSymbols('relia')
    expect(r[0]).toMatchObject({ symbol: 'RELIANCE', exchange: 'NSE' }); expect(seen).toContain('apikey=test-key'); expect(seen).toContain('/symbol_search')
  })
  it.each([[401, 'UPSTREAM_AUTH'], [403, 'PLAN_LIMIT'], [404, 'NOT_FOUND'], [400, 'BAD_REQUEST'], [500, 'UPSTREAM_ERROR']])('maps provider error code %i -> %s', async (code, mapped) => {
    setFetcher((async () => jsonRes({ status: 'error', code, message: 'boom' })) as never)
    await expect(timeSeries('X', 'NSE', '2024-01-01', '2024-02-01')).rejects.toMatchObject({ code: mapped })
  })
  it('retries once on 429 then surfaces RATE_LIMITED', async () => {
    let n = 0
    setFetcher((async () => { n++; return jsonRes({ status: 'error', code: 429, message: 'limit' }) }) as never)
    await expect(searchSymbols('a')).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 }); expect(n).toBe(2)
  })
  it('local limiter refuses when the per-minute budget is exhausted for >12s', async () => {
    process.env.STOCK_API_RATE_PER_MIN = '2'; resetEnvCache()
    setFetcher((async () => jsonRes({ data: [] })) as never)
    await searchSymbols('a'); await searchSymbols('b')
    await expect(searchSymbols('c')).rejects.toMatchObject({ code: 'RATE_LIMITED' })
  })
  it('network failure and non-JSON are reported as 502', async () => {
    setFetcher((async () => { throw new Error('ECONNRESET') }) as never)
    await expect(searchSymbols('a')).rejects.toMatchObject({ status: 502, code: 'UPSTREAM_UNREACHABLE' })
    setFetcher((async () => new Response('<html>', { status: 200 })) as never)
    await expect(searchSymbols('b')).rejects.toMatchObject({ code: 'UPSTREAM_BAD_RESPONSE' })
  })
  it('missing STOCK_API_KEY -> NOT_CONFIGURED', async () => {
    delete process.env.STOCK_API_KEY; resetEnvCache()
    await expect(searchSymbols('a')).rejects.toMatchObject({ status: 503, code: 'NOT_CONFIGURED' })
  })
})

describe('market data helpers', () => {
  it('date validation, gap detection and cache coverage', () => {
    expect(isIsoDate('2024-02-30')).toBe(false); expect(isIsoDate('2024-02-28')).toBe(true); expect(isIsoDate('24-1-1')).toBe(false)
    expect(findGaps([{ date: '2024-01-02' }, { date: '2024-01-03' }, { date: '2024-02-01' }] as never)).toEqual([{ from: '2024-01-03', to: '2024-02-01', days: 29 }])
    expect(cacheCovers([{ trade_date: '2024-01-03' }, { trade_date: '2024-12-30' }], '2024-01-01', '2024-12-31', '2025-06-01')).toBe(true)
    expect(cacheCovers([{ trade_date: '2024-03-01' }, { trade_date: '2024-12-30' }], '2024-01-01', '2024-12-31')).toBe(false)
    expect(cacheCovers([], '2024-01-01', '2024-12-31')).toBe(false)
  })
})

describe('PDF extraction', () => {
  it('extracts text and page count from a real PDF', async () => {
    const pdf = await makePdf(['Buy when RSI(14) is below 30.', 'Stop-loss at 5 percent.'])
    const r = await extractPdfText(pdf)
    expect(r.pageCount).toBe(1); expect(r.text).toContain('RSI(14) is below 30'); expect(r.text).toContain('[Page 1]')
  })
  it('rejects non-PDF, empty and text-less PDFs', async () => {
    await expect(extractPdfText(Buffer.from('hello'))).rejects.toMatchObject({ code: 'NOT_A_PDF' })
    await expect(extractPdfText(Buffer.alloc(0))).rejects.toMatchObject({ code: 'EMPTY_FILE' })
    const blank = await new Promise<Buffer>(res => { const d = new PDFDocument(); const b: Buffer[] = []; d.on('data', x => b.push(x)); d.on('end', () => res(Buffer.concat(b))); d.addPage(); d.end() })
    await expect(extractPdfText(blank)).rejects.toMatchObject({ code: 'NO_TEXT_LAYER' })
  })
})

describe('rules + OpenAI extraction', () => {
  const doc = '[Page 1]\nBuy when RSI(14) is below 30.\nProfit target is 8 percent.\nUse a stop-loss of 4 percent.'
  const fake = (content: string) => setOpenAIClient({ chat: { completions: { create: async () => ({ choices: [{ message: { content } }] }) } } } as never)
  const raw = (o: object) => ({ rule_type: 'entry', metric: 'rsi', period: 14, operator: '<', value: 30, value_unit: null, compare_metric: null, compare_period: null, original_text: 'Buy when RSI(14) is below 30.', source_page: 1, confidence: 0.95, ambiguous: false, ambiguity_note: null, ...o })

  it('validates, normalises and grounds rules against the PDF text', async () => {
    process.env.OPENAI_API_KEY = 'sk-test'; resetEnvCache()
    fake(JSON.stringify({ rules: [raw({}), raw({ rule_type: 'entry', metric: 'target_pct', period: null, operator: '>', value: 8, original_text: 'Profit target is 8 percent.' }), raw({ original_text: 'Invented sentence not in the document.' }), raw({ metric: 'sma', period: null, value: 100, original_text: 'Buy when RSI(14) is below 30.' }), { bogus: true }] }))
    const r = await extractRules(doc)
    expect(r.rules).toHaveLength(4); expect(r.warnings.some(w => /discarded/.test(w))).toBe(true)
    expect(r.rules[0].ambiguous).toBe(false); expect(r.rules[1].rule_type).toBe('target')
    expect(r.rules[2].ambiguous).toBe(true); expect(r.rules[2].ambiguity_note).toMatch(/not found verbatim/)
    expect(r.rules[3].ambiguous).toBe(true); expect(r.rules[3].ambiguity_note).toMatch(/period/)
  })
  it('invalid JSON from the model -> OPENAI_BAD_JSON; missing key -> NOT_CONFIGURED', async () => {
    process.env.OPENAI_API_KEY = 'sk-test'; resetEnvCache(); fake('not json')
    await expect(extractRules(doc)).rejects.toMatchObject({ code: 'OPENAI_BAD_JSON' })
    setOpenAIClient({ chat: { completions: { create: async () => { throw Object.assign(new Error('x'), { status: 429 }) } } } } as never)
    await expect(extractRules(doc)).rejects.toMatchObject({ code: 'OPENAI_RATE_LIMIT' })
    setOpenAIClient(null); delete process.env.OPENAI_API_KEY; resetEnvCache()
    await expect(extractRules(doc)).rejects.toMatchObject({ code: 'NOT_CONFIGURED' })
  })
  it('confirmation gate: unsupported / unacknowledged ambiguous rules block confirmation', () => {
    const ok = RuleSchema.parse(raw({}))
    expect(confirmationProblems([normalizeRule(ok)])).toEqual([])
    const amb = normalizeRule(RuleSchema.parse(raw({ metric: 'sma', period: null, value: 100 })))
    expect(confirmationProblems([ok, amb])[0]).toMatch(/ambiguous/)
    expect(confirmationProblems([ok, { ...amb, user_acknowledged: true }])).toEqual([])
    expect(confirmationProblems([normalizeRule(RuleSchema.parse(raw({ metric: 'unsupported' })))])[0]).toMatch(/unsupported/)
    expect(confirmationProblems([])[0]).toMatch(/At least one/)
  })
  it('quote grounding ignores whitespace/punctuation differences', () => { expect(quoteInSource('RSI (14)  is below 30', 'Buy when RSI (14) is\nbelow 30.')).toBe(true) })
  it('AI explanations containing invented numbers are rejected', () => {
    const f = { id: '0', rule: 'RSI below 30', metric: 'rsi', operator: '<', required: 30, actual: 24.5, result: 'PASS', calculation: 'RSI(14) = 24.5000', dataSource: 'Twelve Data', asOf: '2024-05-02T00:00:00Z' }
    expect(explanationIsGrounded('RSI was 24.5 which is below 30, so it passed.', f)).toBe(true)
    expect(explanationIsGrounded('RSI was 24.5 and the price will reach 150 soon.', f)).toBe(false)
  })
})

describe('HTTP API error handling', () => {
  it('health is public; protected routes reject missing/invalid auth; unknown routes 404', async () => {
    for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'OPENAI_API_KEY']) delete process.env[k]
    resetEnvCache()
    const srv = createApp().listen(0); const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
    try {
      const h = await (await fetch(base + '/api/health')).json() as any
      expect(h.services.supabase.configured).toBe(false); expect(JSON.stringify(h)).not.toContain('test-key')
      expect((await fetch(base + '/api/strategies')).status).toBe(401)
      const r = await fetch(base + '/api/stocks/search?q=a', { headers: { Authorization: 'Bearer abc' } })
      expect(r.status).toBe(503); expect(((await r.json()) as any).error.code).toBe('NOT_CONFIGURED')
      expect((await fetch(base + '/api/nope')).status).toBe(404)
    } finally { srv.close() }
  })
})