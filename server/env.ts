import { z } from 'zod'

const first = (...v: (string | undefined)[]) => v.find(x => x && x.trim() !== '')?.trim()
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/

export interface Env {
  supabaseUrl?: string
  supabaseAnonKey?: string
  supabaseServiceKey?: string
  pythonExecutable: string
  pythonModelUrl: string
  catalystCoreToken?: string
  stockProvider: string
  stockKey?: string
  stockBaseUrl: string
  stockRatePerMin: number
  appUrl: string
  port: number
  trustProxy: number
  production: boolean
}

/** Secrets may only travel over https, except to a service on the same machine. */
const secureUrl = z.string().url().refine(u => { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && LOCAL.test(x.hostname)) }, 'must use https:// (http:// is allowed for localhost only)')

/** Reads and validates configuration. Missing credentials never throw - the feature reports itself unavailable instead. Invalid values do, naming the variable but never its value. */
export function loadEnv(src: NodeJS.ProcessEnv = process.env): Env {
  const schema = z.object({
    PYTHON_EXECUTABLE: z.string().default('python'),
    CATALYST_CORE_URL: secureUrl.default('http://127.0.0.1:8789'),
    CATALYST_CORE_TOKEN: z.string().min(32, 'must be at least 32 characters').optional(),
    STOCK_API_PROVIDER: z.string().default('twelvedata'),
    STOCK_API_BASE_URL: secureUrl.default('https://api.twelvedata.com'),
    STOCK_API_RATE_PER_MIN: z.coerce.number().int().min(1).max(1000).default(8),
    NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(8787),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  })
  const parsed = schema.safeParse({
    PYTHON_EXECUTABLE: src.PYTHON_EXECUTABLE || undefined,
    CATALYST_CORE_URL: src.CATALYST_CORE_URL || undefined,
    CATALYST_CORE_TOKEN: src.CATALYST_CORE_TOKEN || undefined,
    STOCK_API_PROVIDER: src.STOCK_API_PROVIDER || undefined,
    STOCK_API_BASE_URL: src.STOCK_API_BASE_URL || undefined, STOCK_API_RATE_PER_MIN: src.STOCK_API_RATE_PER_MIN || undefined,
    NEXT_PUBLIC_APP_URL: src.NEXT_PUBLIC_APP_URL || undefined, API_PORT: src.PORT || src.API_PORT || undefined, TRUST_PROXY: src.TRUST_PROXY || undefined,
  })
  if (!parsed.success) throw new Error('Invalid configuration: ' + parsed.error.issues.map(i => `${i.path.join('.')} ${i.message}`).join('; '))
  const p = parsed.data
  if (p.STOCK_API_PROVIDER !== 'twelvedata') throw new Error('Invalid configuration: STOCK_API_PROVIDER must be "twelvedata".')
  return {
    supabaseUrl: first(src.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: first(src.NEXT_PUBLIC_SUPABASE_ANON_KEY, src.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    supabaseServiceKey: first(src.SUPABASE_SERVICE_ROLE_KEY, src.SUPABASE_SECRET_KEY),
    pythonExecutable: p.PYTHON_EXECUTABLE,
    pythonModelUrl: p.CATALYST_CORE_URL.replace(/\/$/, ''),
    catalystCoreToken: p.CATALYST_CORE_TOKEN,
    stockProvider: p.STOCK_API_PROVIDER,
    stockKey: first(src.STOCK_API_KEY),
    stockBaseUrl: p.STOCK_API_BASE_URL.replace(/\/$/, ''),
    stockRatePerMin: p.STOCK_API_RATE_PER_MIN,
    appUrl: p.NEXT_PUBLIC_APP_URL.replace(/\/$/, ''),
    port: p.API_PORT,
    trustProxy: p.TRUST_PROXY,
    production: src.NODE_ENV === 'production',
  }
}

export function missingEnv(e: Env) {
  const m: Record<'supabase' | 'marketData' | 'pdfReader', string[]> = { supabase: [], marketData: [], pdfReader: [] }
  if (!e.supabaseUrl) m.supabase.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!e.supabaseAnonKey) m.supabase.push('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (!e.supabaseServiceKey) m.supabase.push('SUPABASE_SERVICE_ROLE_KEY')
  if (!e.stockKey) m.marketData.push('STOCK_API_KEY')
  if (!e.catalystCoreToken) m.pdfReader.push('CATALYST_CORE_TOKEN')
  return m
}

/** Extra checks for a real deployment. The server refuses to start while any of these is open. */
export function productionProblems(e: Env): string[] {
  const p = Object.values(missingEnv(e)).flat().map(v => `${v} is not set`)
  if (LOCAL.test(new URL(e.appUrl).hostname)) p.push('NEXT_PUBLIC_APP_URL still points to localhost')
  if (LOCAL.test(new URL(e.pythonModelUrl).hostname)) p.push('CATALYST_CORE_URL still points to localhost')
  if (e.catalystCoreToken && /replace|example|changeme/i.test(e.catalystCoreToken)) p.push('CATALYST_CORE_TOKEN is still the example value')
  if (e.supabaseServiceKey && e.supabaseServiceKey === e.supabaseAnonKey) p.push('SUPABASE_SERVICE_ROLE_KEY is the public key')
  if (!e.trustProxy) p.push('TRUST_PROXY is not set, so all visitors would share one rate limit (use 1 behind a single hosting proxy)')
  return p
}

let cached: Env | null = null
export const env = () => (cached ??= loadEnv())
export const resetEnvCache = () => { cached = null }
