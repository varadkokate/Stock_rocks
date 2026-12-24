import { useMemo, useState } from 'react'
import { Bar, BarChart, Cell, PolarAngleAxis, PolarGrid, Radar, RadarChart, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '../context/AppContext'
import { computeStats, getStock, getStrategy, simulateTrades, stocks, type Stats } from '../data/mock'
import { DateRangeSelector, presets, type Range } from '../components/DateRange'
import { Choice, DemoTag, EmptyState, Figures, MetricCard, PageHeader, Section, Select, Tabs } from '../components/ui/primitives'
import { ChartFrame, ChartTooltip, color, grid, gridX, Key, margin, series, Shares, xAxis, yAxis } from '../components/charts'
import { Facts } from '../components/domain'
import { cn, compactInr, fmtDate, pct, tone } from '../lib/utils'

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
  const winLoss = [{ name: 'Won', v: st.wins, c: color.up }, { name: 'Lost', v: st.losses, c: color.down }, { name: 'Broke even', v: st.be, c: color.quiet }]

  const Table = ({ rows }: { rows: ({ label: string } & Stats)[] }) => (
    <div className="overflow-x-auto"><table className="w-full"><thead><tr>{['', 'Win rate', 'Trades', 'Net profit / loss', 'Max drawdown', 'Target hit', 'Risk / reward', 'Profit factor'].map((h, i) => <th key={h} className={cn('th', i > 0 && '!text-right')}>{h || <span className="sr-only">Name</span>}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.label}><td className="td"><span className="mr-2.5 inline-block h-2 w-2 rounded-[1px]" style={{ background: series[i % 5] }} />{r.label}</td><td className="td num text-right">{pct(r.winRate)}</td><td className="td num text-right">{r.total}</td><td className={cn('td num text-right', tone(r.net))}>{(r.net >= 0 ? '+' : '−') + compactInr(Math.abs(r.net))}</td><td className="td num text-right">{compactInr(r.maxDD)}</td><td className="td num text-right">{pct(r.targetRate)}</td><td className="td num text-right">1 : {r.rr.toFixed(2)}</td><td className="td num text-right">{r.profitFactor.toFixed(2)}</td></tr>)}</tbody></table></div>
  )
  const profile = [{ k: 'Win rate', v: st.winRate }, { k: 'Target hit', v: st.targetRate * 1.5 }, { k: 'Risk/reward', v: Math.min(st.rr * 40, 100) }, { k: 'Low drawdown', v: Math.max(0, 100 - (st.maxDD / base.capital) * 600) }, { k: 'Profit factor', v: Math.min(st.profitFactor * 40, 100) }]

  return (
    <div>
      <PageHeader title="Performance Analytics" sub="A preview of win, target and risk analysis, with comparisons between periods and strategies." actions={<DemoTag />} />
      <div className="mb-8"><Tabs tabs={['Overview', 'Period comparison', 'Strategy comparison'] as const} value={tab} onChange={setTab} /></div>
      <Section title="Scope" first>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Stock" value={selectedStock} onChange={selectStock} options={stocks.map(s => ({ value: s.symbol, label: `${s.name} (${s.exchange}:${s.symbol})` }))} />
          <Select label="Strategy" value={selectedStrategy} onChange={setSelectedStrategy} options={strategies.map(s => ({ value: s.id, label: s.name }))} />
        </div>
        {tab !== 'Period comparison' && <div className="mt-6"><DateRangeSelector value={range} onChange={setRange} /></div>}
      </Section>

      {tab === 'Overview' && (<>
        <Section title="Risk" wide>
          <Figures className="grid-cols-2 md:grid-cols-5">
            <MetricCard label="Max drawdown" value={compactInr(st.maxDD)} tone="down" /><MetricCard label="Average loss" value={'−' + compactInr(st.avgLoss)} tone="down" /><MetricCard label="Risk / reward" value={'1 : ' + st.rr.toFixed(2)} />
            <MetricCard label="Wins in a row" numeric={st.maxWinStreak} sub="longest run" /><MetricCard label="Losses in a row" numeric={st.maxLossStreak} sub="longest run" />
          </Figures>
        </Section>
        <Section title="Wins and losses"><div className="grid gap-x-12 gap-y-6 md:grid-cols-2"><Shares items={winLoss} /><Facts rows={[['Win rate', pct(st.winRate)], ['Loss rate', pct(st.lossRate)], ['Trades', st.total]]} /></div></Section>
        <Section title="Targets">
          <div className="grid gap-x-12 gap-y-6 md:grid-cols-2"><Facts rows={[['Target hit rate', pct(st.targetRate)], ['Targets hit', st.targetHits], ['Average time to target', `${st.avgTargetDays.toFixed(1)} days`]]} />
            <ChartFrame title="Days to reach target" height={150}><BarChart data={hist} margin={margin}>{grid}<XAxis dataKey="l" {...xAxis} /><YAxis {...yAxis} width={28} allowDecimals={false} /><RTooltip content={<ChartTooltip />} /><Bar dataKey="n" name="Targets" fill={color.up} maxBarSize={28} isAnimationActive={false} /></BarChart></ChartFrame></div>
        </Section>
        <Section title="Profile" note="Each measure is scaled so that further out is better"><div className="max-w-md"><ChartFrame title="Strategy profile" height={260}><RadarChart data={profile} outerRadius="72%"><PolarGrid stroke={color.rule} /><PolarAngleAxis dataKey="k" tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }} /><Radar dataKey="v" stroke={color.line} strokeWidth={1.5} fill={color.line} fillOpacity={0.12} isAnimationActive={false} /></RadarChart></ChartFrame></div></Section>
      </>)}

      {tab === 'Period comparison' && (<>
        <Section title="Periods" note="Choose the periods to compare">
          <div className="flex flex-wrap gap-1.5">{['2022–2023', '2023–2024', '2024–2025', 'Custom'].map(p => <Choice key={p} on={periods.includes(p)} onClick={() => togglePeriod(p)}>{p === 'Custom' ? 'Custom date range' : p}</Choice>)}</div>
          {periods.includes('Custom') && <div className="mt-5"><DateRangeSelector value={custom} onChange={setCustom} /></div>}
        </Section>
        {periodRows.length === 0 ? <EmptyState title="No period chosen" body="Select at least one period to compare." /> : (<>
          <Section title="Comparison" note={`${getStrategy(selectedStrategy).name} on ${getStock(selectedStock).name}`} wide>
            <div className="mb-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
              <ChartFrame title="Win rate and target hit" right={<Key items={[{ name: 'Win rate', color: color.line }, { name: 'Target hit', color: color.quiet }]} />}><BarChart data={periodRows} margin={margin}>{grid}<XAxis dataKey="label" {...xAxis} /><YAxis {...yAxis} width={44} tickFormatter={v => v + '%'} /><RTooltip content={<ChartTooltip fmt={v => v.toFixed(1) + '%'} />} /><Bar dataKey="winRate" name="Win rate" fill={color.line} maxBarSize={26} isAnimationActive={false} /><Bar dataKey="targetRate" name="Target hit" fill={color.quiet} maxBarSize={26} isAnimationActive={false} /></BarChart></ChartFrame>
              <ChartFrame title="Net profit and loss"><BarChart data={periodRows} margin={margin}>{grid}<XAxis dataKey="label" {...xAxis} /><YAxis {...yAxis} width={60} tickFormatter={compactInr} /><RTooltip content={<ChartTooltip fmt={v => compactInr(v)} />} /><Bar dataKey="net" name="Net" maxBarSize={36} isAnimationActive={false}>{periodRows.map((r, i) => <Cell key={i} fill={r.net >= 0 ? color.up : color.down} />)}</Bar></BarChart></ChartFrame>
            </div>
            <Table rows={periodRows} />
            <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-mute">{periodRows.map(r => <li key={r.label}>{r.label}: <span className="num">{fmtDate(r.range.start)}</span> to <span className="num">{fmtDate(r.range.end)}</span></li>)}</ul>
          </Section></>)}
      </>)}

      {tab === 'Strategy comparison' && (<>
        <Section title="Strategies" note="Up to five, on the same stock and period"><div className="flex flex-wrap gap-1.5">{strategies.map(s => <Choice key={s.id} on={cmp.includes(s.id)} onClick={() => toggleCmp(s.id)}>{s.name}</Choice>)}</div></Section>
        <Section title="Side by side" wide>
          <Table rows={stratRows.map(r => ({ ...r, label: r.name }))} />
          <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2 xl:grid-cols-3">
            {([['Win rate', 'winRate', (v: number) => v.toFixed(1) + '%'], ['Net profit and loss', 'net', compactInr], ['Number of trades', 'total', String], ['Maximum drawdown', 'maxDD', compactInr], ['Target hit rate', 'targetRate', (v: number) => v.toFixed(1) + '%']] as [string, keyof Stats, (v: number) => string][]).map(([t, k, f]) => (
              <ChartFrame key={t} title={t} height={190}><BarChart data={stratRows} layout="vertical" margin={{ ...margin, right: 12 }}>{gridX}<XAxis type="number" {...xAxis} tickFormatter={f} tickCount={4} /><YAxis type="category" dataKey="name" {...yAxis} width={112} tickFormatter={(n: string) => n.length > 15 ? n.slice(0, 14) + '…' : n} /><RTooltip content={<ChartTooltip fmt={f} />} /><Bar dataKey={k as string} name={t} maxBarSize={14} isAnimationActive={false}>{stratRows.map((_, i) => <Cell key={i} fill={series[i % 5]} />)}</Bar></BarChart></ChartFrame>
            ))}
          </div>
        </Section>
      </>)}
    </div>
  )
}
