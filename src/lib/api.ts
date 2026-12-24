import { supabase } from './supabase'

/** Set at build time only when the API runs on a different address; by default it is reached through /api on this site. */
const API_BASE = (import.meta.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message) }
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 60_000, retried = false): Promise<T> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const headers = new Headers(init.headers)
  if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  let res: Response
  try { res = await fetch(API_BASE + '/api' + path, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) }) }
  catch (e) { throw (e as Error).name === 'TimeoutError' ? new ApiError(0, 'TIMEOUT', 'This is taking too long. Try again in a minute.') : new ApiError(0, 'NETWORK', 'Quantora’s server could not be reached. Check your internet connection and try again.') }
  const body = await res.json().catch(() => null)
  if (res.status === 401 && data.session) {
    // The access token may have just run out: renew it once, then ask the user to sign in again.
    if (!retried && !(await supabase!.auth.refreshSession()).error) return call<T>(path, init, timeoutMs, true)
    window.dispatchEvent(new Event('quantora:session-expired'))
  }
  if (!body?.error && (!res.ok || body === null)) throw new ApiError(res.status, 'API_UNAVAILABLE', 'This feature is not available yet because Quantora’s server is not connected to this site.')
  if (!res.ok) throw new ApiError(res.status, body.error.code ?? 'ERROR', body.error.message ?? 'Something went wrong. Try again.', body.error.details)
  return body as T
}
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) })

export interface ServerRule {
  id?: string; rule_type: 'entry' | 'exit' | 'filter' | 'target' | 'stop_loss'; metric: string; period: number | null
  operator: '<' | '<=' | '>' | '>=' | '=='; value: number | null; value_unit?: string | null
  compare_metric: string | null; compare_period: number | null; original_text: string; source_page?: number | null
  confidence: number; ambiguous: boolean; ambiguity_note?: string | null; user_acknowledged?: boolean; confirmed?: boolean
}
export interface LiveStrategy {
  id: string; name: string; description: string; category: string; pdf_filename: string | null; pdf_size_bytes: number | null; page_count: number | null
  status: 'uploaded' | 'extracting' | 'needs_review' | 'confirmed' | 'failed'; extraction_error: string | null; created_at: string; updated_at: string
  extracted_rules?: { count: number }[] | ServerRule[]
}
export interface SymbolHit { symbol: string; name: string; exchange: string; country?: string; currency?: string; instrument_type?: string }
export interface Candle { date: string; open: number; high: number; low: number; close: number; volume: number | null }
export interface EvalRow {
  ruleId: string; index: number; original_text: string; metric: string; period: number | null; operator: string; required: number | null; actual: number | null; compareLabel: string | null
  result: 'PASS' | 'FAIL' | 'INSUFFICIENT_DATA'; calculation: string; explanation: string; explanationSource: 'ai' | 'deterministic'; dataSource: string; dataTimestamp: string | null; pointInTime: boolean
}
export interface AnalysisResult {
  reportId: string; stock: { symbol: string; exchange: string; name: string | null }; strategy: { id: string; name: string }; period: { start: string; end: string }
  summary: { compliancePct: number | null; passed: number; failed: number; insufficient: number; asOf: string; exitParameters: { type: string; metric: string; value: number | null; original_text: string }[]; notes: string[] }
  evaluations: EvalRow[]; explanationSource: string; data: { source: string; fetchedAt: string; lastCandle: string; fromCache: boolean }
}
export interface BtMetrics { totalTrades: number; winningTrades: number; losingTrades: number; breakevenTrades: number; winRate: number; lossRate: number; targetHitRate: number; stopHitRate: number; netPnl: number; avgProfit: number; avgLoss: number; maxDrawdown: number; maxDrawdownPct: number; riskReward: number | null; profitFactor: number | null; totalFees: number; returnPct: number; finalEquity: number }
export interface BtTradeRow { tradeNo: number; entryDate: string; exitDate: string; entryPrice: number; exitPrice: number; targetPrice: number; stopPrice: number; quantity: number; fees: number; pnl: number; returnPct: number; outcome: string; holdDays: number; holdBars?: number; bothHitSameBar: boolean }
export interface BacktestResult { jobId: string; stock: { symbol: string; exchange: string; name: string | null }; params: { start: string; end: string; initialCapital: number; targetPct: number; stopPct: number }; metrics: BtMetrics; trades: BtTradeRow[]; equity: { date: string; equity: number }[]; warnings: string[]; usedRules: string[]; skippedRules: string[]; data: { source: string; fetchedAt: string; firstBar: string; lastBar: string; bars: number }; disclaimer: string }
export interface BacktestRequest { strategyId: string; symbol: string; exchange: string; start: string; end: string; initialCapital: number; positionPct: number; targetPct: number; stopPct: number; maxHoldDays: number | null; commissionPct: number; slippagePct: number; chargesPct: number; ambiguousBar: 'stop' | 'target' }
export interface PaperPosition {
  id: string; status: 'open' | 'closed'; entry_date: string; entry_price: number; quantity: number; entry_fee: number; target_pct: number | null; stop_pct: number | null
  last_price: number; last_evaluated_at: string; exit_price: number | null; exit_at: string | null; exit_reason: string | null; exit_fee: number | null; pnl: number | null
  stocks?: { symbol: string; exchange: string; name: string | null }; strategies?: { name: string }
}

export const api = {
  services: () => call<{ services: { database: { configured: boolean }; marketData: { configured: boolean }; pdfReader: { status: string } }; checkedAt: string }>('/health/services'),
  searchStocks: (q: string) => call<{ results: SymbolHit[]; source: string }>(`/stocks/search?q=${encodeURIComponent(q)}`),
  prices: (ex: string, sym: string, start: string, end: string) => call<{ stock: { symbol: string; exchange: string; name: string | null; currency: string | null }; candles: Candle[]; source: string; fetchedAt: string; fromCache: boolean; gaps: unknown[] }>(`/stocks/${ex}/${sym}/prices?start=${start}&end=${end}`),
  strategies: () => call<{ strategies: LiveStrategy[] }>('/strategies'),
  strategy: (id: string) => call<{ strategy: LiveStrategy & { extracted_rules: ServerRule[] } }>(`/strategies/${id}`),
  uploadStrategy: (file: File, meta: { name: string; description: string; category: string }) => { const f = new FormData(); f.append('name', meta.name); f.append('description', meta.description); f.append('category', meta.category); f.append('file', file); return call<{ strategy: LiveStrategy }>('/strategies', { method: 'POST', body: f }) },
  extract: (id: string) => call<{ rules: ServerRule[]; pageCount: number; warnings: string[]; model: string }>(`/strategies/${id}/extract`, { method: 'POST' }, 330_000),
  saveRules: (id: string, rules: ServerRule[], confirm: boolean) => call<{ rules: ServerRule[]; confirmed: boolean }>(`/strategies/${id}/rules`, json('PUT', { rules, confirm })),
  patchStrategy: (id: string, p: Partial<{ name: string; description: string; category: string }>) => call<{ strategy: LiveStrategy }>(`/strategies/${id}`, json('PATCH', p)),
  duplicateStrategy: (id: string) => call<{ strategy: LiveStrategy }>(`/strategies/${id}/duplicate`, { method: 'POST' }),
  deleteStrategy: (id: string) => call<{ ok: true }>(`/strategies/${id}`, { method: 'DELETE' }),
  analyze: (b: { strategyId: string; symbol: string; exchange: string; start: string; end: string }) => call<AnalysisResult>('/analysis', json('POST', b)),
  backtest: (b: BacktestRequest) => call<BacktestResult>('/backtests', json('POST', b)),
  paperPositions: () => call<{ positions: PaperPosition[] }>('/paper-trading'),
  runPaperTrading: (b: { strategyId: string; symbol: string; exchange: string; capital: number; positionPct: number; commissionPct: number; slippagePct: number }) => call<{ action: string; position: PaperPosition | null; stock: { symbol: string; exchange: string }; quote: { price: number | null }; signalDate: string; quoteTime: string | null; quoteMayBeDelayed: boolean; skippedRules: string[]; simulatedOnly: true }>('/paper-trading/run', json('POST', b)),
}
