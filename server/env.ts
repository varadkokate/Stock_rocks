import { z } from 'zod'

const first = (...v: (string | undefined)[]) => v.find(x => x && x.trim() !== '')?.trim()

export interface Env {
  supabaseUrl?: string
  supabaseAnonKey?: string
  supabaseServiceKey?: string
  aiProvider: 'openai' | 'groq'
  aiBaseUrl?: string
  openaiKey?: string
  openaiModel: string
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
    AI_PROVIDER: z.enum(['openai', 'groq']).optional(),
    OPENAI_MODEL: z.string().default('gpt-4.1'),
    GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),
    STOCK_API_PROVIDER: z.string().default('twelvedata'),
    STOCK_API_BASE_URL: z.string().url().default('https://api.twelvedata.com'),
    STOCK_API_RATE_PER_MIN: z.coerce.number().int().min(1).max(1000).default(8),
    NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
    API_PORT: z.coerce.number().int().default(8787),
  })
  const p = schema.parse({
    AI_PROVIDER: src.AI_PROVIDER || undefined,
    OPENAI_MODEL: src.OPENAI_MODEL || undefined, STOCK_API_PROVIDER: src.STOCK_API_PROVIDER || undefined,
    GROQ_MODEL: src.GROQ_MODEL || undefined,
    STOCK_API_BASE_URL: src.STOCK_API_BASE_URL || undefined, STOCK_API_RATE_PER_MIN: src.STOCK_API_RATE_PER_MIN || undefined,
    NEXT_PUBLIC_APP_URL: src.NEXT_PUBLIC_APP_URL || undefined, API_PORT: src.API_PORT || undefined,
  })
  if (p.STOCK_API_PROVIDER !== 'twelvedata') throw new Error(`STOCK_API_PROVIDER "${p.STOCK_API_PROVIDER}" is not supported (only "twelvedata").`)
  const aiProvider = p.AI_PROVIDER ?? (first(src.GROQ_API_KEY) ? 'groq' : 'openai')
  return {
    supabaseUrl: first(src.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: first(src.NEXT_PUBLIC_SUPABASE_ANON_KEY, src.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    supabaseServiceKey: first(src.SUPABASE_SERVICE_ROLE_KEY, src.SUPABASE_SECRET_KEY),
    aiProvider,
    aiBaseUrl: aiProvider === 'groq' ? 'https://api.groq.com/openai/v1' : undefined,
    openaiKey: first(aiProvider === 'groq' ? src.GROQ_API_KEY : src.OPENAI_API_KEY),
    openaiModel: aiProvider === 'groq' ? p.GROQ_MODEL : p.OPENAI_MODEL,
    stockProvider: p.STOCK_API_PROVIDER,
    stockKey: first(src.STOCK_API_KEY),
    stockBaseUrl: p.STOCK_API_BASE_URL.replace(/\/$/, ''),
    stockRatePerMin: p.STOCK_API_RATE_PER_MIN,
    appUrl: p.NEXT_PUBLIC_APP_URL.replace(/\/$/, ''),
    port: p.API_PORT,
  }
}

export function missingEnv(e: Env) {
  const m: Record<'supabase' | 'openai' | 'marketData', string[]> = { supabase: [], openai: [], marketData: [] }
  if (!e.supabaseUrl) m.supabase.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!e.supabaseAnonKey) m.supabase.push('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (!e.supabaseServiceKey) m.supabase.push('SUPABASE_SERVICE_ROLE_KEY')
  if (!e.openaiKey) m.openai.push(e.aiProvider === 'groq' ? 'GROQ_API_KEY' : 'OPENAI_API_KEY')
  if (!e.stockKey) m.marketData.push('STOCK_API_KEY')
  return m
}

let cached: Env | null = null
export const env = () => (cached ??= loadEnv())
export const resetEnvCache = () => { cached = null }
