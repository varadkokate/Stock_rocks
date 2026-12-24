import { z } from 'zod'

const first = (...v: (string | undefined)[]) => v.find(x => x && x.trim() !== '')?.trim()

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
}

/** Reads and validates configuration. Never throws for *missing* credentials - features report themselves unavailable instead. */
export function loadEnv(src: NodeJS.ProcessEnv = process.env): Env {
  const schema = z.object({
    PYTHON_EXECUTABLE: z.string().default('python'),
    CATALYST_CORE_URL: z.string().url().default('http://127.0.0.1:8789'),
    CATALYST_CORE_TOKEN: z.string().min(32).optional(),
    STOCK_API_PROVIDER: z.string().default('twelvedata'),
    STOCK_API_BASE_URL: z.string().url().default('https://api.twelvedata.com'),
    STOCK_API_RATE_PER_MIN: z.coerce.number().int().min(1).max(1000).default(8),
    NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
    API_PORT: z.coerce.number().int().default(8787),
  })
  const p = schema.parse({
    PYTHON_EXECUTABLE: src.PYTHON_EXECUTABLE || undefined,
    CATALYST_CORE_URL: src.CATALYST_CORE_URL || undefined,
    CATALYST_CORE_TOKEN: src.CATALYST_CORE_TOKEN || undefined,
    STOCK_API_PROVIDER: src.STOCK_API_PROVIDER || undefined,
    STOCK_API_BASE_URL: src.STOCK_API_BASE_URL || undefined, STOCK_API_RATE_PER_MIN: src.STOCK_API_RATE_PER_MIN || undefined,
    NEXT_PUBLIC_APP_URL: src.NEXT_PUBLIC_APP_URL || undefined, API_PORT: src.API_PORT || undefined,
  })
  if (p.STOCK_API_PROVIDER !== 'twelvedata') throw new Error(`STOCK_API_PROVIDER "${p.STOCK_API_PROVIDER}" is not supported (only "twelvedata").`)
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
  }
}

export function missingEnv(e: Env) {
  const m: Record<'supabase' | 'marketData', string[]> = { supabase: [], marketData: [] }
  if (!e.supabaseUrl) m.supabase.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!e.supabaseAnonKey) m.supabase.push('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (!e.supabaseServiceKey) m.supabase.push('SUPABASE_SERVICE_ROLE_KEY')
  if (!e.stockKey) m.marketData.push('STOCK_API_KEY')
  return m
}

let cached: Env | null = null
export const env = () => (cached ??= loadEnv())
export const resetEnvCache = () => { cached = null }
