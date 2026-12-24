import { z } from 'zod'

export const METRICS = ['close', 'volume', 'sma', 'ema', 'rsi', 'macd', 'pe_ratio', 'pb_ratio', 'roe', 'debt_to_equity', 'revenue_growth', 'dividend_yield', 'target_pct', 'stop_loss_pct', 'max_holding_days', 'unsupported'] as const
export const FUNDAMENTAL_METRICS = ['pe_ratio', 'pb_ratio', 'roe', 'debt_to_equity', 'revenue_growth', 'dividend_yield'] as const
export const TECHNICAL_METRICS = ['close', 'volume', 'sma', 'ema', 'rsi', 'macd'] as const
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
  compare_metric: z.enum(['close', 'sma', 'ema', 'rsi', 'macd', 'volume']).nullable().optional(),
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
  close: 'Closing price', volume: 'Volume', sma: 'Simple moving average', ema: 'Exponential moving average', rsi: 'RSI', macd: 'MACD',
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
  if ((out.metric === 'sma' || out.metric === 'ema') && !out.period && !out.compare_metric) { amb = true; notes.push(`${out.metric.toUpperCase()} period is not specified.`) }
  if ((out.compare_metric === 'sma' || out.compare_metric === 'ema') && !out.compare_period) { amb = true; notes.push('Comparison moving-average period is not specified.') }
  if (out.metric === 'unsupported') { amb = true; notes.push('This condition cannot be evaluated automatically. Reassign it to a supported metric or remove it.') }
  if (out.value === null && !out.compare_metric && out.metric !== 'unsupported') { amb = true; notes.push('No numeric threshold was found.') }
  if (out.confidence < 0.6) { amb = true; notes.push('Low extraction confidence.') }
  if ((out.metric === 'target_pct' || out.metric === 'stop_loss_pct') && (out.value === null || out.value <= 0 || out.value > 100)) { amb = true; notes.push('Target/stop-loss percentage must be between 0 and 100.') }
  return { ...out, ambiguous: amb, ambiguity_note: notes.length ? [...new Set(notes)].join(' ') : null }
}

/** Confirmation gate: unsupported rules must be fixed; ambiguous rules must be explicitly acknowledged. */
export function confirmationProblems(rules: RuleInput[]): string[] {
  const p: string[] = []
  rules.forEach((r, i) => {
    if (r.metric === 'unsupported') p.push(`Rule ${i + 1} ("${r.original_text.slice(0, 60)}") is unsupported - edit or delete it.`)
    else if (r.ambiguous && !r.user_acknowledged) p.push(`Rule ${i + 1} is ambiguous (${r.ambiguity_note ?? 'needs review'}) - review and acknowledge it.`)
  })
  if (!rules.some(r => r.rule_type === 'entry' || r.rule_type === 'filter')) p.push('At least one entry or filter rule is required.')
  return p
}

const squash = (s: string) => s.toLowerCase().replace(/[\s ]+/g, ' ').replace(/[^\p{L}\p{N}%<>=.,$₹ ]/gu, '').trim()
/** Grounding check: the quoted rule text must actually exist in the PDF text. */
export const quoteInSource = (quote: string, source: string) => squash(source).includes(squash(quote))
