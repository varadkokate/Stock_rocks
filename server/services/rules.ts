import { z } from 'zod'

export const METRICS = ['close', 'volume', 'sma', 'ema', 'rsi', 'macd', 'macd_signal', 'macd_hist', 'pe_ratio', 'pb_ratio', 'roe', 'debt_to_equity', 'revenue_growth', 'dividend_yield', 'target_pct', 'stop_loss_pct', 'max_holding_days', 'unsupported'] as const
export const FUNDAMENTAL_METRICS = ['pe_ratio', 'pb_ratio', 'roe', 'debt_to_equity', 'revenue_growth', 'dividend_yield'] as const
export const TECHNICAL_METRICS = ['close', 'volume', 'sma', 'ema', 'rsi', 'macd', 'macd_signal', 'macd_hist'] as const
export const COMPARE_METRICS = ['close', 'sma', 'ema', 'rsi', 'macd', 'macd_signal', 'volume', 'highest_high', 'lowest_low'] as const
/** Marks a volume rule whose value is "times the average volume of the previous `period` sessions", not a share count. */
export const VOLUME_MULTIPLE = 'average-volume multiple'
export const EXIT_METRICS = ['target_pct', 'stop_loss_pct', 'max_holding_days'] as const
export const OPERATORS = ['<', '<=', '>', '>=', '=='] as const
export const RULE_TYPES = ['entry', 'exit', 'filter', 'target', 'stop_loss'] as const
export type Metric = (typeof METRICS)[number]
export type Operator = (typeof OPERATORS)[number]

export const RuleSchema = z.object({
  id: z.string().uuid().optional(),
  rule_type: z.enum(RULE_TYPES),
  metric: z.enum(METRICS),
  period: z.number().int().min(1).max(1000).nullable().optional(),
  operator: z.enum(OPERATORS),
  value: z.number().finite().nullable(),
  value_unit: z.string().max(40).nullable().optional(),
  compare_metric: z.enum(COMPARE_METRICS).nullable().optional(),
  compare_period: z.number().int().min(1).max(1000).nullable().optional(),
  original_text: z.string().min(1).max(1500),
  source_page: z.number().int().min(1).nullable().optional(),
  confidence: z.number().min(0).max(1).default(0.5),
  ambiguous: z.boolean().default(false),
  ambiguity_note: z.string().max(500).nullable().optional(),
  user_acknowledged: z.boolean().optional(),
})
export type RuleInput = z.infer<typeof RuleSchema>
export const RulesPayload = z.object({ rules: z.array(RuleSchema).max(60) })

export const metricLabel: Record<Metric, string> = {
  close: 'Closing price', volume: 'Volume', sma: 'Simple moving average', ema: 'Exponential moving average', rsi: 'RSI', macd: 'MACD line', macd_signal: 'MACD signal line', macd_hist: 'MACD histogram',
  pe_ratio: 'P/E ratio', pb_ratio: 'P/B ratio', roe: 'Return on equity', debt_to_equity: 'Debt-to-equity', revenue_growth: 'Revenue growth',
  dividend_yield: 'Dividend yield', target_pct: 'Profit target', stop_loss_pct: 'Stop-loss', max_holding_days: 'Maximum holding period', unsupported: 'Unsupported condition',
}

/** Deterministic post-processing: fixes types, applies defaults and flags anything that cannot be evaluated unambiguously. */
export function normalizeRule(r: RuleInput): RuleInput {
  const out: RuleInput = { ...r, period: r.period ?? null, compare_metric: r.compare_metric ?? null, compare_period: r.compare_period ?? null }
  const notes: string[] = r.ambiguity_note ? [r.ambiguity_note] : []
  let amb = r.ambiguous
  if (out.metric === 'target_pct') out.rule_type = 'target'
  if (out.metric === 'stop_loss_pct') out.rule_type = 'stop_loss'
  if (out.metric === 'max_holding_days') out.rule_type = 'exit'
  if (out.metric === 'rsi' && !out.period) out.period = 14
  if (out.compare_metric === 'rsi' && !out.compare_period) out.compare_period = 14
  if (out.metric !== 'volume' && out.value_unit === VOLUME_MULTIPLE) out.value_unit = null
  if (isVolumeMultiple(out) && !out.period) { out.period = 20; notes.push('The averaging period is not specified; 20 sessions are assumed.'); amb = true }
  if (out.compare_metric) out.value = null
  if ((out.metric === 'sma' || out.metric === 'ema') && !out.period && !out.compare_metric) { amb = true; notes.push(`${out.metric.toUpperCase()} period is not specified.`) }
  if ((out.compare_metric === 'sma' || out.compare_metric === 'ema') && !out.compare_period) { amb = true; notes.push('Comparison moving-average period is not specified.') }
  if (out.metric === 'unsupported') { amb = true; notes.push('This condition cannot be evaluated automatically. Reassign it to a supported metric or remove it.') }
  if (out.value === null && !out.compare_metric && out.metric !== 'unsupported') { amb = true; notes.push('No numeric threshold was found.') }
  if (out.confidence < 0.6) { amb = true; notes.push('Low extraction confidence.') }
  if ((out.metric === 'target_pct' || out.metric === 'stop_loss_pct') && (out.value === null || out.value <= 0 || out.value > 100)) { amb = true; notes.push('Target/stop-loss percentage must be between 0 and 100.') }
  return { ...out, ambiguous: amb, ambiguity_note: notes.length ? [...new Set(notes)].join(' ') : null }
}

export const isVolumeMultiple = (r: Pick<RuleInput, 'metric' | 'value_unit'>) => r.metric === 'volume' && r.value_unit === VOLUME_MULTIPLE

const FAMILY: Record<string, string> = { close: 'price', sma: 'price', ema: 'price', highest_high: 'price', lowest_low: 'price', rsi: 'rsi', macd: 'macd', macd_signal: 'macd', macd_hist: 'macd', volume: 'volume' }

/** Problems that make a rule meaningless or impossible to evaluate. Acknowledging does not help; the rule has to be corrected. */
export function ruleDefect(r: RuleInput): string | null {
  if (r.metric === 'unsupported') return 'is unsupported - edit or delete it'
  if (r.value === null && !r.compare_metric) return 'has no value to compare with'
  if ((r.metric === 'sma' || r.metric === 'ema') && !r.period) return 'needs a moving-average period'
  if (r.compare_metric && ['sma', 'ema', 'highest_high', 'lowest_low'].includes(r.compare_metric) && !r.compare_period) return 'needs a period for the value it is compared with'
  if (r.compare_metric && FAMILY[r.metric] !== FAMILY[r.compare_metric]) return `compares ${metricLabel[r.metric]} with something measured in different units`
  if (r.compare_metric && r.compare_metric === r.metric && (r.compare_period ?? null) === (r.period ?? null)) return 'compares a value with itself'
  if (r.metric === 'rsi' && r.value !== null && !(r.value > 0 && r.value < 100)) return 'uses an RSI level outside 0 to 100'
  if (r.metric === 'close' && r.value !== null && r.value < 0) return 'uses a negative price'
  if (r.metric === 'volume' && r.value !== null && r.value < 0) return 'uses a negative volume'
  if (r.metric === 'volume' && !isVolumeMultiple(r) && r.value !== null && r.value > 0 && r.value < 100) return `compares volume with ${r.value} shares. If this means ${r.value} times the average volume, choose that option`
  if (r.metric === 'target_pct' && r.value !== null && !(r.value > 0 && r.value <= 1000)) return 'needs a profit target above 0%'
  if (r.metric === 'stop_loss_pct' && r.value !== null && !(r.value > 0 && r.value < 100)) return 'needs a stop-loss between 0% and 100%'
  if (r.metric === 'max_holding_days' && r.value !== null && !(r.value >= 1 && Number.isInteger(r.value))) return 'needs a whole number of days'
  return null
}

/** Conditions that must hold together but never can, e.g. RSI below 30 and above 70. */
export function contradictions(rules: RuleInput[]): string[] {
  const out: string[] = []
  const groups = new Map<string, { i: number; r: RuleInput }[]>()
  rules.forEach((r, i) => {
    if (r.rule_type !== 'entry' && r.rule_type !== 'filter') return
    const k = [r.metric, r.period ?? '', isVolumeMultiple(r) ? 'x' : '', r.compare_metric ?? '', r.compare_period ?? ''].join('|')
    groups.set(k, [...(groups.get(k) ?? []), { i, r }])
  })
  for (const g of groups.values()) {
    let lo = -Infinity, hi = Infinity, loOpen = false, hiOpen = false, loAt = 0, hiAt = 0
    for (const { i, r } of g) {
      const v = r.compare_metric ? 0 : r.value
      if (v === null) continue
      if (r.operator !== '<' && r.operator !== '<=' && (v > lo || (v === lo && r.operator === '>'))) { lo = v; loOpen = r.operator === '>'; loAt = i }
      if (r.operator !== '>' && r.operator !== '>=' && (v < hi || (v === hi && r.operator === '<'))) { hi = v; hiOpen = r.operator === '<'; hiAt = i }
    }
    if (lo > hi || (lo === hi && (loOpen || hiOpen))) out.push(`Rules ${Math.min(loAt, hiAt) + 1} and ${Math.max(loAt, hiAt) + 1} can never both be true. If they are alternatives, save them as separate strategies.`)
  }
  for (const m of EXIT_METRICS) if (new Set(rules.filter(r => r.metric === m).map(r => r.value)).size > 1) out.push(`There is more than one ${metricLabel[m].toLowerCase()}. Keep one.`)
  return out
}

/** Confirmation gate: unsupported rules must be fixed; ambiguous rules must be explicitly acknowledged. */
export function confirmationProblems(rules: RuleInput[]): string[] {
  const p: string[] = []
  rules.forEach((r, i) => {
    const defect = ruleDefect(r)
    if (defect) p.push(`Rule ${i + 1} ("${r.original_text.slice(0, 60)}") ${defect}.`)
    else if (r.ambiguous && !r.user_acknowledged) p.push(`Rule ${i + 1} is ambiguous (${r.ambiguity_note ?? 'needs review'}) - review and acknowledge it.`)
  })
  if (!rules.some(r => r.rule_type === 'entry' || r.rule_type === 'filter')) p.push('At least one entry or filter rule is required.')
  return p.concat(contradictions(rules))
}

const squash = (s: string) => s.toLowerCase().replace(/[\s ]+/g, ' ').replace(/[^\p{L}\p{N}%<>=.,$₹ ]/gu, '').trim()
/** Grounding check: the quoted rule text must actually exist in the PDF text. */
export const quoteInSource = (quote: string, source: string) => squash(source).includes(squash(quote))
