import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { Check, Clock, Flame, Gauge, Scale, ShieldAlert, Snowflake, Target, TrendingDown } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { computeStats, getStock, getStrategy, simulateTrades, stocks, type Stats } from '../data/mock'
import { DateRangeSelector, PeriodChip, presets, type Range } from '../components/DateRange'
import { Card, CardHeader, ChartTooltip, DemoTag, MetricCard, PageHeader, Select, Tabs } from '../components/ui/primitives'
import { cn, compactInr, fmtDate, pct, tone } from '../lib/utils'

const axis = { tick: { fill: 'rgb(var(--mute))', fontSize: 11 }, axisLine: false, tickLine: false } as const
const grid = <CartesianGrid stroke="rgb(var(--line))" strokeOpacity={0.5} vertical={false} />
const palette = ['#3987FF', '#20D5D2', '#FFB84D', '#A78BFA', '#F472B6']
const base = { capital: 1000000, sizing: 20, target: 8, stop: 4 }

export default function PerformanceAnalytics() {
  const { strategies, selectedStrategy, setSelectedStrategy, selectedStock, selectStock } = useApp()
  const [tab, setTab] = useState<'Overview' | 'Period comparison' | 'Strategy comparison'>('Overview')
  const [range, setRange] = useState<Range>(presets[2].range())
  const [periods, setPeriods] = useState<string[]>(['2022–2023', '2023–2024', '2024–2025'])
  const [custom, setCustom] = useState<Range>({ start: '2025-03-01', end: '2026-09-30' })
  const [cmp, setCmp] = useState<string[]>(strategies.slice(0, 3).map(s => s.id))

  const run = (strategyId: string, r: Range): Stats => computeStats(simulateTrades({ ...base, symbol: selectedStock, strategyId, start: r.start, end: r.end }))
  const st = useMemo(() => run(selectedStrategy, range), [selectedStrategy, selectedStock, range])
  const trades = useMemo(() => simulateTrades({ ...base, symbol: selectedStock, strategyId: selectedStrategy, start: range.start, end: range.end }), [selectedStrategy, selectedStock, range])
  const hist = useMemo(() => {
    const b = [['1–5d', 1, 5], ['6–10d', 6, 10], ['11–15d', 11, 15], ['16–20d', 16, 20], ['21d+', 21, 99]] as const
    return b.map(([l, a, z]) => ({ l, n: trades.filter(t => t.outcome === 'Target Hit' && t.holdDays >= a && t.holdDays <= z).length }))
  }, [trades])
  const periodRows = useMemo(() => [...periods.map(p => ({ label: p, r: presets.find(x => x.label === p)!.range() })), ...(periods.includes('Custom') ? [] : [])].map(x => ({ label: x.label, ...run(selectedStrategy, x.r), range: x.r })).concat(periods.includes('Custom') ? [{ label: 'Custom', ...run(selectedStrategy, custom), range: custom }] : []), [periods, custom, selectedStrategy, selectedStock])
  const stratRows = useMemo(() => cmp.map(id => ({ id, name: getStrategy(id).name, ...run(id, range) })), [cmp, range, selectedStock])
  const togglePeriod = (p: string) => setPeriods(x => x.includes(p) ? x.filter(i => i !== p) : [...x, p])
  const toggleCmp = (id: string) => setCmp(x => x.includes(id) ? (x.length > 1 ? x.filter(i => i !== id) : x) : x.length < 5 ? [...x, id] : x)
  const winLoss = [{ n: 'Winning', v: st.wins, c: '#16C784' }, { n: 'Losing', v: st.losses, c: '#FF5268' }, { n: 'Break-even', v: st.be, c: '#98A8BD' }]

  const Table = ({ rows }: { rows: ({ label: string } & Stats)[] }) => (
    <div className="overflow-x-auto"><table className="w-full"><thead className="border-b border-line bg-panel/60"><tr>{['', 'Win rate', 'Trades', 'Net P/L', 'Max drawdown', 'Target hit', 'Risk/reward', 'Profit factor'].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line/60">{rows.map((r, i) => <tr key={r.label} className="hover:bg-elev/40"><td className="td font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: palette[i % 5] }} />{r.label}</td><td className="td num">{pct(r.winRate)}</td><td className="td num">{r.total}</td><td className={cn('td num font-semibold', tone(r.net))}>{(r.net >= 0 ? '+' : '−') + compactInr(Math.abs(r.net))}</td><td className="td num text-warn">{compactInr(r.maxDD)}</td><td className="td num">{pct(r.targetRate)}</td><td className="td num">1 : {r.rr.toFixed(2)}</td><td className="td num">{r.profitFactor.toFixed(2)}</td></tr>)}</tbody></table></div>
  )

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Deep dive" title="Performance Analytics" sub="Win/loss, target and risk analysis — plus comparisons across time periods and strategies." actions={<DemoTag label="SIMULATED ANALYTICS" />} />
      <Card className="!p-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Select label="Stock" value={selectedStock} onChange={selectStock} options={stocks.map(s => ({ value: s.symbol, label: `${s.name} (${s.exchange}:${s.symbol})` }))} />
          <Select label="Strategy" value={selectedStrategy} onChange={setSelectedStrategy} options={strategies.map(s => ({ value: s.id, label: s.name }))} />
          <div><label className="label">Period</label><div className="flex h-[38px] items-center"><PeriodChip range={range} /></div></div>
        </div>
        {tab !== 'Period comparison' && <div className="mt-4 border-t border-line pt-4"><DateRangeSelector value={range} onChange={setRange} compact /></div>}
      </Card>
      <Tabs tabs={['Overview', 'Period comparison', 'Strategy comparison'] as const} value={tab} onChange={setTab} />

      {tab === 'Overview' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card><CardHeader title="Win & loss analysis" />
              <div className="flex items-center gap-4"><div className="h-[150px] w-[150px]"><ResponsiveContainer><PieChart><Pie data={winLoss} dataKey="v" nameKey="n" innerRadius="62%" outerRadius="95%" paddingAngle={3} stroke="none">{winLoss.map(w => <Cell key={w.n} fill={w.c} />)}</Pie><RTooltip content={<ChartTooltip />} /></PieChart></ResponsiveContainer></div>
                <div className="flex-1 space-y-2 text-sm">{[['Win rate', pct(st.winRate), 'text-up'], ['Loss rate', pct(st.lossRate), 'text-down'], ['Winning trades', st.wins, ''], ['Losing trades', st.losses, ''], ['Break-even', st.be, '']].map(([k, v, c]) => <div key={k as string} className="flex justify-between"><span className="text-mute">{k}</span><span className={cn('num font-semibold', c as string)}>{v}</span></div>)}</div></div></Card>
            <Card><CardHeader title="Target analysis" />
              <div className="grid grid-cols-3 gap-2 text-center">{[['Achieved', pct(st.targetRate)], ['Targets hit', String(st.targetHits)], ['Avg time', st.avgTargetDays.toFixed(1) + 'd']].map(([k, v]) => <div key={k} className="rounded-lg bg-elev/50 p-2.5"><div className="num text-lg font-semibold text-up">{v}</div><div className="text-[10px] uppercase tracking-wider text-mute">{k}</div></div>)}</div>
              <div className="mt-3 text-xs font-semibold text-mute">Days to reach target</div>
              <div className="h-[100px]"><ResponsiveContainer><BarChart data={hist} margin={{ left: -24, right: 4, top: 6 }}><XAxis dataKey="l" {...axis} /><YAxis {...axis} allowDecimals={false} /><RTooltip content={<ChartTooltip />} /><Bar dataKey="n" name="Targets" fill="#16C784" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
            <Card><CardHeader title="Strategy profile" sub="Normalised, higher is better" />
              <div className="h-[200px]"><ResponsiveContainer><RadarChart data={[{ k: 'Win rate', v: st.winRate }, { k: 'Target hit', v: st.targetRate * 1.5 }, { k: 'Risk/reward', v: Math.min(st.rr * 40, 100) }, { k: 'Low drawdown', v: Math.max(0, 100 - (st.maxDD / base.capital) * 600) }, { k: 'Profit factor', v: Math.min(st.profitFactor * 40, 100) }]}><PolarGrid stroke="rgb(var(--line))" /><PolarAngleAxis dataKey="k" tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }} /><Radar dataKey="v" stroke="#3987FF" fill="#3987FF" fillOpacity={0.3} animationDuration={800} /></RadarChart></ResponsiveContainer></div></Card>
          </div>
          <div><h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-mute">Risk analysis</h3>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
              <MetricCard label="Max drawdown" value={compactInr(st.maxDD)} tone="warn" icon={<Gauge size={15} />} />
              <MetricCard label="Average loss" value={'−' + compactInr(st.avgLoss)} tone="down" icon={<TrendingDown size={15} />} />
              <MetricCard label="Risk / reward" value={'1 : ' + st.rr.toFixed(2)} tone="cyan" icon={<Scale size={15} />} />
              <MetricCard label="Consecutive wins" numeric={st.maxWinStreak} tone="up" icon={<Flame size={15} />} sub="longest streak" />
              <MetricCard label="Consecutive losses" numeric={st.maxLossStreak} tone="down" icon={<Snowflake size={15} />} sub="longest streak" /></div></div>
        </div>
      )}

      {tab === 'Period comparison' && (
        <div className="space-y-6">
          <Card><CardHeader title="Choose periods to compare" />
            <div className="flex flex-wrap gap-2">{['2022–2023', '2023–2024', '2024–2025', 'Custom'].map(p => <button key={p} onClick={() => togglePeriod(p)} className={cn('flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition', periods.includes(p) ? 'border-brand bg-brand/15 text-brand' : 'border-line text-mute hover:text-ink')}>{periods.includes(p) && <Check size={13} />}{p === 'Custom' ? 'Custom date range' : p}</button>)}</div>
            {periods.includes('Custom') && <div className="mt-4 max-w-xl"><DateRangeSelector value={custom} onChange={setCustom} compact /></div>}</Card>
          {periodRows.length === 0 ? <Card><p className="py-10 text-center text-sm text-mute">Select at least one period.</p></Card> : (<>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card><CardHeader title="Win rate & target hit" demo /><div className="h-[260px]"><ResponsiveContainer><BarChart data={periodRows} margin={{ left: 0, right: 8 }}>{grid}<XAxis dataKey="label" {...axis} /><YAxis {...axis} width={40} tickFormatter={v => v + '%'} /><RTooltip content={<ChartTooltip fmt={v => v.toFixed(1) + '%'} />} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="winRate" name="Win rate" fill="#3987FF" radius={[3, 3, 0, 0]} /><Bar dataKey="targetRate" name="Target hit" fill="#16C784" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
              <Card><CardHeader title="Net profit / loss" demo /><div className="h-[260px]"><ResponsiveContainer><BarChart data={periodRows} margin={{ left: 0, right: 8 }}>{grid}<XAxis dataKey="label" {...axis} /><YAxis {...axis} width={60} tickFormatter={compactInr} /><RTooltip content={<ChartTooltip fmt={v => compactInr(v)} />} /><Bar dataKey="net" name="Net P/L" radius={[3, 3, 0, 0]}>{periodRows.map((r, i) => <Cell key={i} fill={r.net >= 0 ? '#16C784' : '#FF5268'} />)}</Bar></BarChart></ResponsiveContainer></div></Card>
            </div>
            <Card pad={false}><div className="p-5 pb-2"><CardHeader title="Comparison table" demo sub={`${getStrategy(selectedStrategy).name} · ${getStock(selectedStock).name}`} /></div><Table rows={periodRows} />
              <div className="flex flex-wrap gap-2 border-t border-line p-4 text-xs text-mute">{periodRows.map(r => <span key={r.label}>{r.label}: {fmtDate(r.range.start)} → {fmtDate(r.range.end)}</span>)}</div></Card></>)}
        </div>
      )}

      {tab === 'Strategy comparison' && (
        <div className="space-y-6">
          <Card><CardHeader title="Strategies to compare" sub="Same stock and period for each · up to 5" right={<PeriodChip range={range} />} />
            <div className="flex flex-wrap gap-2">{strategies.map(s => <button key={s.id} onClick={() => toggleCmp(s.id)} className={cn('flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition', cmp.includes(s.id) ? 'border-brand bg-brand/15 text-brand' : 'border-line text-mute hover:text-ink')}>{cmp.includes(s.id) && <Check size={13} />}{s.name}</button>)}</div></Card>
          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
            {([['Win rate comparison', 'winRate', (v: number) => v.toFixed(1) + '%'], ['Profitability (net P/L)', 'net', compactInr], ['Number of trades', 'total', String], ['Maximum drawdown', 'maxDD', compactInr], ['Target achievement', 'targetRate', (v: number) => v.toFixed(1) + '%']] as [string, keyof Stats, (v: number) => string][]).map(([t, k, f]) => (
              <Card key={t}><CardHeader title={t} demo /><div className="h-[220px]"><ResponsiveContainer><BarChart data={stratRows} layout="vertical" margin={{ left: 8, right: 16 }}><CartesianGrid stroke="rgb(var(--line))" strokeOpacity={0.5} horizontal={false} /><XAxis type="number" {...axis} tickFormatter={f} /><YAxis type="category" dataKey="name" {...axis} width={96} tickFormatter={(n: string) => n.length > 14 ? n.slice(0, 13) + '…' : n} /><RTooltip content={<ChartTooltip fmt={f} />} /><Bar dataKey={k as string} name={t} radius={[0, 4, 4, 0]}>{stratRows.map((_, i) => <Cell key={i} fill={palette[i % 5]} />)}</Bar></BarChart></ResponsiveContainer></div></Card>
            ))}
          </div>
          <Card pad={false}><div className="p-5 pb-2"><CardHeader title="Side-by-side" demo /></div><Table rows={stratRows.map(r => ({ ...r, label: r.name }))} /></Card>
        </div>
      )}
    </div>
  )
}
