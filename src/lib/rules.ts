import type { ServerRule } from './api'

export const metricLabel: Record<string, string> = {
  close: 'Closing price', volume: 'Volume', sma: 'Simple moving average', ema: 'Exponential moving average', rsi: 'RSI', macd: 'MACD line', macd_signal: 'MACD signal line', macd_hist: 'MACD histogram',
  pe_ratio: 'P/E ratio', pb_ratio: 'P/B ratio', roe: 'Return on equity', debt_to_equity: 'Debt-to-equity', revenue_growth: 'Revenue growth',
  dividend_yield: 'Dividend yield', target_pct: 'Profit target', stop_loss_pct: 'Stop-loss', max_holding_days: 'Max holding period', unsupported: 'Unsupported condition',
}
export const opText: Record<string, string> = { '<': 'Below', '<=': 'At most', '>': 'Above', '>=': 'At least', '==': 'Equal to' }
export const typeLabel: Record<string, string> = { entry: 'Entry', exit: 'Exit', filter: 'Filter', target: 'Target', stop_loss: 'Stop-loss' }
export const ruleTitle = (r: Pick<ServerRule, 'metric' | 'period'>) => `${metricLabel[r.metric] ?? r.metric}${r.period && !['close', 'volume'].includes(r.metric) ? ` (${r.period})` : ''}`
export const VOLUME_MULTIPLE = 'average-volume multiple'
export const isVolumeMultiple = (r: Pick<ServerRule, 'metric' | 'value_unit'>) => r.metric === 'volume' && r.value_unit === VOLUME_MULTIPLE
export const compareLabel: Record<string, string> = { sma: 'Simple moving average', ema: 'Exponential moving average', highest_high: 'Highest high of previous sessions', lowest_low: 'Lowest low of previous sessions', macd_signal: 'MACD signal line', close: 'Closing price', rsi: 'RSI', macd: 'MACD line', volume: 'Volume' }
/** What each metric can sensibly be compared with. */
export const compareOptions: Record<string, string[]> = { close: ['sma', 'ema', 'highest_high', 'lowest_low'], sma: ['sma', 'ema', 'close'], ema: ['sma', 'ema', 'close'], macd: ['macd_signal'] }
export const ruleValue = (r: ServerRule) => isVolumeMultiple(r) ? `${r.value}× the ${r.period ?? 20}-day average volume` : r.compare_metric ? `${compareLabel[r.compare_metric] ?? r.compare_metric}${r.compare_period ? ` (${r.compare_period})` : ''}` : r.value === null ? '—' : `${r.value}${['roe', 'revenue_growth', 'dividend_yield', 'target_pct', 'stop_loss_pct'].includes(r.metric) ? '%' : r.metric === 'max_holding_days' ? ' days' : ''}`
export const blankRule = (): ServerRule => ({ rule_type: 'filter', metric: 'pe_ratio', period: null, operator: '<', value: 0, compare_metric: null, compare_period: null, original_text: 'Added manually', source_page: null, confidence: 1, ambiguous: false, ambiguity_note: null })