type Level = 'info' | 'warn' | 'error'
const SECRET_KEY = /token|secret|password|authorization|cookie|api_?key|email/i
const SECRET_VALUE = /(eyJ[\w-]{10,}\.[\w-]+\.[\w-]+|sb_(?:secret|publishable)_[\w-]+|(?:apikey|api_key|token|password)=[^&\s"]+|Bearer\s+\S+)/gi

export function redact(v: unknown, key = ''): unknown {
  if (SECRET_KEY.test(key)) return '[redacted]'
  if (typeof v === 'string') return v.replace(SECRET_VALUE, '[redacted]').slice(0, 500)
  if (Array.isArray(v)) return v.slice(0, 20).map(x => redact(x))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 30).map(([k, x]) => [k, redact(x, k)]))
  return v
}

/** One JSON line per event, with anything that looks like a credential removed. */
export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) return
  const line = JSON.stringify({ time: new Date().toISOString(), level, service: 'api', event, ...(redact(fields) as object) })
  if (level === 'error') console.error(line); else console.log(line)
}
