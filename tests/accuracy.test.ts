/** Expected values in this file were worked out by hand (the arithmetic is shown), not copied from the engine's output. */
import { describe, expect, it } from 'vitest'
import { computeMetrics, runBacktest, type BacktestParams } from '../server/engine/backtest'
import { evaluateRule, signalSeries } from '../server/engine/evaluate'
import { ema, macdSeries, priorExtreme, relativeVolume } from '../server/engine/indicators'
import { overridden } from '../server/routes/backtests'
import { VOLUME_MULTIPLE, confirmationProblems, contradictions, normalizeRule, RuleSchema, type RuleInput } from '../server/services/rules'
import type { Candle } from '../server/services/twelvedata'

const rule = (o: Partial<RuleInput>): RuleInput => normalizeRule(RuleSchema.parse({ rule_type: 'entry', metric: 'close', operator: '>', value: 0, original_text: JSON.stringify(o), confidence: 1, ...o }))
const day = (i: number) => new Date(Date.UTC(2024, 0, 1) + i * 86400_000).toISOString().slice(0, 10)
const bar = (i: number, open: number, high: number, low: number, close: number, volume = 1000): Candle => ({ date: day(i), open, high, low, close, volume })
const flat = (n: number, p = 100, volume = 1000) => Array.from({ length: n }, (_, i) => bar(i, p, p, p, p, volume))
const P: BacktestParams = { start: day(0), end: day(999), initialCapital: 100_000, positionPct: 50, targetPct: 10, stopPct: 5, maxHoldDays: null, commissionPct: 0, slippagePct: 0, ambiguousBar: 'stop' }

describe('MACD', () => {
  it('matches a hand calculation of line, signal and histogram', () => {
    // fast 2, slow 3, signal 2 on closes 1, 2, 4, 7. k(2) = 2/3, k(3) = 1/2.
    // EMA2: 1.5, 4*2/3 + 1.5/3 = 19/6, 7*2/3 + (19/6)/3 = 103/18.  EMA3: 7/3, 7/2 + (7/3)/2 = 14/3.
    // line: 19/6 - 7/3 = 5/6, 103/18 - 14/3 = 19/18.  signal: (5/6 + 19/18)/2 = 17/18.  histogram: 19/18 - 17/18 = 1/9.
    const m = macdSeries([1, 2, 4, 7], 2, 3, 2)
    expect(m.line.slice(0, 2)).toEqual([null, null]); expect(m.line[2]).toBeCloseTo(5 / 6, 12); expect(m.line[3]).toBeCloseTo(19 / 18, 12)
    expect(m.signal[2]).toBeNull(); expect(m.signal[3]).toBeCloseTo(17 / 18, 12); expect(m.hist[3]).toBeCloseTo(1 / 9, 12)
  })
  it('starts at bar 26 (line) and bar 34 (signal) and agrees with the definition on every bar', () => {
    const c = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 5) * 8 + i * 0.2), m = macdSeries(c), a = ema(c, 12), b = ema(c, 26)
    expect(m.line.findIndex(v => v !== null)).toBe(25); expect(m.signal.findIndex(v => v !== null)).toBe(33)
    for (let i = 33; i < 80; i++) { expect(m.line[i]).toBeCloseTo(a[i]! - b[i]!, 10); expect(m.hist[i]).toBeCloseTo(m.line[i]! - m.signal[i]!, 10) }
  })
  it('can be compared with its signal line in a rule', () => {
    const c = Array.from({ length: 60 }, (_, i) => 100 + i * i * 0.05).map((x, i) => bar(i, x, x, x, x))   // accelerating rise: line stays above its own average
    const s = signalSeries([rule({ metric: 'macd', value: null, compare_metric: 'macd_signal' })], c, ['entry']).signal
    expect(s[32]).toBe(false); expect(s[59]).toBe(true)
  })
})

describe('volume and range conditions', () => {
  it('compares volume with the average of the previous sessions, not with a share count', () => {
    // previous three: (100 + 200 + 300) / 3 = 200; today 301 / 200 = 1.505
    expect(relativeVolume([100, 200, 300, 301], 3)).toEqual([null, null, null, 1.505])
    const r = rule({ rule_type: 'filter', metric: 'volume', value: 1.5, value_unit: VOLUME_MULTIPLE, period: 3 })
    expect(signalSeries([r], flat(10), ['filter']).signal.some(Boolean)).toBe(false)               // flat volume is 1.0 times its average
    const spike = [...flat(5), bar(5, 100, 100, 100, 100, 1501)]
    expect(signalSeries([r], spike, ['filter']).signal).toEqual([false, false, false, false, false, true])
    expect(evaluateRule(r, 0, spike, 5, null)).toMatchObject({ result: 'PASS', required: 1.5 })
  })
  it('refuses a "1.5 shares" rule and missing volume', () => {
    expect(confirmationProblems([rule({}), rule({ metric: 'volume', value: 1.5 })])[0]).toMatch(/times the average volume/)
    expect(relativeVolume([100, null, 100, 100], 2)[3]).toBeNull()
  })
  it('highest high looks at previous sessions only', () => {
    const c = [bar(0, 10, 12, 9, 11), bar(1, 11, 15, 10, 14), bar(2, 14, 20, 13, 19)]
    expect(priorExtreme(c, 2, 'high')).toEqual([null, null, 15]); expect(priorExtreme(c, 2, 'low')).toEqual([null, null, 9])
    expect(signalSeries([rule({ value: null, compare_metric: 'highest_high', compare_period: 2 })], c, ['entry']).signal).toEqual([false, false, true])   // 19 > 15
  })
})

describe('exits', () => {
  it('closes when any one exit rule is met', () => {
    const c = [bar(0, 100, 100, 100, 100), bar(1, 100, 101, 99, 101), bar(2, 101, 104, 101, 104), bar(3, 103, 103, 103, 103), bar(4, 103, 103, 103, 103)]
    const t = runBacktest(c, [rule({}), rule({ rule_type: 'exit', operator: '>=', value: 104 }), rule({ rule_type: 'exit', operator: '<', value: 50 })], P).trades[0]
    // bought at bar 1 open (100); bar 2 closes at 104, so it sells at bar 3 open (103): 500 shares * 3 = 1500
    expect(t).toMatchObject({ outcome: 'Signal Exit', exitDate: day(3), exitPrice: 103, quantity: 500, pnl: 1500 })
  })
  it('does not call an applied holding period "unused"', () => {
    const r = runBacktest(flat(10), [rule({}), rule({ rule_type: 'exit', metric: 'max_holding_days', operator: '>=', value: 3 })], { ...P, maxHoldDays: 3 })
    expect(r.trades[0]).toMatchObject({ outcome: 'Time Exit', holdBars: 3 }); expect(r.skippedRules).toEqual([])
  })
  it('says when the test used other exits than the strategy', () => {
    const rules = [{ metric: 'target_pct', value: 6 }, { metric: 'stop_loss_pct', value: 4 }]
    expect(overridden(rules, { targetPct: 6, stopPct: 4, maxHoldDays: null })).toEqual([])
    expect(overridden(rules, { targetPct: 8, stopPct: 4, maxHoldDays: null })).toEqual(['This strategy says target 6%, but this test used 8%, as entered on this page.'])
  })
})

describe('trading costs', () => {
  it('charges commission, taxes and slippage on both sides', () => {
    // capital 100,000 at 50% = 50,000. Buy fill 100 * 1.01 = 101. Cost per share 101 * 1.003 = 101.303 -> 493 shares.
    // Target 101 * 1.10 = 111.10; sell fill 111.10 * 0.99 = 109.989.
    // Costs: 493 * 101 * 0.003 = 149.379; 493 * 109.989 * 0.003 = 162.673731; total 312.052731.
    // Profit: 493 * (109.989 - 101) - 312.052731 = 4431.577 - 312.052731 = 4119.524269.
    const t = runBacktest([bar(0, 100, 100, 100, 100), bar(1, 100, 100, 100, 100), bar(2, 100, 115, 100, 112)], [rule({})], { ...P, commissionPct: 0.1, chargesPct: 0.2, slippagePct: 1 }).trades[0]
    expect(t).toMatchObject({ entryPrice: 101, targetPrice: 111.1, exitPrice: 109.99, quantity: 493, fees: 312.05, pnl: 4119.52, returnPct: 8.27 })
  })
  it('final equity equals starting capital plus the sum of trades', () => {
    const c = Array.from({ length: 120 }, (_, i) => { const p = 100 + Math.sin(i / 4) * 12; return bar(i, p, p * 1.02, p * 0.98, p) })
    const r = runBacktest(c, [rule({ operator: '<', value: 100 })], { ...P, commissionPct: 0.1, slippagePct: 0.05 })
    expect(r.trades.length).toBeGreaterThan(3)
    expect(r.equity.at(-1)!.equity).toBeCloseTo(P.initialCapital + r.trades.reduce((a, t) => a + t.pnl, 0), 0)
  })
})

describe('look-ahead', () => {
  it('changing later prices never changes earlier trades', () => {
    const base = Array.from({ length: 200 }, (_, i) => { const p = 100 + Math.sin(i / 6) * 15 + i * 0.05; return bar(i, p, p * 1.02, p * 0.98, p * (1 + 0.004 * Math.cos(i)), 1000 + (i % 7) * 200) })
    const rules = [rule({ metric: 'rsi', operator: '<', value: 45 }), rule({ rule_type: 'filter', metric: 'macd_hist', operator: '<', value: 5 }), rule({ rule_type: 'filter', value: null, operator: '<', compare_metric: 'highest_high', compare_period: 10 }),
      rule({ rule_type: 'filter', metric: 'volume', value: 0.5, value_unit: VOLUME_MULTIPLE, period: 10 }), rule({ rule_type: 'exit', metric: 'rsi', operator: '>', value: 60 })]
    const cut = 130
    const changed = base.map((c, i) => (i < cut ? c : bar(i, 500, 600, 5, 7, 9_999_999)))
    const early = (c: Candle[]) => runBacktest(c, rules, P).trades.filter(t => t.exitDate < day(cut))
    expect(early(base).length).toBeGreaterThan(1); expect(early(changed)).toEqual(early(base))
  })
})

describe('summary figures', () => {
  it('drawdown is measured from the highest point so far', () => {
    // peak 1200, low 900: 300, i.e. 25 %
    expect(computeMetrics([], [{ equity: 1000 }, { equity: 1200 }, { equity: 900 }, { equity: 1100 }], 1000)).toMatchObject({ maxDrawdown: 300, maxDrawdownPct: 25 })
  })
  it('profit factor is unknown, not zero, when nothing was lost', () => {
    const win = { tradeNo: 1, entryDate: 'a', exitDate: 'b', entryPrice: 1, exitPrice: 2, targetPrice: 2, stopPrice: 0, quantity: 1, fees: 0, pnl: 10, returnPct: 1, outcome: 'Target Hit' as const, holdDays: 1, bothHitSameBar: false }
    expect(computeMetrics([win], [], 100)).toMatchObject({ profitFactor: null, riskReward: null, losingTrades: 0 })
  })
})

describe('rules that cannot work are refused', () => {
  const problem = (...r: Partial<RuleInput>[]) => confirmationProblems(r.map(rule)).join(' ')
  it.each([
    ['RSI above 250', [{ metric: 'rsi', value: 250 }], /outside 0 to 100/], ['price against volume', [{ value: null, compare_metric: 'volume' }], /different units/], ['nothing to compare', [{ value: null }], /no value/],
    ['a value against itself', [{ value: null, compare_metric: 'close' }], /itself/], ['stop-loss of 100%', [{}, { metric: 'stop_loss_pct', value: 100 }], /stop-loss between/], ['two targets', [{}, { metric: 'target_pct', value: 5 }, { metric: 'target_pct', value: 9 }], /more than one profit target/],
  ] as [string, Partial<RuleInput>[], RegExp][])('%s', (_n, r, m) => { expect(problem(...r)).toMatch(m); expect(problem(...r.map(x => ({ ...x, user_acknowledged: true })))).toMatch(m) })
  it('finds conditions that can never both be true', () => {
    const c = (...r: Partial<RuleInput>[]) => contradictions(r.map(rule)).length
    expect(c({ metric: 'rsi', operator: '<', value: 30 }, { metric: 'rsi', operator: '>', value: 70 })).toBe(1)
    expect(c({ metric: 'rsi', operator: '>', value: 40 }, { metric: 'rsi', operator: '<', value: 60 })).toBe(0)
    expect(c({ metric: 'rsi', operator: '<', value: 30 }, { rule_type: 'exit', metric: 'rsi', operator: '>', value: 70 })).toBe(0)          // entry and exit may differ
    expect(c({ value: null, compare_metric: 'sma', compare_period: 50 }, { value: null, operator: '<', compare_metric: 'sma', compare_period: 50 })).toBe(1)
    expect(c({ value: null, compare_metric: 'sma', compare_period: 50 }, { value: null, operator: '<', compare_metric: 'sma', compare_period: 200 })).toBe(0)
  })
})
