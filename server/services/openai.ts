import OpenAI from 'openai'
import { env, missingEnv } from '../env'
import { HttpError, notConfigured } from '../lib/errors'
import { METRICS, OPERATORS, RULE_TYPES, RuleSchema, normalizeRule, quoteInSource, type RuleInput } from './rules'
import { z } from 'zod'

let client: OpenAI | null = null
export const setOpenAIClient = (c: OpenAI | null) => { client = c }   // test seam
function openai() {
  const e = env()
  const providerName = e.aiProvider === 'groq' ? 'Groq' : 'OpenAI'
  if (!e.openaiKey) throw notConfigured(providerName, missingEnv(e).openai)
  return (client ??= new OpenAI({ apiKey: e.openaiKey, baseURL: e.aiBaseUrl, timeout: 90_000, maxRetries: 2 }))
}
function wrap(err: unknown): never {
  if (err instanceof HttpError) throw err
  const s = (err as { status?: number })?.status
  const m = (err as Error).message
  const e = env()
  const providerName = e.aiProvider === 'groq' ? 'Groq' : 'OpenAI'
  const keyName = e.aiProvider === 'groq' ? 'GROQ_API_KEY' : 'OPENAI_API_KEY'
  const modelName = e.aiProvider === 'groq' ? 'GROQ_MODEL' : 'OPENAI_MODEL'
  if (s === 401) throw new HttpError(502, 'OPENAI_AUTH', `${providerName} rejected ${keyName}.`)
  if (s === 429) throw new HttpError(429, 'OPENAI_RATE_LIMIT', `${providerName} rate limit or quota exceeded. Check provider usage and limits.`)
  if (s === 404) throw new HttpError(502, 'OPENAI_MODEL', `${providerName} model not available (${e.openaiModel}). Check ${modelName}.`)
  if (s === 400 && e.aiProvider === 'groq') throw new HttpError(502, 'GROQ_INVALID_JSON', 'Groq could not format this document as structured JSON. Try again, or set GROQ_MODEL to openai/gpt-oss-120b in the server environment.')
  throw new HttpError(502, 'OPENAI_ERROR', `${providerName} request failed: ${m}`)
}

function isGroqBadRequest(err: unknown) {
  return env().aiProvider === 'groq' && (err as { status?: number })?.status === 400
}

const nullable = (t: string) => ({ type: [t, 'null'] })
const RULE_JSON_SCHEMA = {
  name: 'strategy_rules', strict: true,
  schema: {
    type: 'object', additionalProperties: false, required: ['rules'],
    properties: { rules: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['rule_type', 'metric', 'period', 'operator', 'value', 'value_unit', 'compare_metric', 'compare_period', 'original_text', 'source_page', 'confidence', 'ambiguous', 'ambiguity_note'],
      properties: {
        rule_type: { type: 'string', enum: [...RULE_TYPES] }, metric: { type: 'string', enum: [...METRICS] }, period: nullable('integer'),
        operator: { type: 'string', enum: [...OPERATORS] }, value: nullable('number'), value_unit: nullable('string'),
        compare_metric: { type: ['string', 'null'], enum: ['close', 'sma', 'ema', 'rsi', 'volume', null] }, compare_period: nullable('integer'),
        original_text: { type: 'string' }, source_page: nullable('integer'), confidence: { type: 'number' }, ambiguous: { type: 'boolean' }, ambiguity_note: nullable('string'),
      },
    } } },
  },
} as const

const SYSTEM = `You extract stock-trading rules from a user's strategy document into structured JSON.
Rules:
- Extract ONLY conditions explicitly written in the document. Never invent rules, metrics or thresholds.
- "original_text" must be copied VERBATIM from the document (one sentence/bullet). "source_page" comes from the [Page N] markers.
- Map each condition to the closest supported metric. Percent metrics (roe, revenue_growth, dividend_yield) are expressed in percent (15% -> 15). P/E, P/B, debt_to_equity are plain ratios.
- Use rule_type "entry" for buy/entry signals, "filter" for fundamental screening criteria, "exit" for exit signals, "target" (metric target_pct) for profit targets, "stop_loss" (metric stop_loss_pct) for stop-loss, "exit"+max_holding_days for time exits.
- close vs moving average: metric "close", operator, compare_metric "sma"/"ema", compare_period N, value null.
- If a condition cannot be mapped, use metric "unsupported". If a threshold, period, direction or meaning is unclear, set ambiguous=true and explain in ambiguity_note. Do not guess silently.
- confidence is 0-1. Return an empty rules array if the document has no trading rules.`

export interface ExtractResult { rules: RuleInput[]; truncated: boolean; model: string; warnings: string[] }
const MAX_CHARS = 90_000

export async function extractRules(text: string): Promise<ExtractResult> {
  const truncated = text.length > MAX_CHARS
  const model = env().openaiModel
  let content: string | null | undefined
  const messages = [{ role: 'system' as const, content: SYSTEM }, { role: 'user' as const, content: `Document text:\n\n${text.slice(0, MAX_CHARS)}` }]
  try {
    let r
    try {
      r = await openai().chat.completions.create({
        model, temperature: 0, messages,
        response_format: { type: 'json_schema', json_schema: RULE_JSON_SCHEMA as never },
      })
    } catch (e) {
      // Groq can reject a generated structured response with 400 even when the
      // schema is accepted. Retry in JSON mode, then validate every rule below.
      if (!isGroqBadRequest(e)) throw e
      r = await openai().chat.completions.create({
        model, temperature: 0,
        messages: [
          { role: 'system', content: `${SYSTEM}\nReturn only a JSON object that matches this schema. Include every listed property for each rule. Use an empty rules array when no rules are found.\n${JSON.stringify(RULE_JSON_SCHEMA.schema)}` },
          messages[1],
        ],
        response_format: { type: 'json_object' },
      })
    }
    content = r.choices[0]?.message?.content
    if (r.choices[0]?.message?.refusal) throw new HttpError(422, 'OPENAI_REFUSAL', 'The AI provider declined to process this document.')
  } catch (e) { wrap(e) }
  let parsed: unknown
  try { parsed = JSON.parse(content ?? '') } catch { throw new HttpError(502, 'OPENAI_BAD_JSON', `${env().aiProvider === 'groq' ? 'Groq' : 'OpenAI'} returned invalid JSON. Please retry.`) }
  const arr = z.object({ rules: z.array(z.unknown()) }).safeParse(parsed)
  if (!arr.success) throw new HttpError(502, 'OPENAI_BAD_JSON', 'AI response did not match the expected structure.')
  const warnings: string[] = []
  const rules: RuleInput[] = []
  arr.data.rules.forEach((raw, i) => {
    const v = RuleSchema.safeParse(raw)
    if (!v.success) { warnings.push(`Rule ${i + 1} was discarded: ${v.error.issues[0]?.message ?? 'invalid'}`); return }
    let r = v.data
    if (!quoteInSource(r.original_text, text)) r = { ...r, ambiguous: true, ambiguity_note: [r.ambiguity_note, 'The quoted text was not found verbatim in the PDF - verify this rule.'].filter(Boolean).join(' ') }
    rules.push(normalizeRule(r))
  })
  if (truncated) warnings.push(`The document is long; only the first ${MAX_CHARS.toLocaleString()} characters were analysed.`)
  return { rules, truncated, model, warnings }
}

// ---------------- explanations (AI explains; deterministic code computes) ----------------
export interface EvalFacts { id: string; rule: string; metric: string; operator: string; required: number | null; actual: number | null; result: string; calculation: string; dataSource: string; asOf: string | null }
const numsIn = (s: string) => (s.match(/-?\d[\d,]*\.?\d*/g) ?? []).map(x => x.replace(/,/g, ''))

/** Rejects AI text containing any number that does not appear in the supplied facts. */
export function explanationIsGrounded(text: string, f: EvalFacts) {
  const allowed = new Set<string>()
  for (const src of [f.rule, f.calculation, f.dataSource, f.asOf ?? '', String(f.required ?? ''), String(f.actual ?? '')]) numsIn(src).forEach(n => { allowed.add(n); allowed.add(String(parseFloat(n))) })
  return numsIn(text).every(n => allowed.has(n) || allowed.has(String(parseFloat(n))))
}

export async function explainEvaluations(facts: EvalFacts[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!facts.length) return out
  try {
    const r = await openai().chat.completions.create({
      model: env().openaiModel, temperature: 0,
      messages: [
        { role: 'system', content: 'You explain stock-rule evaluations in plain English, 2-3 sentences each. The results were computed by deterministic code. Use ONLY the numbers, dates and sources provided. Never add prices, figures, forecasts, advice or any number not in the input. If result is INSUFFICIENT_DATA say the data was unavailable and nothing was concluded.' },
        { role: 'user', content: JSON.stringify(facts) },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'explanations', strict: true, schema: { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'string' } } } } } } } as never },
    })
    const parsed = JSON.parse(r.choices[0]?.message?.content ?? '{}') as { items?: { id: string; text: string }[] }
    for (const it of parsed.items ?? []) {
      const f = facts.find(x => x.id === it.id)
      if (f && typeof it.text === 'string' && explanationIsGrounded(it.text, f)) out.set(it.id, it.text.trim())
    }
  } catch { /* AI explanation is optional: callers fall back to deterministic text */ }
  return out
}
