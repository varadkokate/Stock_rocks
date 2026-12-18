import { useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, LogIn, Mail, UserPlus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Logo } from '../layouts/AppShell'
import { Field } from '../components/ui/primitives'
import { cn } from '../lib/utils'

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none absolute inset-0"><div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-brand/10 blur-[120px]" /><div className="absolute -right-40 top-1/3 h-[420px] w-[420px] rounded-full bg-cyan/[0.07] blur-[120px]" /></div>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="surface gradient-border glass relative w-full max-w-md p-7">
        <div className="mb-6 flex justify-center"><Logo /></div>{children}
      </motion.div>
    </div>
  )
}

export function SetupRequired() {
  return (
    <Frame>
      <div className="flex items-start gap-3 rounded-lg border border-warn/30 bg-warn/10 p-4 text-sm"><AlertTriangle className="mt-0.5 shrink-0 text-warn" size={18} />
        <div><b>Supabase is not configured.</b><p className="mt-1 text-mute">Add <code className="num">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="num">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code className="num">.env.local</code>, then restart <code className="num">npm run dev</code>. See README for the full setup.</p></div></div>
    </Frame>
  )
}

export function AuthPage() {
  const { signIn, signUp, resetPassword } = useAuth()
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('')
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [info, setInfo] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setInfo(null); setBusy(true)
    try {
      if (mode === 'in') { const m = await signIn(email.trim(), password); if (m) setErr(m) }
      else if (mode === 'up') {
        if (password.length < 8) { setErr('Password must be at least 8 characters.'); return }
        const r = await signUp(email.trim(), password, name.trim()); if (r.error) setErr(r.error); else if (r.needsConfirmation) setInfo('Check your inbox to confirm your email, then sign in.')
      } else { const m = await resetPassword(email.trim()); if (m) setErr(m); else setInfo('If an account exists for that email, a reset link has been sent.') }
    } finally { setBusy(false) }
  }
  return (
    <Frame>
      <h1 className="text-center text-xl font-extrabold">{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Reset your password'}</h1>
      <p className="mt-1 text-center text-sm text-mute">{mode === 'reset' ? "We'll email you a reset link." : 'Upload strategies, analyze stocks, run backtests.'}</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === 'up' && <Field label="Full name"><input className="input" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></Field>}
        <Field label="Email"><input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></Field>
        {mode !== 'reset' && <Field label="Password"><input className="input" type="password" required minLength={mode === 'up' ? 8 : 1} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></Field>}
        {err && <div role="alert" className="flex items-center gap-2 rounded-lg border border-down/30 bg-down/10 p-3 text-sm text-down"><AlertTriangle size={15} />{err}</div>}
        {info && <div className="flex items-center gap-2 rounded-lg border border-up/30 bg-up/10 p-3 text-sm text-up"><CheckCircle2 size={15} />{info}</div>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : mode === 'in' ? <LogIn size={16} /> : mode === 'up' ? <UserPlus size={16} /> : <Mail size={16} />}{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
      </form>
      <div className="mt-5 flex justify-between text-xs font-semibold">
        {mode === 'in' ? <><button className="text-brand" onClick={() => { setMode('up'); setErr(null); setInfo(null) }}>Create account</button><button className="text-mute hover:text-ink" onClick={() => { setMode('reset'); setErr(null); setInfo(null) }}>Forgot password?</button></> : <button className={cn('text-brand')} onClick={() => { setMode('in'); setErr(null); setInfo(null) }}>← Back to sign in</button>}
      </div>
    </Frame>
  )
}

export function ResetPassword() {
  const { updatePassword, signOut } = useAuth()
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null)
    if (pw.length < 8) return setErr('Password must be at least 8 characters.')
    if (pw !== pw2) return setErr('Passwords do not match.')
    setBusy(true); const m = await updatePassword(pw); setBusy(false); if (m) setErr(m)
  }
  return (
    <Frame>
      <h1 className="text-center text-xl font-extrabold">Choose a new password</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="New password"><input className="input" type="password" required value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><input className="input" type="password" required value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" /></Field>
        {err && <div role="alert" className="rounded-lg border border-down/30 bg-down/10 p-3 text-sm text-down">{err}</div>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}Update password</button>
        <button type="button" className="w-full text-xs font-semibold text-mute hover:text-ink" onClick={() => signOut()}>Cancel</button>
      </form>
    </Frame>
  )
}