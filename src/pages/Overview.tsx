import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, Cell, ComposedChart, Line, ReferenceLine, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '../context/AppContext'
import { overviewSeries, pdfActivity, reportsMock, stocks } from '../data/mock'
import { Badge, ChartSkeleton, Delta, DemoTag, Figures, MetricCard, PageHeader, RowsSkeleton, Section, Segmented } from '../components/ui/primitives'
import { ChartFrame, ChartTooltip, color, grid, margin, xAxis, yAxis } from '../components/charts'
import { compactInr, fmtDate, inr, iso, pct, tone, cn, useFakeLoad } from '../lib/utils'
import { quickRanges } from '../components/DateRange'

const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
const row = 'flex w-full items-baseline justify-between gap-5 border-b border-line py-2.5 text-left text-sm last:border-0'

export default function Overview() {
  const { strategies, settings, selectStock, setSelectedStrategy } = useApp()
  const nav = useNavigate()
  const [range, setRange] = useState<(typeof quickRanges)[number]>('6 Months')
  const [custom, setCustom] = useState({ start: '2026-04-01', end: '2026-10-31' })
  const [actTab, setActTab] = useState<'PDFs' | 'Stocks' | 'Reports' | 'Strategies'>('PDFs')
  const loading = useFakeLoad([range, custom.start, custom.end], 500)
  const months = { '1 Month': 1, '3 Months': 3, '6 Months': 6, '1 Year': 12, '2 Years': 24, 'Custom Range': 24 }[range]
  const data = useMemo(() => {
    let s = overviewSeries(months)
    if (range === 'Custom Range') s = overviewSeries(24).filter(d => d.date >= custom.start && d.date <= custom.end)
    let c = 0; return s.map(d => ({ ...d, cumulative: (c += d.daily) }))
  }, [months, range, custom])
  const net = data.at(-1)?.cumulative ?? 0
  const avgWin = strategies.reduce((a, s) => a + s.winRate, 0) / strategies.length
  const totalTrades = strategies.reduce((a, s) => a + s.trades, 0)

  return (
    <div>
      <PageHeader title={`Welcome back, ${settings.name.split(' ')[0]}`} sub="A preview of the overview page. Every figure here is sample data. Your own strategies are in My Strategies."
        actions={<><Link to="/analysis" className="btn-ghost">Analyze a stock</Link><Link to="/upload" className="btn-primary">Upload a strategy</Link></>} />

      <Figures className="mb-10 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Strategies" numeric={strategies.length} sub="2 added this month" />
        <MetricCard label="Stocks analyzed" numeric={26} sub="across NSE and BSE" />
        <MetricCard label="Backtests" numeric={58} sub="sample figure" />
        <MetricCard label="Average win rate" value={pct(avgWin)} sub="sample figure" />
        <MetricCard label="Trades" numeric={totalTrades} sub="sample figure" />
        <MetricCard label="Latest analysis" value={fmtDate('2026-10-29')} sub="Infosys" />
      </Figures>

      <Section title="Strategy performance" note={<DemoTag />} wide className="!border-0 !pt-0" right={<Segmented options={quickRanges} value={range} onChange={setRange} />}>
        {range === 'Custom Range' && (
          <div className="mb-5 flex flex-wrap gap-3">
            <input type="date" aria-label="Start date" className="input num !w-40 !text-sm" value={custom.start} max={custom.end} onChange={e => setCustom({ ...custom, start: e.target.value })} />
            <input type="date" aria-label="End date" className="input num !w-40 !text-sm" value={custom.end} min={custom.start} max={iso(new Date('2026-10-31'))} onChange={e => setCustom({ ...custom, end: e.target.value })} />
          </div>
        )}
        {loading ? <ChartSkeleton h={334} /> : data.length < 2 ? <p className="py-16 text-sm text-mute">No data in this range.</p> : (
          <ChartFrame title="Cumulative profit and loss" note="Bars show each period" height={300} right={<span className={cn('num', tone(net))}>{(net >= 0 ? '+' : '') + compactInr(net)}</span>}>
            <ComposedChart data={data} margin={margin}>{grid}
              <XAxis dataKey="date" tickFormatter={day} {...xAxis} minTickGap={40} /><YAxis {...yAxis} tickFormatter={v => compactInr(v)} width={62} />
              <RTooltip content={<ChartTooltip head={day} fmt={v => inr(v)} />} /><ReferenceLine y={0} stroke={color.quiet} />
              <Bar dataKey="daily" name="This period" barSize={5} isAnimationActive={false}>{data.map((d, i) => <Cell key={i} fill={d.daily >= 0 ? color.up : color.down} fillOpacity={0.6} />)}</Bar>
              <Line type="linear" dataKey="cumulative" name="Cumulative" stroke={color.line} strokeWidth={1.75} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ChartFrame>
        )}
      </Section>

      <div className="grid gap-x-14 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Section title="Strategies" note={<DemoTag />} wide right={<Link to="/strategies" className="btn-text">My Strategies</Link>}>
          {loading ? <RowsSkeleton /> : (
            <div className="overflow-x-auto"><table className="w-full">
              <thead><tr><th className="th">Strategy</th><th className="th !text-right">Win rate</th><th className="th hidden !text-right sm:table-cell">Trades</th><th className="th !text-right">Profit / loss</th><th className="th hidden md:table-cell">Last analyzed</th><th className="th"><span className="sr-only">Details</span></th></tr></thead>
              <tbody>{strategies.slice(0, 5).map(s => (
                <tr key={s.id}><td className="td !whitespace-normal">{s.name}<div className="text-[13px] text-mute">{s.category}</div></td><td className="td num text-right">{pct(s.winRate)}</td><td className="td num hidden text-right sm:table-cell">{s.trades}</td>
                  <td className={cn('td num text-right', tone(s.pnl))}>{(s.pnl >= 0 ? '+' : '−') + compactInr(Math.abs(s.pnl))}</td><td className="td num hidden text-mute md:table-cell">{fmtDate(s.lastAnalyzed)}</td>
                  <td className="td text-right"><button className="btn-text" aria-label={`Details of ${s.name}`} onClick={() => { setSelectedStrategy(s.id); nav('/analytics') }}>Details</button></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Section>
        <Section title="Recent activity" note={<DemoTag />} wide>
          <div className="mb-2"><Segmented options={['PDFs', 'Stocks', 'Reports', 'Strategies'] as const} value={actTab} onChange={setActTab} /></div>
          {actTab === 'PDFs' && pdfActivity.map(p => <div key={p.name} className={row}><span className="min-w-0"><span className="block truncate">{p.name}</span><span className="text-[13px] text-mute">{p.meta.replace(' · ', ', ')}</span></span><span className="shrink-0 text-[13px] text-mute">{p.when}</span></div>)}
          {actTab === 'Stocks' && stocks.slice(0, 4).map(s => <button key={s.symbol} onClick={() => { selectStock(s.symbol); nav('/analysis') }} className={cn(row, 'hover:text-brand')}><span className="min-w-0"><span className="block truncate">{s.name}</span><span className="num text-[13px] text-mute">{s.exchange}:{s.symbol}</span></span><Delta v={s.change} /></button>)}
          {actTab === 'Reports' && reportsMock.slice(0, 4).map(r => <Link to="/reports" key={r.id} className={cn(row, 'hover:text-brand')}><span className="min-w-0"><span className="block truncate">{r.kind}</span><span className="text-[13px] text-mute">{r.stock}, {r.period}</span></span><span className="num shrink-0 text-[13px] text-mute">{fmtDate(r.date)}</span></Link>)}
          {actTab === 'Strategies' && [...strategies].sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 4).map(s => <Link to="/strategies" key={s.id} className={cn(row, 'hover:text-brand')}><span className="min-w-0"><span className="block truncate">{s.name}</span><span className="text-[13px] text-mute">Edited <span className="num">{fmtDate(s.modified)}</span></span></span><Badge tone={s.status === 'Active' ? 'up' : s.status === 'Draft' ? 'warn' : 'neutral'} dot>{s.status}</Badge></Link>)}
        </Section>
      </div>
    </div>
  )
}
