import { useState } from 'react'
import { useApp, type Settings as S } from '../context/AppContext'
import { Busy } from '../components/rules'
import { Alert, Field, NumberField, PageHeader, Section, Segmented, Select, Toggle } from '../components/ui/primitives'
import { useAuth } from '../context/AuthContext'
import { LineChart, Line, ResponsiveContainer } from 'recharts'
import { cn } from '../lib/utils'

const curve = [4, 5, 4.6, 6, 5.7, 7.2, 6.4, 7.6, 8.4, 8].map(v => ({ v }))
/** A small working sample of each theme, drawn with that theme's own tokens. */
function ThemeOption({ theme, on, onPick }: { theme: 'dark' | 'light'; on: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className="group text-left">
      <span data-theme={theme} className={cn('block overflow-hidden rounded-md border bg-bg text-ink', on ? 'outline outline-2 outline-offset-2 outline-brand' : '')} style={{ borderColor: 'rgb(var(--line))' }} aria-hidden>
        <span className="flex h-[104px]"><span className="w-9 shrink-0 bg-side"><span className="mt-6 block h-3 w-[3px] bg-brand" /></span>
          <span className="min-w-0 flex-1 p-3"><span className="flex justify-between"><span className="text-[11px] font-semibold">Equity</span><span className="num !text-[11px] text-up">+10.4%</span></span><span className="mt-1.5 block h-14"><ResponsiveContainer><LineChart data={curve}><Line dataKey="v" stroke="rgb(var(--brand))" strokeWidth={1.5} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></span></span></span>
      </span>
      <span className="mt-2.5 block text-sm font-medium">{theme === 'dark' ? 'Graphite' : 'Ivory'}</span><span className="text-[13px] text-mute">{theme === 'dark' ? 'Dark' : 'Light'}{on ? ', in use' : ''}</span>
    </button>
  )
}

export default function Settings() {
  const { settings, updateSettings, persistSettings, settingsUnavailable, toast } = useApp()
  const { user, resetPassword, signOut } = useAuth()
  const [edits, setEdits] = useState<Partial<S>>({})
  const [busy, setBusy] = useState(false); const [problems, setProblems] = useState<string[]>([])
  const draft: S = { ...settings, ...edits }
  const set = (p: Partial<S>) => { if ('theme' in p || 'animations' in p) updateSettings(p); else setEdits(e => ({ ...e, ...p })) }
  const changed = Object.fromEntries(Object.entries(edits).filter(([k, v]) => settings[k as keyof S] !== v)) as Partial<S>
  const dirty = Object.keys(changed).length > 0
  const save = async () => {
    setBusy(true); setProblems([])
    try {
      const r = await persistSettings(changed)
      setProblems(r.problems)
      setEdits(e => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in r.saved) && !(k === 'email' && r.notes.length))) as Partial<S>)
      if (Object.keys(r.saved).length) toast({ kind: r.problems.length ? 'warning' : 'success', title: r.problems.length ? 'Some settings were saved' : 'Settings saved' })
      r.notes.forEach(n => toast({ kind: 'info', title: 'Check your inbox', body: n }))
    } catch { setProblems(['Your settings could not be saved. Check your connection and try again.']) } finally { setBusy(false) }
  }
  const sendReset = async () => {
    if (!user?.email) return
    setBusy(true)
    const err = await resetPassword(user.email).catch(() => 'The email could not be sent. Try again.')
    setBusy(false)
    toast(err ? { kind: 'error', title: 'Password link not sent', body: err } : { kind: 'info', title: 'Password link requested', body: `Open the link sent to ${user.email} to choose a new password. Until then your password stays the same.` })
  }
  return (
    <div>
      <PageHeader title="Settings" sub="Saved to your account, and used wherever you sign in." />
      {(problems.length > 0 || settingsUnavailable) && <div className="mb-8"><Alert tone={problems.length ? 'down' : 'warn'}>{problems.length ? problems.map(x => <p key={x}>{x}</p>) : 'Your saved settings could not be loaded, so standard values are shown. Changes may not be kept.'}</Alert></div>}

      <Section title="Profile" note="Shown in the sidebar" first>
        <div className="grid max-w-2xl gap-5 sm:grid-cols-2">
          <Field label="Full name"><input className="input" maxLength={120} autoComplete="name" value={draft.name} onChange={e => set({ name: e.target.value })} /></Field>
          <Field label="Role"><input className="input" maxLength={120} value={draft.role} onChange={e => set({ role: e.target.value })} /></Field>
        </div>
      </Section>
      <Section title="Appearance" note="Changes apply at once">
        <div className="grid max-w-2xl grid-cols-2 gap-5">{(['dark', 'light'] as const).map(t => <ThemeOption key={t} theme={t} on={settings.theme === t} onPick={() => set({ theme: t })} />)}</div>
        <div className="mt-7 grid max-w-2xl gap-5 sm:grid-cols-2">
          <Select label="Density" value={draft.density} onChange={v => set({ density: v as S['density'] })} options={['Comfortable', 'Compact']} />
          <Select label="Currency display" value={draft.currency} onChange={v => set({ currency: v as S['currency'] })} options={['INR (₹)', 'USD ($)']} />
        </div>
        <p className="t-note mt-2.5 max-w-2xl">Prices are always shown in the stock’s own currency. Conversion is not available yet, so the currency choice is only saved.</p>
        <div className="mt-3 max-w-2xl"><Toggle checked={draft.animations} onChange={b => set({ animations: b })} label="Animations" sub="Your system’s reduced-motion setting is always followed" /></div>
      </Section>
      <Section title="Test defaults" note="Used when your strategy does not state its own values">
        <div className="grid max-w-2xl grid-cols-2 gap-5 sm:grid-cols-4">
          <Select label="Default exchange" value={draft.exchange} onChange={v => set({ exchange: v as S['exchange'] })} options={['NSE', 'BSE']} />
          <Select label="Default timeframe" value={draft.timeframe} onChange={v => set({ timeframe: v })} options={['Daily', 'Weekly', 'Monthly', 'Quarterly']} />
          <NumberField label="Default target" value={draft.target} onChange={v => set({ target: v })} suffix="%" step={0.5} />
          <NumberField label="Default stop-loss" value={draft.stop} onChange={v => set({ stop: v })} suffix="%" step={0.5} />
        </div>
        <p className="t-note mt-2.5 max-w-2xl">Risk to reward <span className="num text-ink">1 : {(draft.target / (draft.stop || 1)).toFixed(2)}</span>. Only daily prices are available today, so the timeframe is saved but not used yet.</p>
      </Section>
      <Section title="Charts" note="Applies to stock price charts">
        <div className="max-w-2xl">
          <div className="flex items-center justify-between gap-6 border-b border-line pb-3"><span className="text-sm">Default chart type</span><Segmented options={['Area', 'Line'] as const} value={draft.chartType} onChange={v => set({ chartType: v })} /></div>
          <Toggle checked={draft.showGrid} onChange={b => set({ showGrid: b })} label="Show grid lines" /><Toggle checked={draft.showVolume} onChange={b => set({ showVolume: b })} label="Show volume bars" />
        </div>
      </Section>
      <Section title="Notifications" note="Shown under the bell while you use Quantora">
        <div className="max-w-2xl">
          <Toggle checked={draft.notifyExtraction} onChange={b => set({ notifyExtraction: b })} label="Rule extraction complete" /><Toggle checked={draft.notifyBacktests} onChange={b => set({ notifyBacktests: b })} label="Backtest finished" />
          <Toggle checked={draft.notifyReports} onChange={b => set({ notifyReports: b })} label="Report ready" sub="Not sent yet. Reports are still a preview" /><Toggle checked={draft.notifyEmail} onChange={b => set({ notifyEmail: b })} label="Email digest" sub="Not sent yet. Your choice is saved for later" />
        </div>
      </Section>
      <Section title="Security">
        <div className="max-w-2xl space-y-6">
          <div className="sm:max-w-[calc(50%-10px)]"><Field label="Email" hint="Used to sign in. A change may need to be confirmed by email."><input className="input" type="email" autoComplete="email" value={draft.email} onChange={e => set({ email: e.target.value })} /></Field></div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4"><div><p className="text-sm">Password</p><p className="mt-0.5 text-[13px] text-mute">We email you a link to choose a new one.</p></div><button className="btn-ghost btn-sm" disabled={busy} onClick={sendReset}>Change password</button></div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4"><div><p className="text-sm">This session</p><p className="mt-0.5 text-[13px] text-mute">Signed in as {user?.email ?? settings.email}</p></div><button className="btn-ghost btn-sm" onClick={() => signOut()}>Sign out</button></div>
        </div>
      </Section>

      <div className={cn('flex flex-wrap items-center justify-end gap-3 border-t bg-bg py-4', dirty ? 'sticky bottom-0 border-faint/60' : 'border-line')}>
        <p className="mr-auto text-sm text-mute" role="status">{busy ? 'Saving' : dirty ? 'You have unsaved changes' : 'No unsaved changes'}</p>
        <button className="btn-ghost" disabled={!dirty || busy} onClick={() => { setEdits({}); setProblems([]); toast({ kind: 'info', title: 'Changes discarded' }) }}>Discard</button>
        <button className="btn-primary" disabled={!dirty || busy} onClick={save}><Busy on={busy}>Save changes</Busy></button>
      </div>
    </div>
  )
}
