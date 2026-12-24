import { useState, type ReactNode } from 'react'
import { AlertTriangle, Bell, BarChart3, KeyRound, Loader2, Moon, Palette, RotateCcw, Save, SlidersHorizontal, Sun, Target, User } from 'lucide-react'
import { useApp, type Settings as S } from '../context/AppContext'
import { Card, Field, NumberField, PageHeader, Segmented, Select, Toggle } from '../components/ui/primitives'
import { useAuth } from '../context/AuthContext'
import { cn } from '../lib/utils'

const Section = ({ icon, title, sub, children }: { icon: ReactNode; title: string; sub: string; children: ReactNode }) => (
  <Card><div className="mb-4 flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/15 text-brand">{icon}</div><div><h3 className="font-semibold">{title}</h3><p className="text-xs text-mute">{sub}</p></div></div>{children}</Card>
)

export default function Settings() {
  const { settings, updateSettings, persistSettings, settingsUnavailable, toast } = useApp()
  const { user, resetPassword } = useAuth()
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
      <PageHeader title="Settings" sub="Saved to your account and used wherever you sign in." actions={<><button className="btn-ghost" disabled={!dirty || busy} onClick={() => { setEdits({}); setProblems([]); toast({ kind: 'info', title: 'Changes discarded' }) }}><RotateCcw size={15} />Discard</button><button className="btn-primary" disabled={!dirty || busy} onClick={save}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Save changes</button></>} />
      {(problems.length > 0 || settingsUnavailable) && <div role="alert" className="mb-6 flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 p-3.5 text-sm text-warn"><AlertTriangle size={16} className="mt-0.5 shrink-0" /><div>{problems.length ? problems.map(x => <p key={x}>{x}</p>) : 'Your saved settings could not be loaded, so standard values are shown. Changes may not be kept.'}</div></div>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Section icon={<User size={18} />} title="User profile" sub="Shown in the sidebar and reports">
          <div className="mb-4 flex items-center gap-4"><div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-xl font-semibold text-white">{draft.name.trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase() || '?'}</div><div className="flex flex-wrap gap-2"><button className="btn-ghost !text-xs" disabled title="Profile photos are not available yet">Change photo</button><button className="btn-ghost !text-xs" disabled={busy} onClick={sendReset}><KeyRound size={13} />Change password</button></div></div>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Full name"><input className="input" maxLength={120} autoComplete="name" value={draft.name} onChange={e => set({ name: e.target.value })} /></Field><Field label="Role"><input className="input" maxLength={120} value={draft.role} onChange={e => set({ role: e.target.value })} /></Field><div className="sm:col-span-2"><Field label="Email" hint="Used to sign in. A change may need to be confirmed by email."><input className="input" type="email" value={draft.email} onChange={e => set({ email: e.target.value })} /></Field></div></div>
        </Section>
        <Section icon={<Palette size={18} />} title="Theme & display" sub="Applies instantly">
          <label className="label">Theme</label>
          <div className="mb-4 grid grid-cols-2 gap-3">{(['dark', 'light'] as const).map(t => <button key={t} onClick={() => set({ theme: t })} className={cn('flex items-center gap-3 rounded-xl border p-3.5 text-left transition', draft.theme === t ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/40')}>{t === 'dark' ? <Moon size={18} /> : <Sun size={18} />}<div><div className="text-sm font-semibold capitalize">{t}</div><div className="text-xs text-mute">{t === 'dark' ? 'Easy on the eyes' : 'High daylight contrast'}</div></div></button>)}</div>
          <div className="grid gap-4 sm:grid-cols-2"><Select label="Density" value={draft.density} onChange={v => set({ density: v as S['density'] })} options={['Comfortable', 'Compact']} /><Select label="Currency display" value={draft.currency} onChange={v => set({ currency: v as S['currency'] })} options={['INR (₹)', 'USD ($)']} /></div>
          <p className="mb-1 mt-2 text-xs text-mute">Prices are always shown in the stock’s own currency. Conversion is not available yet, so the currency choice is only saved.</p>
          <Toggle checked={draft.animations} onChange={b => set({ animations: b })} label="Animations & particles" sub="Turn off for a calmer interface (also follows your OS reduced-motion setting)" />
        </Section>
        <Section icon={<SlidersHorizontal size={18} />} title="Analysis defaults" sub="Used when your strategy does not state its own values">
          <div className="grid gap-4 sm:grid-cols-2"><Select label="Default exchange" value={draft.exchange} onChange={v => set({ exchange: v as S['exchange'] })} options={['NSE', 'BSE']} /><Select label="Default timeframe" value={draft.timeframe} onChange={v => set({ timeframe: v })} options={['Daily', 'Weekly', 'Monthly', 'Quarterly']} /><NumberField label="Default target" value={draft.target} onChange={v => set({ target: v })} suffix="%" step={0.5} /><NumberField label="Default stop-loss" value={draft.stop} onChange={v => set({ stop: v })} suffix="%" step={0.5} /></div>
          <p className="mt-3 text-xs text-mute">Only daily prices are available today, so the timeframe is saved but not used yet.</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-mute"><Target size={12} />Implied risk/reward 1 : <b className="num text-ink">{(draft.target / (draft.stop || 1)).toFixed(2)}</b></p>
        </Section>
        <Section icon={<BarChart3 size={18} />} title="Chart preferences" sub="Affects price charts across the app">
          <label className="label">Default chart type</label><Segmented options={['Area', 'Line'] as const} value={draft.chartType} onChange={v => set({ chartType: v })} />
          <div className="mt-3 divide-y divide-line"><Toggle checked={draft.showGrid} onChange={b => set({ showGrid: b })} label="Show grid lines" /><Toggle checked={draft.showVolume} onChange={b => set({ showVolume: b })} label="Show volume bars" sub="On stock price charts" /></div>
        </Section>
        <div className="xl:col-span-2">
          <Section icon={<Bell size={18} />} title="Notifications" sub="Shown under the bell while you use Quantora">
            <div className="grid gap-x-10 divide-y divide-line md:grid-cols-2 md:divide-y-0">
              <div className="divide-y divide-line"><Toggle checked={draft.notifyExtraction} onChange={b => set({ notifyExtraction: b })} label="Rule extraction complete" sub="When a PDF finishes processing" /><Toggle checked={draft.notifyBacktests} onChange={b => set({ notifyBacktests: b })} label="Backtest finished" sub="When a long run completes" /></div>
              <div className="divide-y divide-line"><Toggle checked={draft.notifyReports} onChange={b => set({ notifyReports: b })} label="Report ready" sub="Not sent yet. Reports are still a preview" /><Toggle checked={draft.notifyEmail} onChange={b => set({ notifyEmail: b })} label="Email digest" sub="Not sent yet. Your choice is saved for later" /></div>
            </div>
          </Section>
        </div>
      </div>
    </div>
  )
}
