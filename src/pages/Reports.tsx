import { useState } from 'react'
import { motion } from 'framer-motion'
import { BarChart3, Check, Copy, Download, FileSpreadsheet, FileText, Share2, Eye, CalendarRange, TrendingUp, GitCompare, FlaskConical, Receipt, Loader2 } from 'lucide-react'
import { Area, AreaChart, ResponsiveContainer } from 'recharts'
import { useApp } from '../context/AppContext'
import { getStrategy, reportsMock } from '../data/mock'
import { Badge, Card, DemoTag, PageHeader, Select } from '../components/ui/primitives'
import { Modal } from '../components/ui/overlays'
import { fmtDate, rng, hash } from '../lib/utils'

const icons: Record<string, JSX.Element> = { 'Stock Analysis Report': <BarChart3 size={18} />, 'Strategy Performance Report': <TrendingUp size={18} />, 'Historical Backtesting Report': <FlaskConical size={18} />, 'Individual Trade Report': <Receipt size={18} />, 'Strategy Comparison Report': <GitCompare size={18} /> }
const kinds = ['All', ...Object.keys(icons)]

function Spark({ id }: { id: string }) {
  const r = rng(hash(id)); let v = 0
  const d = Array.from({ length: 24 }, (_, i) => ({ i, v: (v += (r() - 0.35) * 10) }))
  return <div className="h-12"><ResponsiveContainer><AreaChart data={d}><defs><linearGradient id={'s' + id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgb(var(--brand))" stopOpacity={0.22} /><stop offset="100%" stopColor="rgb(var(--brand))" stopOpacity={0} /></linearGradient></defs><Area dataKey="v" stroke="rgb(var(--brand))" strokeWidth={1.8} fill={`url(#s${id})`} isAnimationActive={false} /></AreaChart></ResponsiveContainer></div>
}

export default function Reports() {
  const { toast } = useApp()
  const [kind, setKind] = useState('All')
  const [view, setView] = useState<(typeof reportsMock)[number] | null>(null)
  const [share, setShare] = useState<(typeof reportsMock)[number] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const list = reportsMock.filter(r => kind === 'All' || r.kind === kind)

  const pdf = (id: string, name: string) => { setBusy(id); setTimeout(() => { setBusy(null); toast({ kind: 'info', title: 'PDF export is simulated', body: `${name} — real PDF generation arrives in Part 2.` }) }, 900) }
  const csv = (r: (typeof reportsMock)[number]) => {
    const rows = [['Metric', 'Value'], ...r.metrics, ['Report', r.kind], ['Stock', r.stock], ['Strategy', getStrategy(r.strategy).name], ['Period', r.period], ['Note', 'SIMULATED DEMO DATA']]
    const blob = new Blob([rows.map(x => x.map(c => `"${c}"`).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${r.id}-demo.csv`; a.click(); URL.revokeObjectURL(a.href)
    toast({ kind: 'success', title: 'Sample CSV exported', body: 'Contains demo data only.' })
  }

  return (
    <div>
      <PageHeader title="Reports" sub="Generated report previews. Viewing, PDF, CSV and sharing are frontend simulations in this part." actions={<><DemoTag label="SAMPLE REPORTS" /><Select value={kind} onChange={setKind} options={kinds} className="w-64" /></>} />
      <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {list.map((r, i) => (
          <motion.div key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="surface flex flex-col p-5 transition hover:border-brand/40">
            <div className="flex items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand">{icons[r.kind]}</div>
              <div className="min-w-0 flex-1"><h3 className="font-semibold leading-tight">{r.kind}</h3><div className="mt-1 text-xs text-mute">Generated {fmtDate(r.date)}</div></div></div>
            <div className="mt-4 flex flex-wrap gap-2"><Badge tone="brand">{r.stock}</Badge><Badge>{getStrategy(r.strategy).name}</Badge><Badge tone="cyan"><CalendarRange size={11} />{r.period}</Badge></div>
            <div className="mt-3"><Spark id={r.id} /></div>
            <div className="mt-2 grid grid-cols-3 gap-2">{r.metrics.map(([k, v]) => <div key={k} className="rounded-lg bg-elev/50 p-2.5"><div className="num text-sm font-semibold">{v}</div><div className="text-[10px] uppercase tracking-wider text-mute">{k}</div></div>)}</div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              <button className="btn-primary col-span-2 !px-2 !py-2 !text-xs" onClick={() => setView(r)}><Eye size={14} />View</button>
              <button className="btn-ghost !px-2 !py-2 !text-xs" onClick={() => pdf(r.id, r.kind)} aria-label="Download PDF" title="Download PDF">{busy === r.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}</button>
              <button className="btn-ghost !px-2 !py-2 !text-xs" onClick={() => csv(r)} aria-label="Export CSV" title="Export CSV"><FileSpreadsheet size={14} /></button>
              <button className="btn-ghost col-span-4 !py-2 !text-xs" onClick={() => { setShare(r); setCopied(false) }}><Share2 size={14} />Share report</button>
            </div>
          </motion.div>
        ))}
      </div>

      <Modal open={!!view} onClose={() => setView(null)} width="max-w-2xl" title={view?.kind ?? ''}
        footer={view && <><button className="btn-ghost" onClick={() => csv(view)}><FileSpreadsheet size={15} />Export CSV</button><button className="btn-primary" onClick={() => pdf(view.id, view.kind)}><Download size={15} />Download PDF</button></>}>
        {view && (
          <div className="space-y-5">
            <div className="rounded-xl border border-line bg-elev/30 p-5">
              <div className="flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-semibold"><FileText size={16} className="text-brand" />Quantora Report</div><DemoTag /></div>
              <h3 className="mt-3 text-xl font-semibold">{view.kind}</h3>
              <div className="mt-1 text-sm text-mute">{view.stock} · {getStrategy(view.strategy).name} · {view.period}</div>
              <Spark id={view.id} />
              <div className="mt-3 grid grid-cols-3 gap-3">{view.metrics.map(([k, v]) => <div key={k} className="rounded-lg border border-line p-3"><div className="num text-lg font-semibold">{v}</div><div className="text-xs text-mute">{k}</div></div>)}</div>
            </div>
            <div className="space-y-2 text-sm text-mute"><h4 className="font-semibold text-ink">Summary</h4><p>This is a placeholder preview. In the finished product this page will show the full rule-by-rule evaluation, charts, trade list and methodology for the selected stock, strategy and time period.</p><ul className="list-disc space-y-1 pl-5"><li>Generated on {fmtDate(view.date)}</li><li>All values shown are simulated demo data</li><li>Not investment advice</li></ul></div>
          </div>
        )}
      </Modal>
      <Modal open={!!share} onClose={() => setShare(null)} title="Share report" width="max-w-md">
        <p className="mb-3 text-sm text-mute">Anyone with the link could view <b className="text-ink">{share?.kind}</b>. Demo link — it won't open a real page.</p>
        <div className="flex gap-2"><input readOnly className="input num" value={`https://quantora.app/r/${share?.id}-demo`} /><button className="btn-primary" onClick={() => { navigator.clipboard?.writeText(`https://quantora.app/r/${share?.id}-demo`).catch(() => {}); setCopied(true); toast({ kind: 'success', title: 'Link copied (demo)' }) }}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}</button></div>
      </Modal>
    </div>
  )
}
