import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, Cell, Line, LineChart, ReferenceLine, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { api, ApiError, type BacktestResult } from '../lib/api'
import { StockPicker } from '../components/StockPicker'
import { bucketKey, computeStats, equitySeries, monthlyReturns, type Bucket, type Stats, type Trade } from '../data/mock'
import { DateRangeSelector, presets, type Range } from '../components/DateRange'
import { TradeDrawer, TradeTable } from '../components/domain'
import { ChartFrame, ChartTooltip, color, grid, Key, margin, Shares, xAxis, yAxis } from '../components/charts'
import { Busy } from '../components/rules'
import { Alert, ChartSkeleton, EmptyState, Figures, MetricCard, NumberField, PageHeader, Pagination, RowsSkeleton, Section, Segmented, Select } from '../components/ui/primitives'
import { cn, compactInr, fmtDate, inr, pct } from '../lib/utils'

const filters = ['All', 'Winning', 'Losing', 'Target achieved', 'Stop loss triggered'] as const

export default function Backtesting() {
  const { liveStrategies, liveStrategyId, setLiveStrategyId, selected, selectLive, settings, toast, notify } = useApp()
  const confirmed = useMemo(() => liveStrategies.filter(s => s.status === 'confirmed'), [liveStrategies])
  const sid = confirmed.some(s => s.id === liveStrategyId) ? liveStrategyId : confirmed[0]?.id ?? ''
  const [range, setRange] = useState<Range>(presets[2].range())
  const [capital, setCapital] = useState(1000000); const [sizing, setSizing] = useState(20)
  const [target, setTarget] = useState(settings.target); const [stop, setStop] = useState(settings.stop)
  const [maxHold, setMaxHold] = useState(0); const [charges, setCharges] = useState(0)
  const [own, setOwn] = useState<{ target?: number; stop?: number; hold?: number } | null>(null); const [commission, setCommission] = useState(0.1); const [slippage, setSlippage] = useState(0.05)
  const [ambiguousBar, setAmbiguousBar] = useState<'stop' | 'target'>('stop')
  const [running, setRunning] = useState(false); const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BacktestResult | null>(null)
  const [bucket, setBucket] = useState<Bucket>('Monthly')
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const [dr, setDr] = useState({ from: '', to: '' })
  const [page, setPage] = useState(1)
  const [sel, setSel] = useState<Trade | null>(null)

  // Start from the exits written in the chosen strategy. The user can still change them; the result then says so.
  useEffect(() => {
    if (!sid) { setOwn(null); setTarget(settings.target); setStop(settings.stop); return }
    let live = true
    setOwn(null)
    api.strategy(sid).then(({ strategy }) => {
      if (!live) return
      const v = (m: string) => { const r = strategy.extracted_rules.find(x => x.metric === m && x.value !== null); return r ? Number(r.value) : undefined }
      const o = { target: v('target_pct'), stop: v('stop_loss_pct'), hold: v('max_holding_days') }
      setOwn(o); setTarget(o.target ?? settings.target); setStop(o.stop ?? settings.stop); setMaxHold(o.hold ?? 0)
    }).catch(() => { /* the run itself reports connection problems */ })
    return () => { live = false }
  }, [sid, settings.target, settings.stop]) // eslint-disable-line react-hooks/exhaustive-deps
  const from = (mine: number | undefined, now: number, unit: string) => !own ? undefined : mine === undefined ? 'Not in your strategy' : mine === now ? 'From your strategy' : `Your strategy says ${mine}${unit}`

  const valid = range.start <= range.end && target > 0 && stop > 0 && stop < 100 && capital > 0 && sizing > 0 && sizing <= 100
  const run = async () => {
    if (!selected || !sid) return
    if (!valid) { toast({ kind: 'error', title: 'Check your inputs', body: 'Dates, capital, position size, target and stop-loss must be valid.' }); return }
    setRunning(true); setError(null); setResult(null); setSel(null)
    try {
      const r = await api.backtest({ strategyId: sid, symbol: selected.symbol, exchange: selected.exchange, start: range.start, end: range.end, initialCapital: capital, positionPct: sizing, targetPct: target, stopPct: stop, maxHoldDays: maxHold > 0 ? maxHold : null, commissionPct: commission, slippagePct: slippage, chargesPct: charges, ambiguousBar })
      setResult(r); setPage(1); toast({ kind: 'success', title: 'Backtest complete', body: `${r.metrics.totalTrades} trades, saved to your history` })
      notify('backtests', 'Backtest finished', `${r.stock.exchange}:${r.stock.symbol}, ${r.metrics.totalTrades} trades`)
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Backtest failed.') } finally { setRunning(false) }
  }
  const strategyName = confirmed.find(s => s.id === sid)?.name ?? 'Strategy'
  const c = result ? { capital: result.params.initialCapital, start: result.params.start, end: result.params.end, symbol: result.stock.symbol, exchange: result.stock.exchange, strategyName, target: result.params.targetPct, stop: result.params.stopPct } : null
  const trades: Trade[] = useMemo(() => (result?.trades ?? []).map(t => ({
    id: `T-${t.tradeNo}`, symbol: result!.stock.symbol, strategyId: sid, strategy: strategyName, entryDate: t.entryDate, exitDate: t.exitDate, entry: t.entryPrice, exit: t.exitPrice,
    target: t.targetPrice, stop: t.stopPrice, qty: t.quantity, pnl: t.pnl, ret: t.returnPct, outcome: t.outcome as Trade['outcome'], holdDays: t.holdBars ?? t.holdDays, rulesAtEntry: result!.usedRules,
  })), [result, sid, strategyName])
  const st: Stats = useMemo(() => {
    const base = computeStats(trades), m = result?.metrics
    if (!m) return base
    return { ...base, total: m.totalTrades, wins: m.winningTrades, losses: m.losingTrades, be: m.breakevenTrades, winRate: m.winRate, lossRate: m.lossRate, targetRate: m.targetHitRate, stopRate: m.stopHitRate, net: m.netPnl, avgWin: m.avgProfit, avgLoss: m.avgLoss, maxDD: m.maxDrawdown, rr: m.riskReward ?? NaN, profitFactor: m.profitFactor ?? NaN }
  }, [trades, result])
  // Account value and drawdown come from the daily equity of the backtest, so they include open positions and match the figures above.
  const eq = useMemo(() => {
    const byTrade = new Map(equitySeries(trades, c?.capital ?? 0, bucket).map(r => [r.key, r]))
    const rows = new Map<string, { equity: number; drawdown: number }>()
    let peak = c?.capital ?? 0
    for (const d of result?.equity ?? []) {
      peak = Math.max(peak, d.equity)
      const k = bucketKey(d.date, bucket), down = peak ? -Math.round(((peak - d.equity) / peak) * 1000) / 10 : 0
      rows.set(k, { equity: Math.round(d.equity), drawdown: Math.min(rows.get(k)?.drawdown ?? 0, down) })
    }
    return [...rows.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => ({ pnl: 0, count: 0, wins: 0, losses: 0, ...byTrade.get(key), key, ...v }))
  }, [trades, result, c?.capital, bucket])
  const monthly = useMemo(() => monthlyReturns(trades, c?.capital ?? 1), [trades, c?.capital])
  const shown = useMemo(() => trades.filter(t =>
    (filter === 'All' || (filter === 'Winning' && t.pnl > 0) || (filter === 'Losing' && t.pnl < 0) || (filter === 'Target achieved' && t.outcome === 'Target Hit') || (filter === 'Stop loss triggered' && t.outcome === 'Stop Loss')) &&
    (!dr.from || t.entryDate >= dr.from) && (!dr.to || t.exitDate <= dr.to)).sort((a, b) => b.entryDate.localeCompare(a.entryDate)), [trades, filter, dr])
  const pageSize = 10, pages = Math.max(1, Math.ceil(shown.length / pageSize))
  const pie = [{ name: 'Target hit', v: st.targetHits, c: color.up }, { name: 'Stop-loss', v: st.stopHits, c: color.down }, { name: 'Other exit', v: st.total - st.targetHits - st.stopHits, c: color.quiet }]
  const label = (b: string) => bucket === 'Yearly' ? b : bucket === 'Monthly' ? new Date(b + '-01').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }) : new Date(b).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })

  const per = { Daily: 'day', Weekly: 'week', Monthly: 'month', Yearly: 'year' }[bucket]
  const x = <XAxis dataKey="key" tickFormatter={label} {...xAxis} minTickGap={34} />
  const none = Number.isNaN(st.rr) ? 'No losing trades' : undefined

  return (
    <div>
      <PageHeader title="Backtesting" sub="Run a confirmed strategy over past daily prices. This is a historical simulation, and no orders are placed." />

      <Section title="Strategy" note="Signals use the daily close. Orders fill at the next open." first>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Confirmed strategy" value={sid} onChange={setLiveStrategyId} options={confirmed.length ? confirmed.map(s => ({ value: s.id, label: s.name })) : [{ value: '', label: 'No confirmed strategies' }]} />
          <StockPicker label="Stock" value={selected} onSelect={h => selectLive({ symbol: h.symbol, exchange: h.exchange, name: h.name })} />
        </div>
      </Section>
      <Section title="Period"><DateRangeSelector value={range} onChange={setRange} /></Section>
      <Section title="Exits" note={<>Risk to reward at entry <span className="num text-ink">1 : {(target / stop).toFixed(2)}</span></>}>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
          <NumberField label="Target" value={target} onChange={setTarget} suffix="%" step={0.5} min={0.5} hint={from(own?.target, target, '%')} />
          <NumberField label="Stop-loss" value={stop} onChange={setStop} suffix="%" step={0.5} min={0.5} hint={from(own?.stop, stop, '%')} />
          <NumberField label="Longest holding, days" value={maxHold} onChange={setMaxHold} min={0} hint={from(own?.hold, maxHold, ' days') ?? '0 means no limit'} />
          <Select label="If one day hits both" value={ambiguousBar} onChange={v => setAmbiguousBar(v as 'stop' | 'target')} options={[{ value: 'stop', label: 'Stop first (cautious)' }, { value: 'target', label: 'Target first' }]} />
        </div>
      </Section>
      <Section title="Account and costs" note="Costs apply when buying and again when selling.">
        <div className="grid grid-cols-2 gap-5 md:grid-cols-5">
          <div className="col-span-2 md:col-span-1"><NumberField label="Initial capital" value={capital} onChange={setCapital} suffix="₹" step={50000} min={10000} /></div>
          <NumberField label="Position size" value={sizing} onChange={setSizing} suffix="%" min={1} max={100} />
          <NumberField label="Commission" value={commission} onChange={setCommission} suffix="%" step={0.01} />
          <NumberField label="Slippage" value={slippage} onChange={setSlippage} suffix="%" step={0.01} />
          <NumberField label="Taxes & charges" value={charges} onChange={setCharges} suffix="%" step={0.01} max={5} hint="STT, stamp duty, GST" />
        </div>
      </Section>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-5">
        <button className="btn-primary" onClick={run} disabled={running || !selected || !sid || !valid}><Busy on={running}>{running ? 'Running' : 'Run backtest'}</Busy></button>
        <p className="text-sm text-mute">{!sid ? <>You need a confirmed strategy first. <Link to="/upload" className="btn-text !text-sm">Upload one</Link></> : !selected ? 'Choose a stock to run this test.' : !valid ? 'Check the dates and values above.' : <>{strategyName} on <span className="num text-ink">{selected.exchange}:{selected.symbol}</span></>}</p>
      </div>

      <div className="mt-12" aria-live="polite">
      {running ? <div className="space-y-8"><ChartSkeleton h={92} /><ChartSkeleton h={320} /><RowsSkeleton /></div>
        : !c ? (error ? <Alert>{error}</Alert> : sid && selected ? <EmptyState title="No result yet" body="Results appear here once you run the test. Nothing is estimated in advance." /> : null)
        : trades.length === 0 ? <div className="space-y-3">{result!.warnings.map(w => <Alert key={w} tone="warn">{w}</Alert>)}<EmptyState title="No trades were triggered" body="With these rules and this period, the entry conditions were never all met on the same day. Try a longer period or another stock." /></div>
        : (<>
          <header className="border-t-2 border-ink pt-5">
            <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.018em]">{c.strategyName} on {result!.stock.name ?? c.symbol}</h2>
            <p className="mt-2 text-sm leading-relaxed text-mute"><span className="num text-ink">{c.exchange}:{c.symbol}</span> from <span className="num text-ink">{fmtDate(c.start)}</span> to <span className="num text-ink">{fmtDate(c.end)}</span>, starting with <span className="num text-ink">{inr(c.capital)}</span>, target <span className="num text-ink">{c.target}%</span>, stop-loss <span className="num text-ink">{c.stop}%</span>.</p>
          </header>
          {error && <div className="mt-4"><Alert>{error}</Alert></div>}

          <Figures className="mt-6 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <MetricCard large label="Net profit / loss" value={(st.net >= 0 ? '+' : '−') + compactInr(Math.abs(st.net))} tone={st.net >= 0 ? 'up' : 'down'} sub={pct((st.net / c.capital) * 100, 1, true) + ' on capital'} />
            <MetricCard large label="Win rate" value={pct(st.winRate)} sub={`${st.wins} won, ${st.losses} lost`} />
            <MetricCard large label="Profit factor" value={Number.isNaN(st.profitFactor) ? '—' : st.profitFactor.toFixed(2)} sub={none ?? 'gains ÷ losses'} />
            <MetricCard large label="Risk / reward" value={Number.isNaN(st.rr) ? '—' : '1 : ' + st.rr.toFixed(2)} sub={none ?? 'average win ÷ loss'} />
            <MetricCard large label="Max drawdown" value={compactInr(st.maxDD)} tone="down" sub={pct((st.maxDD / c.capital) * 100, 1) + ' of capital'} />
            <MetricCard large label="Total trades" value={String(st.total)} sub={st.be ? `${st.be} broke even` : 'all closed'} />
          </Figures>
          <Figures className="!border-t-0 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="Average profit" value={compactInr(st.avgWin)} tone="up" />
            <MetricCard label="Average loss" value={'−' + compactInr(st.avgLoss)} tone="down" />
            <MetricCard label="Loss rate" value={pct(st.lossRate)} />
            <MetricCard label="Target hit rate" value={pct(st.targetRate)} />
            <MetricCard label="Stop-loss hit rate" value={pct(st.stopRate)} />
            <MetricCard label="Fees paid" value={compactInr(result!.metrics.totalFees)} />
          </Figures>

          <Section title="Account value" note={`At the end of each ${per}, including open positions`} wide className="mt-10 !border-0 !pt-0" right={<Segmented options={['Daily', 'Weekly', 'Monthly', 'Yearly'] as const} value={bucket} onChange={setBucket} />}>
            <ChartFrame title="Equity" note={`Dashed line marks the starting ${inr(c.capital)}`} height={300}>
              <LineChart data={eq} margin={margin} syncId="equity">{grid}{x}<YAxis {...yAxis} width={66} domain={['auto', 'auto']} tickFormatter={compactInr} />
                <RTooltip content={<ChartTooltip head={label} fmt={v => inr(v)} />} /><ReferenceLine y={c.capital} stroke={color.quiet} strokeDasharray="3 3" />
                <Line type="linear" dataKey="equity" name="Equity" stroke={color.line} strokeWidth={1.75} dot={false} isAnimationActive={false} /></LineChart>
            </ChartFrame>
            <ChartFrame title="Drawdown" note="Fall from the highest value so far" height={130} className="mt-6">
              <AreaChart data={eq} margin={margin} syncId="equity">{grid}{x}<YAxis {...yAxis} width={66} tickFormatter={v => v + '%'} tickCount={3} />
                <RTooltip content={<ChartTooltip head={label} fmt={v => v + '%'} />} /><Area type="linear" dataKey="drawdown" name="Drawdown" stroke={color.down} strokeWidth={1.25} fill={color.down} fillOpacity={0.16} isAnimationActive={false} /></AreaChart>
            </ChartFrame>
          </Section>

          <Section title="Results by period" wide>
            <div className="grid gap-x-12 gap-y-10 lg:grid-cols-2">
              <ChartFrame title="Profit and loss" note={`Closed trades, per ${per}`}>
                <BarChart data={eq} margin={margin}>{grid}{x}<YAxis {...yAxis} width={60} tickFormatter={compactInr} /><RTooltip content={<ChartTooltip head={label} fmt={v => inr(v)} />} /><ReferenceLine y={0} stroke={color.quiet} />
                  <Bar dataKey="pnl" name="Profit / loss" maxBarSize={18} isAnimationActive={false}>{eq.map((d, i) => <Cell key={i} fill={d.pnl >= 0 ? color.up : color.down} />)}</Bar></BarChart>
              </ChartFrame>
              <ChartFrame title="Monthly return" note="Share of starting capital">
                <BarChart data={monthly} margin={margin}>{grid}<XAxis dataKey="month" tickFormatter={month} {...xAxis} minTickGap={34} /><YAxis {...yAxis} width={44} tickFormatter={v => v + '%'} /><RTooltip content={<ChartTooltip head={month} fmt={v => v + '%'} />} /><ReferenceLine y={0} stroke={color.quiet} />
                  <Bar dataKey="ret" name="Return" maxBarSize={18} isAnimationActive={false}>{monthly.map((d, i) => <Cell key={i} fill={d.ret >= 0 ? color.up : color.down} />)}</Bar></BarChart>
              </ChartFrame>
              <ChartFrame title="Won and lost" right={<Key items={[{ name: 'Won', color: color.up }, { name: 'Lost', color: color.down }]} />}>
                <BarChart data={eq} margin={margin}>{grid}{x}<YAxis {...yAxis} width={28} allowDecimals={false} /><RTooltip content={<ChartTooltip head={label} />} /><Bar dataKey="wins" name="Won" stackId="a" fill={color.up} maxBarSize={18} isAnimationActive={false} /><Bar dataKey="losses" name="Lost" stackId="a" fill={color.down} maxBarSize={18} isAnimationActive={false} /></BarChart>
              </ChartFrame>
              <ChartFrame title="Trades closed" note={`Per ${per}`}>
                <BarChart data={eq} margin={margin}>{grid}{x}<YAxis {...yAxis} width={28} allowDecimals={false} /><RTooltip content={<ChartTooltip head={label} />} /><Bar dataKey="count" name="Trades" fill={color.quiet} maxBarSize={18} isAnimationActive={false} /></BarChart>
              </ChartFrame>
            </div>
          </Section>
          <Section title="How trades closed"><div className="max-w-xl"><Shares items={pie} /></div></Section>

          <Section title="Trades" note="Open a trade to see its prices, dates and rules" wide>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
              <Segmented options={filters} value={filter} onChange={v => { setFilter(v); setPage(1) }} />
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-mute">Entered from<input type="date" aria-label="From" className="input num !h-8 !w-[9.5rem] !text-[13px]" value={dr.from} onChange={e => { setDr({ ...dr, from: e.target.value }); setPage(1) }} />closed by<input type="date" aria-label="To" className="input num !h-8 !w-[9.5rem] !text-[13px]" value={dr.to} onChange={e => { setDr({ ...dr, to: e.target.value }); setPage(1) }} />{(dr.from || dr.to) && <button className="btn-text" onClick={() => setDr({ from: '', to: '' })}>Clear</button>}</div>
            </div>
            {shown.length === 0 ? <EmptyState title="No trades match these filters" body="Clear the dates or choose another outcome." /> : <>
              <TradeTable trades={shown.slice((page - 1) * pageSize, page * pageSize)} onSelect={setSel} />
              <Pagination page={page} pages={pages} onChange={setPage} total={shown.length} pageSize={pageSize} /></>}
          </Section>

          <Section title="Method and data">
            <div className="max-w-[72ch] space-y-3 text-sm leading-relaxed text-mute">
              <p>Prices from {result!.data.source}, retrieved <span className="num">{new Date(result!.data.fetchedAt).toLocaleString('en-IN')}</span>. <span className="num">{result!.data.bars}</span> daily bars from <span className="num">{fmtDate(result!.data.firstBar)}</span> to <span className="num">{fmtDate(result!.data.lastBar)}</span>.</p>
              {result!.usedRules.length > 0 && <div><p>Entry rules used:</p><ul className="mt-1.5 space-y-1">{result!.usedRules.map(r => <li key={r} className="border-l-2 border-line pl-3 text-ink">{r}</li>)}</ul></div>}
              {result!.warnings.map(w => <Alert key={w} tone="warn">{w}</Alert>)}
            </div>
          </Section>
        </>)}
      </div>
      <TradeDrawer historical trade={sel} onClose={() => setSel(null)} />
    </div>
  )
}
const month = (m: string) => new Date(m + '-01').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
