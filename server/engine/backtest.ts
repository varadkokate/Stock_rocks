import type { Candle } from '../services/twelvedata'
import type { RuleInput } from '../services/rules'
import { signalSeries } from './evaluate'

export interface BacktestParams {
  start: string; end: string; initialCapital: number; positionPct: number
  targetPct: number; stopPct: number; maxHoldDays: number | null
  commissionPct: number   // per side, % of trade value
  slippagePct: number     // per side, adverse, % of price
  chargesPct?: number     // per side, statutory taxes and exchange charges, % of trade value
  ambiguousBar: 'stop' | 'target'  // outcome when one candle touches both levels
}
export type TradeOutcome = 'Target Hit' | 'Stop Loss' | 'Time Exit' | 'Signal Exit' | 'End of Data'
export interface BtTrade {
  tradeNo: number; entryDate: string; exitDate: string; entryPrice: number; exitPrice: number
  targetPrice: number; stopPrice: number; quantity: number; fees: number; pnl: number; returnPct: number
  outcome: TradeOutcome; holdDays: number; holdBars?: number; bothHitSameBar: boolean
}
export interface BtMetrics {
  totalTrades: number; winningTrades: number; losingTrades: number; breakevenTrades: number
  winRate: number; lossRate: number; targetHitRate: number; stopHitRate: number
  netPnl: number; avgProfit: number; avgLoss: number; maxDrawdown: number; maxDrawdownPct: number
  riskReward: number | null; profitFactor: number | null;  // null when there were no losing trades to compare with
  totalFees: number; returnPct: number; finalEquity: number
}
export interface BtResult { trades: BtTrade[]; metrics: BtMetrics; equity: { date: string; equity: number }[]; warnings: string[]; skippedRules: string[]; usedRules: string[] }

const day = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000)
const r2 = (n: number) => Math.round(n * 100) / 100

export function validateParams(p: BacktestParams): string | null {
  if (!(p.initialCapital > 0)) return 'Initial capital must be positive.'
  if (!(p.positionPct > 0 && p.positionPct <= 100)) return 'Position size must be between 0 and 100%.'
  if (!(p.targetPct > 0 && p.targetPct <= 1000)) return 'Target % must be positive.'
  if (!(p.stopPct > 0 && p.stopPct < 100)) return 'Stop-loss % must be between 0 and 100.'
  if (p.maxHoldDays !== null && !(p.maxHoldDays >= 1)) return 'Max holding days must be at least 1.'
  if (p.commissionPct < 0 || p.commissionPct > 5 || p.slippagePct < 0 || p.slippagePct > 5 || (p.chargesPct ?? 0) < 0 || (p.chargesPct ?? 0) > 5) return 'Costs must be between 0 and 5%.'
  if (p.start > p.end) return 'Start date must be on or before end date.'
  return null
}

/**
 * Daily-bar long-only backtest. No look-ahead: a signal is computed from data up to and including bar i's close and
 * executed at bar i+1's open. One position at a time. Candles must include warm-up history before `start` and nothing after `end`.
 * If a bar touches both target and stop, `ambiguousBar` decides (default: stop - the conservative assumption).
 * Gaps: if a bar opens beyond a level, the exit fills at the open, not at the level.
 */
export function runBacktest(candles: Candle[], rules: RuleInput[], p: BacktestParams): BtResult {
  const bad = validateParams(p)
  if (bad) throw new Error(bad)
  const warnings: string[] = []
  const entry = signalSeries(rules, candles, ['entry', 'filter'])
  const exit = signalSeries(rules, candles, ['exit'], 'any')
  const skippedRules = [...entry.skipped, ...exit.skipped].map(r => r.original_text)
  if (!entry.used.length) warnings.push('No technical entry rules could be evaluated, so no trades were generated. Fundamental rules are not used in backtests because only the latest snapshot is available (using it would introduce look-ahead bias).')
  if (skippedRules.length) warnings.push(`${skippedRules.length} rule(s) were not used in the backtest (fundamental, ambiguous-unacknowledged or unsupported).`)

  const trades: BtTrade[] = []
  const equity: BtResult['equity'] = []
  let cash = p.initialCapital
  let pos: { qty: number; entryFill: number; entryIdx: number; target: number; stop: number; entryFee: number } | null = null
  let pendingEntry = false, pendingExit = false
  const first = candles.findIndex(c => c.date >= p.start)
  const slip = p.slippagePct / 100, com = (p.commissionPct + (p.chargesPct ?? 0)) / 100

  const close = (i: number, rawPrice: number, outcome: TradeOutcome, both = false) => {
    const pp = pos!
    const fill = rawPrice * (1 - slip)
    const exitFee = pp.qty * fill * com
    cash += pp.qty * fill - exitFee
    const fees = pp.entryFee + exitFee
    const pnl = (fill - pp.entryFill) * pp.qty - fees
    trades.push({ tradeNo: trades.length + 1, entryDate: candles[pp.entryIdx].date, exitDate: candles[i].date, entryPrice: r2(pp.entryFill), exitPrice: r2(fill), targetPrice: r2(pp.target), stopPrice: r2(pp.stop), quantity: pp.qty, fees: r2(fees), pnl: r2(pnl), returnPct: r2((pnl / (pp.entryFill * pp.qty)) * 100), outcome, holdDays: day(candles[pp.entryIdx].date, candles[i].date), holdBars: i - pp.entryIdx + 1, bothHitSameBar: both })
    pos = null
  }

  if (first >= 0) for (let i = first; i < candles.length; i++) {
    const c = candles[i]
    // 1) execute orders queued at the previous close
    if (pos === null && pendingEntry) {
      const fill = c.open * (1 + slip)
      const eq = cash
      const qty = Math.floor((eq * (p.positionPct / 100)) / (fill * (1 + com)))
      if (qty >= 1) {
        const fee = qty * fill * com
        cash -= qty * fill + fee
        pos = { qty, entryFill: fill, entryIdx: i, target: fill * (1 + p.targetPct / 100), stop: fill * (1 - p.stopPct / 100), entryFee: fee }
      }
    } else if (pos && pendingExit) {
      close(i, c.open, 'Signal Exit')
    }
    pendingEntry = false; pendingExit = false
    // 2) intrabar target/stop on this bar
    if (pos) {
      const held = i - pos.entryIdx
      if (held > 0 && c.open <= pos.stop) close(i, c.open, 'Stop Loss')
      else if (held > 0 && c.open >= pos.target) close(i, c.open, 'Target Hit')
      else {
        const hitStop = c.low <= pos.stop, hitTarget = c.high >= pos.target
        if (hitStop && hitTarget) close(i, p.ambiguousBar === 'stop' ? pos.stop : pos.target, p.ambiguousBar === 'stop' ? 'Stop Loss' : 'Target Hit', true)
        else if (hitStop) close(i, pos.stop, 'Stop Loss')
        else if (hitTarget) close(i, pos.target, 'Target Hit')
        else if (p.maxHoldDays !== null && held + 1 >= p.maxHoldDays) close(i, c.close, 'Time Exit')
      }
    }
    if (pos && i === candles.length - 1) close(i, c.close, 'End of Data')
    // 3) signals at this close are queued for the NEXT open
    if (i < candles.length - 1) {
      if (pos === null && entry.signal[i]) pendingEntry = true
      else if (pos !== null && exit.signal[i]) pendingExit = true
    }
    const open = pos as { qty: number } | null
    equity.push({ date: c.date, equity: r2(cash + (open ? open.qty * c.close : 0)) })
  }
  return { trades, metrics: computeMetrics(trades, equity, p.initialCapital), equity, warnings: warnings.concat(trades.length === 0 ? ['No trades were triggered in this period; metrics are zero (nothing is estimated).'] : []), skippedRules, usedRules: [...entry.used, ...exit.used].map(r => r.original_text) }
}

export function computeMetrics(trades: BtTrade[], equity: { equity: number }[], capital: number): BtMetrics {
  const wins = trades.filter(t => t.pnl > 0), losses = trades.filter(t => t.pnl < 0), n = trades.length
  const grossWin = wins.reduce((a, t) => a + t.pnl, 0), grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnl, 0))
  const avgProfit = wins.length ? grossWin / wins.length : 0, avgLoss = losses.length ? grossLoss / losses.length : 0
  let peak = capital, dd = 0, ddPct = 0
  for (const e of equity) { peak = Math.max(peak, e.equity); dd = Math.max(dd, peak - e.equity); ddPct = Math.max(ddPct, ((peak - e.equity) / peak) * 100) }
  const net = trades.reduce((a, t) => a + t.pnl, 0)
  const pct = (x: number) => (n ? r2((x / n) * 100) : 0)
  return {
    totalTrades: n, winningTrades: wins.length, losingTrades: losses.length, breakevenTrades: n - wins.length - losses.length,
    winRate: pct(wins.length), lossRate: pct(losses.length),
    targetHitRate: pct(trades.filter(t => t.outcome === 'Target Hit').length), stopHitRate: pct(trades.filter(t => t.outcome === 'Stop Loss').length),
    netPnl: r2(net), avgProfit: r2(avgProfit), avgLoss: r2(avgLoss), maxDrawdown: r2(dd), maxDrawdownPct: r2(ddPct),
    riskReward: avgLoss ? r2(avgProfit / avgLoss) : null, profitFactor: grossLoss ? r2(grossWin / grossLoss) : null,
    totalFees: r2(trades.reduce((a, t) => a + t.fees, 0)), returnPct: r2((net / capital) * 100), finalEquity: r2(capital + net),
  }
}