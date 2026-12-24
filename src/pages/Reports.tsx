import { useState } from 'react'
import { Line, LineChart, ResponsiveContainer } from 'recharts'
import { useApp } from '../context/AppContext'
import { getStrategy, reportsMock } from '../data/mock'
import { DemoTag, Figures, MetricCard, PageHeader, Select } from '../components/ui/primitives'
import { Busy } from '../components/rules'
import { color } from '../components/charts'
import { Modal } from '../components/ui/overlays'
import { fmtDate, rng, hash } from '../lib/utils'

const kinds = ['All', 'Stock Analysis Report', 'Strategy Performance Report', 'Historical Backtesting Report', 'Individual Trade Report', 'Strategy Comparison Report']

function Spark({ id }: { id: string }) {
  const r = rng(hash(id)); let v = 0
  const d = Array.from({ length: 24 }, (_, i) => ({ i, v: (v += (r() - 0.35) * 10) }))
  return <div className="h-14"><ResponsiveContainer><LineChart data={d} margin={{ top: 4, bottom: 4, left: 1, right: 1 }}><Line type="linear" dataKey="v" stroke={color.line} strokeWidth={1.5} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div>
}

export default function Reports() {
  const { toast } = useApp()
  const [kind, setKind] = useState('All')
  const [view, setView] = useState<(typeof reportsMock)[number] | null>(null)
  const [share, setShare] = useState<(typeof reportsMock)[number] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const list = reportsMock.filter(r => kind === 'All' || r.kind === kind)

  const pdf = (id: string, name: string) => { setBusy(id); setTimeout(() => { setBusy(null); toast({ kind: 'info', title: 'PDF export is not available yet', body: `${name} is a sample report.` }) }, 900) }
  const csv = (r: (typeof reportsMock)[number]) => {
    const rows = [['Metric', 'Value'], ...r.metrics, ['Report', r.kind], ['Stock', r.stock], ['Strategy', getStrategy(r.strategy).name], ['Period', r.period], ['Note', 'SAMPLE DATA']]
    const blob = new Blob([rows.map(x => x.map(c => `"${c}"`).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${r.id}-demo.csv`; a.click(); URL.revokeObjectURL(a.href)
    toast({ kind: 'success', title: 'Sample CSV exported', body: 'It contains sample data only.' })
  }

  return (
    <div>
      <PageHeader title="Reports" sub="A preview of saved reports. The figures, sharing and PDF export here are samples." actions={<><DemoTag label="Sample reports" className="mr-2" /><Select value={kind} onChange={setKind} options={[{ value: 'All', label: 'All reports' }, ...kinds.slice(1)]} className="w-60" ariaLabel="Report type" /></>} />
      <ul className="border-t border-faint/60">
        {list.map(r => (
          <li key={r.id} className="grid items-center gap-x-10 gap-y-4 border-b border-line py-6 lg:grid-cols-[minmax(0,1.2fr)_150px_minmax(0,1.3fr)]">
            <div className="min-w-0"><h2 className="text-[15px] font-semibold">{r.kind}</h2><p className="mt-1 text-sm text-mute">{r.stock}, {getStrategy(r.strategy).name}</p><p className="num mt-1 text-[13px] text-mute">{r.period}, made {fmtDate(r.date)}</p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1"><button className="btn-text" onClick={() => setView(r)}>View</button><button className="btn-text !text-mute" disabled={busy === r.id} onClick={() => pdf(r.id, r.kind)}><Busy on={busy === r.id}>PDF</Busy></button><button className="btn-text !text-mute" onClick={() => csv(r)}>CSV</button><button className="btn-text !text-mute" onClick={() => { setShare(r); setCopied(false) }}>Share</button></div></div>
            <div className="hidden lg:block"><Spark id={r.id} /></div>
            <dl className="grid grid-cols-3 gap-4">{r.metrics.map(([k, v]) => <div key={k} className="min-w-0"><dt className="truncate text-[13px] text-mute">{k}</dt><dd className="num mt-1 truncate !text-base">{v}</dd></div>)}</dl>
          </li>
        ))}
      </ul>

      <Modal open={!!view} onClose={() => setView(null)} width="max-w-2xl" title={view?.kind ?? ''}
        footer={view && <><button className="btn-ghost" onClick={() => csv(view)}>Export CSV</button><button className="btn-primary" onClick={() => pdf(view.id, view.kind)}>Download PDF</button></>}>
        {view && (
          <div>
            <p className="text-sm text-mute">{view.stock}, {getStrategy(view.strategy).name}, <span className="num">{view.period}</span></p>
            <Figures className="my-5 grid-cols-3 [&>div]:!bg-card">{view.metrics.map(([k, v]) => <MetricCard key={k} label={k} value={v} />)}</Figures>
            <Spark id={view.id} />
            <h3 className="mt-6 text-sm font-semibold">Summary</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-mute">This is a placeholder. A finished report will show each rule, the charts, the trades and the method for this stock, strategy and period. Made on {fmtDate(view.date)} with sample data. Not investment advice.</p>
          </div>
        )}
      </Modal>
      <Modal open={!!share} onClose={() => setShare(null)} title="Share report" width="max-w-md">
        <p className="mb-4 text-sm leading-relaxed text-mute">Anyone with the link could view {share?.kind}. This is a sample link and does not open a real page.</p>
        <div className="flex gap-2.5"><input readOnly aria-label="Link" className="input num !text-[13px]" value={`https://quantora.app/r/${share?.id}-demo`} /><button className="btn-primary" onClick={() => { navigator.clipboard?.writeText(`https://quantora.app/r/${share?.id}-demo`).catch(() => {}); setCopied(true); toast({ kind: 'success', title: 'Sample link copied' }) }}>{copied ? 'Copied' : 'Copy'}</button></div>
      </Modal>
    </div>
  )
}
