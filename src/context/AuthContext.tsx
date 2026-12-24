import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '../lib/supabase'

interface Auth {
  configured: boolean; loading: boolean; session: Session | null; user: User | null; recovery: boolean; notice: string | null
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string, name: string) => Promise<{ error: string | null; needsConfirmation: boolean }>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<string | null>
  updatePassword: (password: string) => Promise<string | null>
}
const Ctx = createContext<Auth>(null as unknown as Auth)
export const useAuth = () => useContext(Ctx)
const origin = () => (import.meta.env.NEXT_PUBLIC_APP_URL || window.location.origin).replace(/\/$/, '')

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(supabaseConfigured)
  const [recovery, setRecovery] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session) }).catch(() => { /* treated as signed out */ }).finally(() => setLoading(false))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => { setSession(s); if (event === 'PASSWORD_RECOVERY') setRecovery(true); if (event === 'SIGNED_OUT') setRecovery(false); if (event === 'SIGNED_IN') setNotice(null); setLoading(false) })
    // The API reports that the session has ended and it could not be renewed.
    const expired = () => { setNotice('Your session has ended. Please sign in again.'); supabase!.auth.signOut({ scope: 'local' }).catch(() => { /* ignore */ }) }
    window.addEventListener('quantora:session-expired', expired)
    return () => { sub.subscription.unsubscribe(); window.removeEventListener('quantora:session-expired', expired) }
  }, [])
  const value: Auth = {
    configured: supabaseConfigured, loading, session, user: session?.user ?? null, recovery, notice,
    signIn: async (email, password) => (await supabase!.auth.signInWithPassword({ email, password })).error?.message ?? null,
    signUp: async (email, password, name) => {
      const { data, error } = await supabase!.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: origin() + '/' } })
      return { error: error?.message ?? null, needsConfirmation: !error && !data.session }
    },
    signOut: async () => { await supabase!.auth.signOut() },
    resetPassword: async email => (await supabase!.auth.resetPasswordForEmail(email, { redirectTo: origin() + '/' })).error?.message ?? null,
    updatePassword: async password => { const { error } = await supabase!.auth.updateUser({ password }); if (!error) setRecovery(false); return error?.message ?? null },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}