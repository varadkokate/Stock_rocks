import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion'
import { Bar, CartesianGrid, Cell, ComposedChart, Area, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import { Activity, ArrowRight, BarChart3, CandlestickChart, Clock, FileText, FlaskConical, FolderKanban, Layers, Percent, Repeat, Upload } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { overviewSeries, pdfActivity, reportsMock, stocks } from '../data/mock'
import { Badge, Card, CardHeader, ChartSkeleton, ChartTooltip, Delta, DemoTag, MetricCard, Segmented, Skeleton } from '../components/ui/primitives'
import { compactInr, fmtDate, inr, iso, pct, tone, cn, useFakeLoad } from '../lib/utils'
import { quickRanges } from '../components/DateRange'

function Hero3D() {
  const { reduceMotion } = useApp()
  const mx = useMotionValue(0), my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 120, damping: 18 }), sy = useSpring(my, { stiffness: 120, damping: 18 })
  const rotY = useTransform(sx, [-1, 1], [-4, 4]), rotX = useTransform(sy, [-1, 1], [3, -3])
  const bars = [38, 62, 48, 80, 58, 92, 70, 104, 86, 118]
  return (
    <div className="relative hidden h-[300px] items-center justify-center xl:flex" style={{ perspective: 1100 }}
      onMouseMove={e => { if (reduceMotion) return; const r = e.currentTarget.getBoundingClientRect(); mx.set(((e.clientX - r.left) / r.width) * 2 - 1); my.set(((e.clientY - r.top) / r.height) * 2 - 1) }}
      onMouseLeave={() => { mx.set(0); my.set(0) }} aria-hidden>
      <motion.div style={{ rotateX: rotX, rotateY: rotY, transformStyle: 'preserve-3d' }} className="relative h-[250px] w-[340px]">
        <div className="absolute inset-0 rounded-2xl border border-line bg-panel" style={{ transform: 'translateZ(-50px) scale(1.06)' }} />
        <div className="surface absolute inset-0 p-5" style={{ transform: 'translateZ(0)' }}>
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-mute"><span>Equity curve</span><span className="text-warn">Demo</span></div>
          <div className="mt-6 flex h-28 items-end gap-2">
            {bars.map((b, i) => (
              <motion.div key={i} initial={{ height: 0 }} animate={{ height: b }} transition={{ delay: 0.3 + i * 0.06, duration: 0.6 }} className="flex-1 rounded-t-sm bg-brand/70" />
            ))}
          </div>
          <div className="num mt-4 pl-24 text-2xl font-semibold text-up">+₹2.85 L</div>
        </div>
        <motion.div animate={reduceMotion ? {} : { y: 0 }} transition={{ duration: 0.3, ease: 'easeInOut' }} className="glass absolute -right-8 -top-6 rounded-xl border border-line px-4 py-3 shadow-pop" style={{ transform: 'translateZ(70px)' }}>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Win rate</div><div className="num text-xl font-semibold text-up">64.2%</div>
        </motion.div>
        <motion.div animate={reduceMotion ? {} : { y: 0 }} transition={{ duration: 0.3, ease: 'easeInOut' }} className="glass absolute -left-10 bottom-4 rounded-xl border border-line px-4 py-3 shadow-pop" style={{ transform: 'translateZ(100px)' }}>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Rules passed</div><div className="num text-xl font-semibold text-cyan">4 / 5</div>
        </motion.div>
        <motion.div animate={reduceMotion ? {} : { y: 0 }} transition={{ duration: 0.3, ease: 'easeInOut' }} className="glass absolute -bottom-6 right-6 rounded-xl border border-line px-3 py-2 shadow-pop" style={{ transform: 'translateZ(50px)' }}>
          <div className="num text-sm font-semibold">NSE:INFY</div>
        </motion.div>
      </motion.div>
    </div>
  )
}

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
    <div className="space-y-6">
      <Card pad={false} glow className="relative overflow-hidden">
        <div className="bg-grid absolute inset-0" />
        <div className="relative grid items-center gap-6 p-6 xl:grid-cols-[1.2fr_1fr] md:p-8">
          <div>
            <div className="mb-3 flex items-center gap-2"><Badge tone="brand" dot>Part 1 · Frontend prototype</Badge><DemoTag /></div>
            <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[32px]">Welcome back, {settings.name.split(' ')[0]}.<br /><span className="text-mute">Test your strategy before the market does.</span></h1>
            <p className="mt-3 max-w-lg text-sm text-mute">Upload a PDF of your rules, pick a stock and a historical window, and see exactly how every rule would have been applied. Everything below is simulated demo data.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/upload" className="btn-primary"><Upload size={16} />Upload Strategy</Link>
              <Link to="/analysis" className="btn-ghost"><CandlestickChart size={16} />Analyze Stock</Link>
            </div>
          </div>
          <Hero3D />
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Total strategies" numeric={strategies.length} icon={<FolderKanban size={16} />} sub="2 added this month" delay={0} />
        <MetricCard label="Stocks analyzed" numeric={26} icon={<Layers size={16} />} sub="across NSE & BSE" delay={0.05} />
        <MetricCard label="Total backtests" numeric={58} icon={<FlaskConical size={16} />} sub="all simulated" delay={0.1} />
        <MetricCard label="Avg win rate" numeric={avgWin} format={n => n.toFixed(1) + '%'} tone="up" icon={<Percent size={16} />} sub="demo figure" delay={0.15} />
        <MetricCard label="Simulated trades" numeric={totalTrades} icon={<Repeat size={16} />} sub="lifetime" delay={0.2} />
        <MetricCard label="Latest analysis" value={fmtDate('2026-10-29')} icon={<Clock size={16} />} sub="Infosys · Quality Value" tone="brand" delay={0.25} />
      </div>

      <Card>
        <CardHeader title="Strategy performance overview" demo sub={range === 'Custom Range' ? `${fmtDate(custom.start)} → ${fmtDate(custom.end)}` : `Last ${range.toLowerCase()} · cumulative and per-period profit & loss`}
          right={<div className="flex min-w-0 max-w-full flex-wrap items-center gap-3"><div className="sm:text-right"><div className="text-[11px] text-mute">Net P/L</div><div className={cn('num text-lg font-semibold', tone(net))}>{(net >= 0 ? '+' : '') + compactInr(net)}</div></div><Segmented options={quickRanges} value={range} onChange={setRange} size="sm" /></div>} />
        {range === 'Custom Range' && (
          <div className="mb-4 flex flex-wrap gap-3">
            <input type="date" aria-label="Start date" className="input num !w-auto" value={custom.start} max={custom.end} onChange={e => setCustom({ ...custom, start: e.target.value })} />
            <input type="date" aria-label="End date" className="input num !w-auto" value={custom.end} min={custom.start} max={iso(new Date('2026-10-31'))} onChange={e => setCustom({ ...custom, end: e.target.value })} />
          </div>
        )}
        {loading ? <ChartSkeleton h={320} /> : data.length < 2 ? <div className="py-20 text-center text-sm text-mute">No data in this range.</div> : (
          <div className="h-[320px]">
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
                <defs><linearGradient id="ov" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgb(var(--brand))" stopOpacity={0.22} /><stop offset="100%" stopColor="rgb(var(--brand))" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="rgb(var(--line))" fill="rgb(var(--panel))" fillOpacity={0.6} vertical={false} />
                <XAxis dataKey="date" tickFormatter={d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }} axisLine={{ stroke: 'rgb(var(--line))' }} tickLine={false} minTickGap={36} />
                <YAxis tickFormatter={v => compactInr(v)} tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }} axisLine={false} tickLine={false} width={64} />
                <RTooltip content={<ChartTooltip fmt={v => inr(v)} />} />
                <ReferenceLine y={0} stroke="rgb(var(--line))" />
                <Bar dataKey="daily" name="Period P/L" barSize={6} radius={[2, 2, 0, 0]} animationDuration={700}>{data.map((d, i) => <Cell key={i} fill={d.daily >= 0 ? 'rgb(var(--up))' : 'rgb(var(--down))'} fillOpacity={0.55} />)}</Bar>
                <Area type="monotone" dataKey="cumulative" name="Cumulative P/L" stroke="rgb(var(--brand))" strokeWidth={1.75} fill="url(#ov)" animationDuration={900} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="Recent activity" />
          <div className="mb-4"><Segmented options={['PDFs', 'Stocks', 'Reports', 'Strategies'] as const} value={actTab} onChange={setActTab} size="sm" /></div>
          <div className="space-y-1">
            {actTab === 'PDFs' && pdfActivity.map(p => (
              <div key={p.name} className="flex items-center gap-3 rounded-lg p-2.5 hover:bg-elev/50"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-down/12 text-down"><FileText size={17} /></div><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{p.name}</div><div className="text-xs text-mute">{p.meta}</div></div><span className="text-xs text-mute">{p.when}</span></div>
            ))}
            {actTab === 'Stocks' && stocks.slice(0, 4).map(s => (
              <button key={s.symbol} onClick={() => { selectStock(s.symbol); nav('/analysis') }} className="flex w-full items-center gap-3 rounded-lg p-2.5 text-left hover:bg-elev/50"><div className="num flex h-9 w-9 items-center justify-center rounded-lg bg-brand/12 text-[10px] font-semibold text-brand">{s.symbol.slice(0, 3)}</div><div className="min-w-0 flex-1"><div className="text-sm font-semibold">{s.name}</div><div className="text-xs text-mute">{s.exchange}:{s.symbol}</div></div><Delta v={s.change} /></button>
            ))}
            {actTab === 'Reports' && reportsMock.slice(0, 4).map(r => (
              <Link to="/reports" key={r.id} className="flex items-center gap-3 rounded-lg p-2.5 hover:bg-elev/50"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan/12 text-cyan"><BarChart3 size={17} /></div><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{r.kind}</div><div className="text-xs text-mute">{r.stock} · {r.period}</div></div><span className="text-xs text-mute">{fmtDate(r.date)}</span></Link>
            ))}
            {actTab === 'Strategies' && [...strategies].sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 4).map(s => (
              <Link to="/strategies" key={s.id} className="flex items-center gap-3 rounded-lg p-2.5 hover:bg-elev/50"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-warn/12 text-warn"><Activity size={17} /></div><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{s.name}</div><div className="text-xs text-mute">Edited {fmtDate(s.modified)}</div></div><Badge tone={s.status === 'Active' ? 'up' : s.status === 'Draft' ? 'warn' : 'neutral'}>{s.status}</Badge></Link>
            ))}
          </div>
        </Card>

        <Card className="xl:col-span-3" pad={false}>
          <div className="p-5 pb-0"><CardHeader title="Strategies" demo sub="Historical results from simulated backtests" right={<Link to="/strategies" className="text-xs font-semibold text-brand">View all</Link>} /></div>
          {loading ? <div className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : (
            <div className="overflow-x-auto">
              <table className="w-full [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
                <thead className="border-y border-line bg-panel/60"><tr>{['Strategy', 'Win rate', 'Trades', 'P/L', 'Last analyzed', ''].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line/60">
                  {strategies.slice(0, 5).map(s => (
                    <tr key={s.id} className="hover:bg-elev/40">
                      <td className="td"><div className="font-semibold">{s.name}</div><div className="text-xs text-mute">{s.category}</div></td>
                      <td className="td"><span className={cn('num font-semibold', s.winRate >= 55 ? 'text-up' : s.winRate >= 50 ? 'text-warn' : 'text-down')}>{pct(s.winRate)}</span></td>
                      <td className="td num">{s.trades}</td>
                      <td className={cn('td num font-semibold', tone(s.pnl))}>{(s.pnl >= 0 ? '+' : '−') + compactInr(Math.abs(s.pnl))}</td>
                      <td className="td num text-mute">{fmtDate(s.lastAnalyzed)}</td>
                      <td className="td"><button className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline" onClick={() => { setSelectedStrategy(s.id); nav('/analytics') }}>View details<ArrowRight size={12} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

