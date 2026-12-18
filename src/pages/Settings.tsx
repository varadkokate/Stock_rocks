import { useState, type ReactNode } from 'react'
import { Bell, BarChart3, Moon, Palette, RotateCcw, Save, SlidersHorizontal, Sun, Target, User } from 'lucide-react'
import { useApp, type Settings as S } from '../context/AppContext'
import { Card, Field, NumberField, PageHeader, Segmented, Select, Toggle } from '../components/ui/primitives'
import { cn } from '../lib/utils'

const Section = ({ icon, title, sub, children }: { icon: ReactNode; title: string; sub: string; children: ReactNode }) => (
  <Card><div className="mb-4 flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/15 text-brand">{icon}</div><div><h3 className="font-bold">{title}</h3><p className="text-xs text-mute">{sub}</p></div></div>{children}</Card>
)

export default function Settings() {
  const { settings, updateSettings, toast } = useApp()
  const [draft, setDraft] = useState<S>(settings)
  const set = (p: Partial<S>) => { setDraft(d => ({ ...d, ...p })); if ('theme' in p || 'animations' in p) updateSettings(p) }
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings)
  return (
    <div>
      <PageHeader title="Settings" sub="Preferences are stored in local frontend state for this demo session." actions={<><button className="btn-ghost" disabled={!dirty} onClick={() => { setDraft(settings); toast({ kind: 'info', title: 'Changes discarded' }) }}><RotateCcw size={15} />Discard</button><button className="btn-primary" disabled={!dirty} onClick={() => { updateSettings(draft); toast({ kind: 'success', title: 'Settings saved' }) }}><Save size={15} />Save changes</button></>} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Section icon={<User size={18} />} title="User profile" sub="Shown in the sidebar and reports">
          <div className="mb-4 flex items-center gap-4"><div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-brand to-cyan text-xl font-bold text-white">{draft.name.split(' ').map(x => x[0]).join('').slice(0, 2)}</div><button className="btn-ghost !text-xs" onClick={() => toast({ kind: 'info', title: 'Avatar upload comes with accounts in Part 2' })}>Change photo</button></div>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Full name"><input className="input" value={draft.name} onChange={e => set({ name: e.target.value })} /></Field><Field label="Role"><input className="input" value={draft.role} onChange={e => set({ role: e.target.value })} /></Field><div className="sm:col-span-2"><Field label="Email"><input className="input" type="email" value={draft.email} onChange={e => set({ email: e.target.value })} /></Field></div></div>
        </Section>
        <Section icon={<Palette size={18} />} title="Theme & display" sub="Applies instantly">
          <label className="label">Theme</label>
          <div className="mb-4 grid grid-cols-2 gap-3">{(['dark', 'light'] as const).map(t => <button key={t} onClick={() => set({ theme: t })} className={cn('flex items-center gap-3 rounded-xl border p-3.5 text-left transition', draft.theme === t ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/40')}>{t === 'dark' ? <Moon size={18} /> : <Sun size={18} />}<div><div className="text-sm font-bold capitalize">{t}</div><div className="text-xs text-mute">{t === 'dark' ? 'Easy on the eyes' : 'High daylight contrast'}</div></div></button>)}</div>
          <div className="grid gap-4 sm:grid-cols-2"><Select label="Density" value={draft.density} onChange={v => set({ density: v as S['density'] })} options={['Comfortable', 'Compact']} /><Select label="Currency display" value={draft.currency} onChange={v => set({ currency: v as S['currency'] })} options={['INR (₹)', 'USD ($)']} /></div>
          <Toggle checked={draft.animations} onChange={b => set({ animations: b })} label="Animations & particles" sub="Turn off for a calmer interface (also follows your OS reduced-motion setting)" />
        </Section>
        <Section icon={<SlidersHorizontal size={18} />} title="Analysis defaults" sub="Used to pre-fill analysis and backtest forms">
          <div className="grid gap-4 sm:grid-cols-2"><Select label="Default exchange" value={draft.exchange} onChange={v => set({ exchange: v as S['exchange'] })} options={['NSE', 'BSE']} /><Select label="Default timeframe" value={draft.timeframe} onChange={v => set({ timeframe: v })} options={['Daily', 'Weekly', 'Monthly', 'Quarterly']} /><NumberField label="Default target" value={draft.target} onChange={v => set({ target: v })} suffix="%" step={0.5} /><NumberField label="Default stop-loss" value={draft.stop} onChange={v => set({ stop: v })} suffix="%" step={0.5} /></div>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-mute"><Target size={12} />Implied risk/reward 1 : <b className="num text-ink">{(draft.target / (draft.stop || 1)).toFixed(2)}</b></p>
        </Section>
        <Section icon={<BarChart3 size={18} />} title="Chart preferences" sub="Affects price charts across the app">
          <label className="label">Default chart type</label><Segmented options={['Area', 'Line'] as const} value={draft.chartType} onChange={v => set({ chartType: v })} />
          <div className="mt-3 divide-y divide-line"><Toggle checked={draft.showGrid} onChange={b => set({ showGrid: b })} label="Show grid lines" /><Toggle checked={draft.showVolume} onChange={b => set({ showVolume: b })} label="Show volume bars" sub="On stock price charts" /></div>
        </Section>
        <div className="xl:col-span-2">
          <Section icon={<Bell size={18} />} title="Notifications" sub="Choose what you want to hear about">
            <div className="grid gap-x-10 divide-y divide-line md:grid-cols-2 md:divide-y-0">
              <div className="divide-y divide-line"><Toggle checked={draft.notifyExtraction} onChange={b => set({ notifyExtraction: b })} label="Rule extraction complete" sub="When a PDF finishes processing" /><Toggle checked={draft.notifyBacktests} onChange={b => set({ notifyBacktests: b })} label="Backtest finished" sub="When a long run completes" /></div>
              <div className="divide-y divide-line"><Toggle checked={draft.notifyReports} onChange={b => set({ notifyReports: b })} label="Report ready" sub="New report generated" /><Toggle checked={draft.notifyEmail} onChange={b => set({ notifyEmail: b })} label="Email digest" sub="Weekly summary of activity" /></div>
            </div>
          </Section>
        </div>
      </div>
    </div>
  )
}
