import { describe, expect, it } from 'vitest'
import { ema, rsi, sma } from '../server/engine/indicators'
import { runBacktest, computeMetrics, validateParams, type BacktestParams } from '../server/engine/backtest'
import { evaluateRule } from '../server/engine/evaluate'
import type { Candle } from '../server/services/twelvedata'
import type { RuleInput } from '../server/services/rules'

const rule = (o: Partial<RuleInput>): RuleInput => ({ rule_type: 'entry', metric: 'close', operator: '>', value: 0, original_text: 'always', confidence: 1, ambiguous: false, period: null, compare_metric: null, compare_period: null, ...o } as RuleInput)
const bar = (date: string, o: number, h: number, l: number, c: number): Candle => ({ date, open: o, high: h, low: l, close: c, volume: 1000 })
const P: BacktestParams = { start: '2024-01-01', end: '2024-12-31', initialCapital: 100_000, positionPct: 50, targetPct: 10, stopPct: 5, maxHoldDays: null, commissionPct: 0, slippagePct: 0, ambiguousBar: 'stop' }

describe('indicators', () => {
  it('sma/ema basics', () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
    const e = ema([1, 2, 3, 4, 5], 3)
    expect(e[2]).toBe(2); expect(e[3]).toBeCloseTo(3, 10); expect(e[4]).toBeCloseTo(4, 10)
  })
  it('Wilder RSI matches the classic worked example (~70.5)', () => {
    const c = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282]
    expect(rsi(c, 14)[14]).toBeGreaterThan(70); expect(rsi(c, 14)[14]).toBeLessThan(71)
    expect(rsi(c, 14)[13]).toBeNull()
  })
  it('RSI is 100 on a monotonic rise', () => { expect(rsi(Array.from({ length: 30 }, (_, i) => 10 + i), 14)[29]).toBe(100) })
})

describe('backtest engine', () => {
  it('enters at NEXT bar open (no look-ahead) and exits at target', () => {
    const c = [bar('2024-01-02', 100, 101, 99, 100), bar('2024-01-03', 100, 105, 99, 104), bar('2024-01-04', 104, 112, 103, 111)]
    const r = runBacktest(c, [rule({})], P)
    expect(r.trades).toHaveLength(1)
    const t = r.trades[0]
    expect(t.entryDate).toBe('2024-01-03'); expect(t.entryPrice).toBe(100)
    expect(t.exitDate).toBe('2024-01-04'); expect(t.outcome).toBe('Target Hit'); expect(t.exitPrice).toBe(110)
    expect(t.quantity).toBe(500); expect(t.pnl).toBe(5000)
    expect(r.metrics.winRate).toBe(100); expect(r.metrics.netPnl).toBe(5000)
  })
  it('stop-loss hit', () => {
    const c = [bar('2024-01-02', 100, 100, 100, 100), bar('2024-01-03', 100, 101, 99, 100), bar('2024-01-04', 100, 101, 94, 95)]
    const t = runBacktest(c, [rule({})], P).trades[0]
    expect(t.outcome).toBe('Stop Loss'); expect(t.exitPrice).toBe(95); expect(t.pnl).toBe(-2500)
  })
  it('same candle touching both target and stop resolves to STOP by default, TARGET if configured', () => {
    const c = [bar('2024-01-02', 100, 100, 100, 100), bar('2024-01-03', 100, 111, 94, 100), bar('2024-01-04', 100, 100, 100, 100)]
    const a = runBacktest(c, [rule({})], P).trades[0]
    expect(a.outcome).toBe('Stop Loss'); expect(a.bothHitSameBar).toBe(true)
    expect(runBacktest(c, [rule({})], { ...P, ambiguousBar: 'target' }).trades[0].outcome).toBe('Target Hit')
  })
  it('gap below the stop fills at the open, not the stop level', () => {
    const c = [bar('2024-01-02', 100, 100, 100, 100), bar('2024-01-03', 100, 101, 99, 100), bar('2024-01-04', 90, 91, 88, 89)]
    const t = runBacktest(c, [rule({})], P).trades[0]
    expect(t.outcome).toBe('Stop Loss'); expect(t.exitPrice).toBe(90)
  })
  it('applies commission and slippage to both legs', () => {
    const c = [bar('2024-01-02', 100, 100, 100, 100), bar('2024-01-03', 100, 101, 99, 100), bar('2024-01-04', 100, 120, 99, 118)]
    const t = runBacktest(c, [rule({})], { ...P, commissionPct: 0.1, slippagePct: 0.5 }).trades[0]
    expect(t.entryPrice).toBeCloseTo(100.5, 2)      // buy slips up
    expect(t.exitPrice).toBeLessThan(t.entryPrice * 1.1) // sell slips down from target
    expect(t.fees).toBeGreaterThan(0)
    expect(t.pnl).toBeLessThan((t.exitPrice - t.entryPrice) * t.quantity)
  })
  it('closes open positions at the last close as End of Data and never trades after end', () => {
    const c = [bar('2024-01-02', 100, 100, 100, 100), bar('2024-01-03', 100, 101, 99, 101), bar('2024-01-04', 101, 102, 100, 102)]
    const t = runBacktest(c, [rule({})], P).trades[0]
    expect(t.outcome).toBe('End of Data'); expect(t.exitDate).toBe('2024-01-04')
  })
  it('does not trade before start (warm-up data only feeds indicators)', () => {
    const c = [bar('2023-12-28', 100, 100, 100, 100), bar('2023-12-29', 100, 100, 100, 100), bar('2024-01-02', 100, 101, 99, 100), bar('2024-01-03', 100, 111, 99, 110)]
    expect(runBacktest(c, [rule({})], P).trades[0].entryDate).toBe('2024-01-03')
  })
  it('generates NO trades (and warns) when there is no evaluable technical entry rule - nothing fabricated', () => {
    const c = [bar('2024-01-02', 100, 100, 100, 100), bar('2024-01-03', 100, 101, 99, 100)]
    const r = runBacktest(c, [rule({ metric: 'pe_ratio', operator: '<', value: 25 })], P)
    expect(r.trades).toHaveLength(0); expect(r.metrics.totalTrades).toBe(0); expect(r.metrics.winRate).toBe(0); expect(r.warnings.length).toBeGreaterThan(0)
  })
  it('time exit after max holding days', () => {
    const c = Array.from({ length: 8 }, (_, i) => bar(`2024-01-0${i + 2}`, 100, 101, 99, 100))
    const t = runBacktest(c, [rule({})], { ...P, maxHoldDays: 3 }).trades[0]
    expect(t.outcome).toBe('Time Exit'); expect(t.exitDate).toBe('2024-01-05')
  })
  it('RSI entry rule only fires from data up to the signal bar', () => {
    const closes = [...Array.from({ length: 20 }, (_, i) => 100 - i), 70, 90, 95, 99]
    const c = closes.map((x, i) => bar(`2024-02-${String(i + 1).padStart(2, '0')}`, x, x + 1, x - 1, x))
    const r = runBacktest(c, [rule({ metric: 'rsi', period: 14, operator: '<', value: 30 })], { ...P, start: '2024-02-01', end: '2024-02-28' })
    expect(r.trades.length).toBeGreaterThan(0)
    expect(r.trades[0].entryDate > c[14].date).toBe(true)
  })
  it('validates parameters', () => {
    expect(validateParams({ ...P, stopPct: 0 })).toMatch(/Stop/); expect(validateParams({ ...P, start: '2025-01-01' })).toMatch(/Start/); expect(validateParams(P)).toBeNull()
  })
})

describe('metrics', () => {
  const t = (pnl: number, outcome: any) => ({ tradeNo: 1, entryDate: 'a', exitDate: 'b', entryPrice: 1, exitPrice: 1, targetPrice: 1, stopPrice: 1, quantity: 1, fees: 1, pnl, returnPct: 0, outcome, holdDays: 1, bothHitSameBar: false })
  it('win/loss/target/stop rates, averages, drawdown and risk-reward', () => {
    const trades = [t(300, 'Target Hit'), t(300, 'Target Hit'), t(-100, 'Stop Loss'), t(-200, 'Stop Loss'), t(0, 'Time Exit')]
    const m = computeMetrics(trades, [{ equity: 1000 }, { equity: 1300 }, { equity: 1100 }, { equity: 900 }, { equity: 1200 }], 1000)
    expect(m.totalTrades).toBe(5); expect(m.winningTrades).toBe(2); expect(m.losingTrades).toBe(2); expect(m.breakevenTrades).toBe(1)
    expect(m.winRate).toBe(40); expect(m.lossRate).toBe(40); expect(m.targetHitRate).toBe(40); expect(m.stopHitRate).toBe(40)
    expect(m.netPnl).toBe(300); expect(m.avgProfit).toBe(300); expect(m.avgLoss).toBe(150); expect(m.riskReward).toBe(2)
    expect(m.maxDrawdown).toBe(400); expect(m.maxDrawdownPct).toBeCloseTo(30.77, 1); expect(m.profitFactor).toBe(2)
  })
})

describe('rule evaluation', () => {
  const closes = Array.from({ length: 60 }, (_, i) => 100 + i)
  const candles = closes.map((x, i) => bar(`2024-01-${String(i + 1).padStart(2, '0')}`.replace(/-(3[2-9]|[4-9]\d)$/, '-28'), x, x + 1, x - 1, x))
  it('PASS/FAIL with actual, required and calculation text', () => {
    const e = evaluateRule(rule({ metric: 'rsi', period: 14, operator: '>', value: 50 }), 0, candles, 59, null)
    expect(e.result).toBe('PASS'); expect(e.actual).toBe(100); expect(e.calculation).toContain('RSI(14)')
    expect(evaluateRule(rule({ metric: 'rsi', period: 14, operator: '<', value: 50 }), 0, candles, 59, null).result).toBe('FAIL')
  })
  it('close vs SMA comparison', () => {
    const e = evaluateRule(rule({ metric: 'close', operator: '>', value: null, compare_metric: 'sma', compare_period: 20 }), 0, candles, 59, null)
    expect(e.result).toBe('PASS'); expect(e.required).toBeCloseTo(149.5, 5)
  })
  it('INSUFFICIENT_DATA when history is too short or fundamentals are missing', () => {
    expect(evaluateRule(rule({ metric: 'sma', period: 200, operator: '>', value: 1 }), 0, candles, 59, null).result).toBe('INSUFFICIENT_DATA')
    expect(evaluateRule(rule({ metric: 'pe_ratio', operator: '<', value: 25 }), 0, candles, 59, null).result).toBe('INSUFFICIENT_DATA')
    expect(evaluateRule(rule({ metric: 'pe_ratio', operator: '<', value: 25 }), 0, candles, 59, { values: {}, fetchedAt: 'x' }).result).toBe('INSUFFICIENT_DATA')
  })
  it('fundamental rule uses supplied snapshot and flags it as not point-in-time', () => {
    const e = evaluateRule(rule({ metric: 'pe_ratio', operator: '<', value: 25 }), 0, candles, 59, { values: { pe_ratio: 21.5 }, fetchedAt: '2026-10-31T00:00:00Z' })
    expect(e.result).toBe('PASS'); expect(e.actual).toBe(21.5); expect(e.pointInTime).toBe(false); expect(e.dataTimestamp).toBe('2026-10-31T00:00:00Z')
  })
})