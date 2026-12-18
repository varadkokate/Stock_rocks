import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env, missingEnv } from '../env'
import { notConfigured } from './errors'

let admin: SupabaseClient | null = null

/** Service-role client. SERVER ONLY. Bypasses RLS - use solely for shared reference data (stocks, stock_prices) and storage housekeeping. */
export function adminClient(): SupabaseClient {
  const e = env()
  if (!e.supabaseUrl || !e.supabaseServiceKey) throw notConfigured('Supabase', missingEnv(e).supabase)
  return (admin ??= createClient(e.supabaseUrl, e.supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } }))
}

/** Client acting AS the signed-in user (anon key + user's JWT), so Row Level Security applies to every query. */
export function userClient(accessToken: string): SupabaseClient {
  const e = env()
  if (!e.supabaseUrl || !e.supabaseAnonKey) throw notConfigured('Supabase', missingEnv(e).supabase)
  return createClient(e.supabaseUrl, e.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
}

export function anonClient(): SupabaseClient {
  const e = env()
  if (!e.supabaseUrl || !e.supabaseAnonKey) throw notConfigured('Supabase', missingEnv(e).supabase)
  return createClient(e.supabaseUrl, e.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } })
}