import { randomUUID } from 'node:crypto'
import { HttpError } from '../lib/errors'
import { env } from '../env'
import { RuleSchema, normalizeRule, type RuleInput } from './rules'

const ACTION_TYPES: Record<string, RuleInput['rule_type']> = { BUY: 'entry', SELL: 'exit', FILTER: 'filter', TARGET: 'target', STOP_LOSS: 'stop_loss', HOLD: 'exit' }

export async function extractRulesWithPython(pdf: Buffer): Promise<{ rules: RuleInput[]; warnings: string[]; model: string; pageCount: number }> {
  const boundary = `----CatalystCore${randomUUID().replace(/-/g, '')}`
  const start = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="strategy.pdf"\r\nContent-Type: application/pdf\r\n\r\n`)
  const end = Buffer.from(`\r\n--${boundary}--\r\n`)
  let response: Response
  try {
    response = await fetch(`${env().pythonModelUrl}/extract`, {
      method: 'POST',
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
        ...(env().catalystCoreToken ? { 'x-catalyst-token': env().catalystCoreToken! } : {}),
      },
      body: Buffer.concat([start, pdf, end]),
      signal: AbortSignal.timeout(5 * 60_000),
    })
  } catch (err) {
    throw new HttpError(503, 'PYTHON_UNAVAILABLE', `Catalyst Core is unavailable: ${(err as Error).message}`)
  }
  if (!response.ok) throw new HttpError(502, 'PYTHON_EXTRACTION_FAILED', (await response.text()).slice(0, 1500))
  try {
    const raw = await response.json() as { rules: any[]; warnings?: string[]; model: string; pageCount?: number; page_count?: number }
    const rules: RuleInput[] = raw.rules.map(item => normalizeRule(RuleSchema.parse({
      rule_type: ACTION_TYPES[item.action] ?? 'filter', metric: item.metric, period: item.period, operator: item.operator ?? '==', value: item.value,
      value_unit: item.value_unit ?? null, compare_metric: item.compare_metric ?? null, compare_period: item.compare_period ?? null,
      original_text: item.original_text, source_page: item.source_page, confidence: item.confidence, ambiguous: item.ambiguous,
      ambiguity_note: item.ambiguity_note, user_acknowledged: false,
    })))
    return { rules, warnings: raw.warnings ?? [], model: raw.model, pageCount: raw.pageCount ?? raw.page_count ?? 0 }
  } catch (err) {
    throw new HttpError(502, 'PYTHON_BAD_RESPONSE', `Catalyst Core returned invalid rules: ${(err as Error).message}`)
  }
}
