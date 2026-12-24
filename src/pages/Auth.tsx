import { useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Logo } from '../components/Logo'
import { Alert, Field } from '../components/ui/primitives'

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(480px,42%)]">
      <aside className="hidden flex-col justify-between bg-side p-12 lg:flex">
        <Logo />
        <div className="max-w-[30rem]">
          <p className="text-[34px] font-semibold leading-[1.15] tracking-[-0.028em]">Test your trading rules on past prices before you trust them.</p>
          <ol className="mt-10">{['Upload the PDF that describes your strategy', 'Check every rule against the original wording', 'Run it on daily prices and read the result'].map((t, i) => <li key={t} className="flex gap-5 border-t border-line py-3.5 text-[15px] text-mute"><span className="num text-brand">{i + 1}</span>{t}</li>)}</ol>
        </div>
        <p className="text-[13px] text-mute">Historical simulation only. Not investment advice.</p>
      </aside>
      <main className="flex items-center justify-center px-5 py-12"><div className="w-full max-w-[360px]"><div className="mb-10 lg:hidden"><Logo /></div>{children}</div></main>
    </div>
  )
}

export function SetupRequired() {
  return (
    <Frame>
      <h1 className="t-page">Supabase is not configured</h1>
      <p className="mt-3 text-sm leading-relaxed text-mute">Add <code className="num text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="num text-ink">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code className="num text-ink">.env.local</code>, then restart <code className="num text-ink">npm run dev</code>. The README has the full setup.</p>
    </Frame>
  )
}

export function AuthPage() {
  const { signIn, signUp, resetPassword, notice } = useAuth()
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('')
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [info, setInfo] = useState<string | null>(notice)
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
      <h1 className="t-page">{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Reset your password'}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-mute">{mode === 'reset' ? 'We will email you a link to choose a new one.' : mode === 'up' ? 'Your strategies stay private to your account.' : 'Continue to your strategies.'}</p>
      <form onSubmit={submit} className="mt-8 space-y-5">
        {mode === 'up' && <Field label="Full name"><input className="input" required value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></Field>}
        <Field label="Email"><input className="input" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></Field>
        {mode !== 'reset' && <Field label="Password"><input className="input" type="password" required minLength={mode === 'up' ? 8 : 1} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></Field>}
        {err && <Alert>{err}</Alert>}
        {info && <Alert tone="up">{info}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />}{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
      </form>
      <div className="mt-6 flex justify-between">
        {mode === 'in' ? <><button className="btn-text" onClick={() => { setMode('up'); setErr(null); setInfo(null) }}>Create account</button><button className="btn-text !text-mute" onClick={() => { setMode('reset'); setErr(null); setInfo(null) }}>Forgot password?</button></> : <button className="btn-text" onClick={() => { setMode('in'); setErr(null); setInfo(null) }}>Back to sign in</button>}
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
      <h1 className="t-page">Choose a new password</h1>
      <form onSubmit={submit} className="mt-8 space-y-5">
        <Field label="New password"><input className="input" type="password" required value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><input className="input" type="password" required value={pw2} onChange={e => setPw2(e.target.value)} autoComplete="new-password" /></Field>
        {err && <Alert>{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />}Update password</button>
        <button type="button" className="btn-text !text-mute" onClick={() => signOut()}>Cancel</button>
      </form>
    </Frame>
  )
}