import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env, missingEnv } from '../env'
import { notConfigured } from './errors'

let admin: SupabaseClient | null = null
let anon: SupabaseClient | null = null
const auth = { persistSession: false, autoRefreshToken: false }
/** Every Supabase call gives up after 20 seconds instead of holding the request open. */
const timed: typeof fetch = (input, init) => fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000) })

/** Service-role client. SERVER ONLY. Bypasses RLS - use solely for shared reference data (stocks, stock_prices) and the server-only extraction functions, always with the verified user id. */
export function adminClient(): SupabaseClient {
  const e = env()
  if (!e.supabaseUrl || !e.supabaseServiceKey) throw notConfigured('Supabase', missingEnv(e).supabase)
  return (admin ??= createClient(e.supabaseUrl, e.supabaseServiceKey, { auth, global: { fetch: timed } }))
}

/** Client acting AS the signed-in user (anon key + user's JWT), so Row Level Security applies to every query. */
export function userClient(accessToken: string): SupabaseClient {
  const e = env()
  if (!e.supabaseUrl || !e.supabaseAnonKey) throw notConfigured('Supabase', missingEnv(e).supabase)
  return createClient(e.supabaseUrl, e.supabaseAnonKey, { auth, global: { fetch: timed, headers: { Authorization: `Bearer ${accessToken}` } } })
}

export function anonClient(): SupabaseClient {
  const e = env()
  if (!e.supabaseUrl || !e.supabaseAnonKey) throw notConfigured('Supabase', missingEnv(e).supabase)
  return (anon ??= createClient(e.supabaseUrl, e.supabaseAnonKey, { auth, global: { fetch: timed } }))
}
