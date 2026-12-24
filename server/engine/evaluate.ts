import type { Candle, Fundamentals } from '../services/twelvedata'
import { ema, macd, rsi, sma, type Series } from './indicators'
import { FUNDAMENTAL_METRICS, TECHNICAL_METRICS, metricLabel, type Operator, type RuleInput } from '../services/rules'

export type EvalOutcome = 'PASS' | 'FAIL' | 'INSUFFICIENT_DATA'
export interface RuleEvaluation {
  index: number; original_text: string; metric: string; period: number | null; operator: Operator
  required: number | null; actual: number | null; compareLabel: string | null
  result: EvalOutcome; calculation: string; explanation: string; dataSource: string; dataTimestamp: string | null; pointInTime: boolean
}
export const compareValues = (a: number, op: Operator, b: number) => {
  const eps = 1e-9 * Math.max(1, Math.abs(b))
  return op === '<' ? a < b : op === '<=' ? a <= b + eps : op === '>' ? a > b : op === '>=' ? a >= b - eps : Math.abs(a - b) <= eps
}
const f = (n: number, d = 2) => (Math.abs(n) >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: d }) : n.toFixed(d))

export const isEvaluable = (r: RuleInput) => r.rule_type === 'entry' || r.rule_type === 'filter'
export const isTechnical = (m: string) => (TECHNICAL_METRICS as readonly string[]).includes(m)
export const isFundamental = (m: string) => (FUNDAMENTAL_METRICS as readonly string[]).includes(m)

export function seriesFor(metric: string, period: number | null, candles: Candle[]): Series | null {
  const closes = candles.map(c => c.close)
  switch (metric) {
    case 'close': return closes
    case 'volume': return candles.map(c => c.volume)
    case 'sma': return period ? sma(closes, period) : null
    case 'ema': return period ? ema(closes, period) : null
    case 'rsi': return rsi(closes, period ?? 14)
    case 'macd': return macd(closes)
    default: return null
  }
}
const label = (m: string, p: number | null) => (m === 'close' || m === 'volume' ? metricLabel[m as 'close'] : `${m.toUpperCase()}(${p ?? 14})`)

/** Evaluates one rule against data. `idx` is the candle index used for technical values (no data after idx is touched). */
export function evaluateRule(rule: RuleInput, index: number, candles: Candle[], idx: number, fund: { values: Fundamentals; fetchedAt: string } | null): RuleEvaluation {
  const base = { index, original_text: rule.original_text, metric: rule.metric, period: rule.period ?? null, operator: rule.operator, compareLabel: null as string | null }
  const insufficient = (why: string, src = 'n/a'): RuleEvaluation => ({ ...base, required: rule.value ?? null, actual: null, result: 'INSUFFICIENT_DATA', calculation: `Not evaluated: ${why}`, explanation: `Insufficient data: ${why}. No pass/fail conclusion was made.`, dataSource: src, dataTimestamp: null, pointInTime: false })

  if (isTechnical(rule.metric)) {
    const s = seriesFor(rule.metric, rule.period ?? null, candles.slice(0, idx + 1))
    const actual = s?.[idx] ?? null
    if (actual === null || actual === undefined) return insufficient(`${label(rule.metric, rule.period ?? null)} needs more price history than is available before ${candles[idx]?.date ?? 'the selected date'}`, 'Twelve Data (daily OHLCV)')
    let required = rule.value, reqLabel = ''
    if (rule.compare_metric) {
      const cs = seriesFor(rule.compare_metric, rule.compare_period ?? null, candles.slice(0, idx + 1))
      required = cs?.[idx] ?? null
      reqLabel = label(rule.compare_metric, rule.compare_period ?? null)
      if (required === null) return insufficient(`${reqLabel} needs more price history`, 'Twelve Data (daily OHLCV)')
    }
    if (required === null) return insufficient('no numeric threshold', 'Twelve Data (daily OHLCV)')
    const ok = compareValues(actual, rule.operator, required)
    const L = label(rule.metric, rule.period ?? null), date = candles[idx].date
    const calc = `${L} on ${date} = ${f(actual, 4)}; required ${rule.operator} ${reqLabel ? `${reqLabel} = ` : ''}${f(required, 4)}; ${f(actual, 4)} ${rule.operator} ${f(required, 4)} is ${ok}`
    return { ...base, compareLabel: reqLabel || null, required, actual, result: ok ? 'PASS' : 'FAIL', calculation: calc, explanation: `${L} on ${date} was ${f(actual)}, and the rule requires it to be ${rule.operator} ${reqLabel ? reqLabel + ' (' + f(required) + ')' : f(required)}. The condition is ${ok ? 'met' : 'not met'}.`, dataSource: 'Twelve Data (daily OHLCV), computed locally', dataTimestamp: `${date}T00:00:00Z`, pointInTime: true }
  }
  if (isFundamental(rule.metric)) {
    const v = fund?.values[rule.metric as keyof Fundamentals]
    if (v === undefined || v === null || !fund) return insufficient(`${metricLabel[rule.metric as 'roe']} was not returned by Twelve Data for this stock (it may require a higher plan or be unavailable for this exchange)`, 'Twelve Data /statistics')
    if (rule.value === null) return insufficient('no numeric threshold', 'Twelve Data /statistics')
    const ok = compareValues(v, rule.operator, rule.value)
    const unit = ['roe', 'revenue_growth', 'dividend_yield'].includes(rule.metric) ? '%' : ''
    return { ...base, required: rule.value, actual: v, result: ok ? 'PASS' : 'FAIL', calculation: `${metricLabel[rule.metric as 'roe']} = ${f(v)}${unit}; required ${rule.operator} ${f(rule.value)}${unit}; ${f(v)} ${rule.operator} ${f(rule.value)} is ${ok}`, explanation: `${metricLabel[rule.metric as 'roe']} is ${f(v)}${unit} (latest snapshot, not point-in-time for the chosen period). The rule requires ${rule.operator} ${f(rule.value)}${unit}, so the condition is ${ok ? 'met' : 'not met'}.`, dataSource: 'Twelve Data /statistics', dataTimestamp: fund.fetchedAt, pointInTime: false }
  }
  return insufficient(`"${rule.metric}" is not an evaluable condition`)
}

/** Boolean signal per candle index for rules of the given types, using only data up to each index (no look-ahead). Fundamental rules are ignored (not point-in-time). */
export function signalSeries(rules: RuleInput[], candles: Candle[], types: RuleInput['rule_type'][]): { signal: boolean[]; used: RuleInput[]; skipped: RuleInput[] } {
  const all = rules.filter(r => types.includes(r.rule_type))
  const used = all.filter(r => isTechnical(r.metric) && !r.ambiguous || (isTechnical(r.metric) && r.user_acknowledged))
  const skipped = all.filter(r => !used.includes(r))
  const cache = new Map<string, Series | null>()
  const get = (m: string, p: number | null) => { const k = m + ':' + p; if (!cache.has(k)) cache.set(k, seriesFor(m, p, candles)); return cache.get(k)! }
  const signal = candles.map((_, i) => {
    if (!used.length) return false
    return used.every(r => {
      const a = get(r.metric, r.period ?? null)?.[i]
      const b = r.compare_metric ? get(r.compare_metric, r.compare_period ?? null)?.[i] : r.value
      return a != null && b != null && compareValues(a, r.operator, b)
    })
  })
  return { signal, used, skipped }
}
