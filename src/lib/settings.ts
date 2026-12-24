import { supabase } from './supabase'

export interface Settings {
  name: string; email: string; role: string
  density: 'Comfortable' | 'Compact'; currency: 'INR (₹)' | 'USD ($)'; animations: boolean
  exchange: 'NSE' | 'BSE'; timeframe: string; target: number; stop: number
  chartType: 'Area' | 'Line'; showGrid: boolean; showVolume: boolean
  notifyReports: boolean; notifyBacktests: boolean; notifyExtraction: boolean; notifyEmail: boolean
  theme: 'dark' | 'light'
}
export const defaultSettings: Settings = {
  name: '', email: '', role: '',
  density: 'Comfortable', currency: 'INR (₹)', animations: true,
  exchange: 'NSE', timeframe: 'Daily', target: 8, stop: 4,
  chartType: 'Area', showGrid: true, showVolume: false,
  notifyReports: true, notifyBacktests: true, notifyExtraction: true, notifyEmail: false,
  theme: 'dark',
}
/** Settings field -> column in the user_settings table. Name and job title live in profiles; the email belongs to the sign-in account. */
const COLUMN = {
  theme: 'theme', density: 'density', currency: 'currency', animations: 'animations', exchange: 'exchange', timeframe: 'timeframe', target: 'target_pct', stop: 'stop_pct',
  chartType: 'chart_type', showGrid: 'show_grid', showVolume: 'show_volume', notifyReports: 'notify_reports', notifyBacktests: 'notify_backtests', notifyExtraction: 'notify_extraction', notifyEmail: 'notify_email',
} as const
type Pref = keyof typeof COLUMN
const PREFS = Object.keys(COLUMN) as Pref[]

export function fromRow(row: Record<string, unknown>): Partial<Settings> {
  const out: Record<string, unknown> = {}
  for (const k of PREFS) { const v = row[COLUMN[k]]; if (v !== null && v !== undefined) out[k] = typeof defaultSettings[k] === 'number' ? Number(v) : v }
  return out as Partial<Settings>
}
export function toRow(p: Partial<Settings>) {
  const out: Record<string, unknown> = {}
  for (const k of PREFS) if (p[k] !== undefined) out[COLUMN[k]] = p[k]
  return out
}
export function invalidSettings(p: Partial<Settings>): string | null {
  if (p.name !== undefined && (!p.name.trim() || p.name.length > 120)) return 'Enter a name of up to 120 characters.'
  if (p.role !== undefined && p.role.length > 120) return 'The role can be up to 120 characters.'
  if (p.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) return 'Enter a valid email address.'
  if (p.target !== undefined && !(p.target > 0 && p.target <= 1000)) return 'The default target must be between 0% and 1000%.'
  if (p.stop !== undefined && !(p.stop > 0 && p.stop < 100)) return 'The default stop-loss must be between 0% and 100%.'
  return null
}

export async function loadSettings(userId: string): Promise<{ values: Partial<Settings>; failed: boolean }> {
  if (!supabase) return { values: {}, failed: true }
  const [prefs, profile] = await Promise.all([supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(), supabase.from('profiles').select('full_name,role').eq('id', userId).maybeSingle()])
  const values = prefs.data ? fromRow(prefs.data) : {}
  if (profile.data?.full_name) values.name = profile.data.full_name
  if (profile.data?.role) values.role = profile.data.role
  return { values, failed: Boolean(prefs.error || profile.error) }
}

export interface SaveResult { saved: Partial<Settings>; problems: string[]; notes: string[] }

/** Saves only what changed and reports each part separately, so the page never claims more than actually happened. */
export async function saveSettings(userId: string, p: Partial<Settings>): Promise<SaveResult> {
  const r: SaveResult = { saved: {}, problems: [], notes: [] }
  const bad = invalidSettings(p)
  if (bad) { r.problems.push(bad); return r }
  if (!supabase) { r.problems.push('Settings cannot be saved because the site is not connected to its database.'); return r }
  const prefs = toRow(p)
  if (Object.keys(prefs).length) {
    const { error } = await supabase.from('user_settings').upsert({ user_id: userId, ...prefs }, { onConflict: 'user_id' })
    if (error) r.problems.push('Your preferences could not be saved. They will be lost when you reload the page.')
    else for (const k of PREFS) if (p[k] !== undefined) (r.saved as Record<string, unknown>)[k] = p[k]
  }
  if (p.name !== undefined || p.role !== undefined) {
    const { data, error } = await supabase.from('profiles').update({ ...(p.name !== undefined && { full_name: p.name.trim() }), ...(p.role !== undefined && { role: p.role.trim() }) }).eq('id', userId).select('full_name,role')
    if (error || !data?.length) r.problems.push('Your name and role could not be saved.')
    else { if (p.name !== undefined) r.saved.name = p.name.trim(); if (p.role !== undefined) r.saved.role = p.role.trim() }
  }
  if (p.email !== undefined) {
    const email = p.email.trim()
    const { data, error } = await supabase.auth.updateUser({ email })
    if (error) r.problems.push(`Your email was not changed: ${error.message}`)
    else if (data.user?.email?.toLowerCase() === email.toLowerCase()) r.saved.email = email
    else r.notes.push(`We sent a confirmation link to ${email}. Your email changes once you open it.`)
  }
  return r
}
