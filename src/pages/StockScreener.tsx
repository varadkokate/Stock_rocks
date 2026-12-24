import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Area, AreaChart, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { CandlestickChart, Clock, Database, Search, SearchX, Star } from 'lucide-react'
import { useApp, type LiveStock } from '../context/AppContext'
import { api, ApiError, type Candle, type SymbolHit } from '../lib/api'
import { Badge, Card, CardHeader, ChartSkeleton, ChartTooltip, Delta, EmptyState, ErrorState, MetricCard, PageHeader, Segmented } from '../components/ui/primitives'
import { cn, fmtDate, iso } from '../lib/utils'
import { useAuth } from '../context/AuthContext'

const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T } catch { return d } }
const key = (s: LiveStock) => `${s.exchange}:${s.symbol}`

export default function StockScreener() {
  const { selected, selectLive, toast, settings } = useApp()
  const nav = useNavigate()
  const uid = useAuth().user?.id ?? ''
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SymbolHit[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [searched, setSearched] = useState(false)
  const [recent, setRecent] = useState<LiveStock[]>(() => read(`q.recent.${uid}`, []))
  const [watch, setWatch] = useState<LiveStock[]>(() => read(`q.watch.${uid}`, []))
  const [range, setRange] = useState<'1M' | '3M' | '6M' | '1Y' | '5Y'>('6M')
  const [data, setData] = useState<Awaited<ReturnType<typeof api.prices>> | null>(null); const [dErr, setDErr] = useState<string | null>(null); const [dLoading, setDLoading] = useState(false)

  useEffect(() => {
    const t = q.trim()
    if (!t) { setHits([]); setSearched(false); setErr(null); return }
    const id = setTimeout(async () => {
      setBusy(true)
      try { const r = await api.searchStocks(t); setHits([...r.results].sort((a, b) => Number(b.exchange === settings.exchange) - Number(a.exchange === settings.exchange))); setErr(null) } catch (e) { setErr(e instanceof ApiError ? e.message : 'Search failed'); setHits([]) } finally { setBusy(false); setSearched(true) }
    }, 350)
    return () => clearTimeout(id)
  }, [q, settings.exchange])

  const days = { '1M': 31, '3M': 92, '6M': 183, '1Y': 366, '5Y': 1830 }[range]
  useEffect(() => {
    if (!selected) { setData(null); return }
    let live = true
    setDLoading(true); setDErr(null)
    const end = new Date(), start = new Date(end.getTime() - days * 864e5)
    api.prices(selected.exchange, selected.symbol, iso(start), iso(end)).then(r => live && setData(r)).catch(e => { if (live) { setData(null); setDErr(e instanceof ApiError ? e.message : 'Failed to load prices') } }).finally(() => live && setDLoading(false))
    return () => { live = false }
  }, [selected, days])

  const choose = (h: LiveStock) => {
    selectLive({ symbol: h.symbol, exchange: h.exchange, name: h.name })
    setRecent(r => { const n = [{ symbol: h.symbol, exchange: h.exchange, name: h.name }, ...r.filter(x => key(x) !== key(h))].slice(0, 8); localStorage.setItem(`q.recent.${uid}`, JSON.stringify(n)); return n })
    toast({ kind: 'success', title: `${h.name ?? h.symbol} selected`, body: `${h.exchange}:${h.symbol}` })
  }
  const toggleWatch = (h: LiveStock) => setWatch(w => { const n = w.some(x => key(x) === key(h)) ? w.filter(x => key(x) !== key(h)) : [...w, { symbol: h.symbol, exchange: h.exchange, name: h.name }]; localStorage.setItem(`q.watch.${uid}`, JSON.stringify(n)); return n })
  const isWatched = (h: LiveStock) => watch.some(x => key(x) === key(h))

  const stats = useMemo(() => {
    const c: Candle[] = data?.candles ?? []
    if (c.length < 2) return null
    const last = c[c.length - 1], first = c[0]
    return { last, first, change: ((last.close - first.close) / first.close) * 100, hi: Math.max(...c.map(x => x.high)), lo: Math.min(...c.map(x => x.low)), vol: c.filter(x => x.volume).reduce((a, x) => a + (x.volume ?? 0), 0) / Math.max(1, c.filter(x => x.volume).length) }
  }, [data])

  return (
    <div className="space-y-6">
      <PageHeader title="Stock Search" sub="Search any listed symbol covered by your market-data plan, select it, and inspect real historical prices." actions={<Badge tone="cyan"><Database size={11} />Twelve Data</Badge>} />
      <Card glow className="!overflow-visible">
        <div className="relative"><Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-brand" /><input className="input !py-3.5 !pl-12 !text-base" placeholder="Search by company name or ticker — e.g. “Reliance” or “TCS”" value={q} onChange={e => setQ(e.target.value)} aria-label="Search stocks" /></div>
        {recent.length > 0 && <div className="mt-4"><div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-mute"><Clock size={12} />Recently selected</div><div className="flex flex-wrap gap-2">{recent.map(s => <button key={key(s)} onClick={() => choose(s)} className="rounded-md border border-line bg-elev/40 px-3 py-1 text-xs font-semibold hover:border-brand/50">{key(s)}</button>)}</div></div>}
      </Card>

      {err && <ErrorState title="Search failed" body={err} />}
      {busy && <ChartSkeleton h={90} />}
      {!busy && searched && !err && hits.length === 0 && <EmptyState icon={<SearchX size={26} />} title="No matches" body={`Nothing found for “${q}”. Check the spelling or try the ticker symbol.`} />}
      {hits.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {hits.map(h => (
            <div key={key(h)} className={cn('surface flex items-center justify-between gap-3 p-4 transition', selected && key(selected) === key(h) ? 'border-brand' : 'hover:border-brand/40')}>
              <div className="min-w-0"><span className="num rounded bg-elev px-1.5 py-0.5 text-[11px] font-semibold text-brand">{h.exchange}:{h.symbol}</span><div className="mt-1.5 truncate font-semibold">{h.name}</div><div className="truncate text-xs text-mute">{[h.country, h.instrument_type, h.currency].filter(Boolean).join(' · ')}</div></div>
              <div className="flex shrink-0 items-center gap-1"><button onClick={() => toggleWatch(h)} aria-label="Toggle watchlist" className={cn('rounded-md p-1.5 hover:bg-elev', isWatched(h) ? 'text-warn' : 'text-mute')}><Star size={16} fill={isWatched(h) ? 'currentColor' : 'none'} /></button><button className="btn-ghost !px-3 !py-1.5 !text-xs" onClick={() => choose(h)}>Select</button></div>
            </div>
          ))}
        </div>
      )}
      {watch.length > 0 && !q && <Card><CardHeader title="Watchlist" /><div className="flex flex-wrap gap-2">{watch.map(s => <button key={key(s)} onClick={() => choose(s)} className="flex items-center gap-1.5 rounded-md border border-line bg-elev/40 px-3 py-1.5 text-xs font-semibold hover:border-brand/50"><Star size={11} className="text-warn" fill="currentColor" />{key(s)}<span className="text-mute">{s.name}</span></button>)}</div></Card>}

      {selected ? (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><span className="rounded-md bg-brand/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-brand">Selected stock</span><h2 className="mt-2 text-2xl font-semibold">{selected.name ?? selected.symbol}</h2><div className="num mt-1 text-sm font-semibold text-mute">{key(selected)}{data?.stock.currency ? ` · ${data.stock.currency}` : ''}</div></div>
            <button className="btn-primary" onClick={() => nav('/analysis')}><CandlestickChart size={15} />Analyze with a strategy</button>
          </div>
          <div className="mt-5 flex items-center justify-between"><span className="text-sm font-semibold">Daily closing price <span className="font-normal text-mute">· completed days only</span></span><Segmented options={['1M', '3M', '6M', '1Y', '5Y'] as const} value={range} onChange={setRange} size="sm" /></div>
          {dLoading ? <div className="mt-3"><ChartSkeleton h={320} /></div> : dErr ? <div className="mt-3"><ErrorState title="Price data unavailable" body={dErr} /></div> : data && stats ? (<>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <MetricCard label="Last close" value={stats.last.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })} sub={fmtDate(stats.last.date)} />
              <MetricCard label={`Change (${range})`} value={`${stats.change >= 0 ? '+' : ''}${stats.change.toFixed(2)}%`} tone={stats.change >= 0 ? 'up' : 'down'} />
              <MetricCard label="Period high / low" value={`${stats.hi.toFixed(2)} / ${stats.lo.toFixed(2)}`} />
              <MetricCard label="Avg volume" value={Math.round(stats.vol).toLocaleString('en-IN')} />
            </div>
            <div className="mt-4 h-[320px]"><ResponsiveContainer><ComposedChart data={data.candles} margin={{ left: 0, right: 8, top: 8 }}>
              <defs><linearGradient id="px" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgb(var(--cyan))" stopOpacity={0.22} /><stop offset="100%" stopColor="rgb(var(--cyan))" stopOpacity={0} /></linearGradient></defs>
              {settings.showGrid && <CartesianGrid stroke="rgb(var(--line))" fill="rgb(var(--panel))" fillOpacity={0.6} vertical={false} />}
              <XAxis dataKey="date" tickFormatter={d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: range === '5Y' ? '2-digit' : undefined })} tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }} axisLine={{ stroke: 'rgb(var(--line))' }} tickLine={false} minTickGap={40} />
              <YAxis yAxisId="p" domain={['auto', 'auto']} tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }} axisLine={false} tickLine={false} width={60} tickFormatter={v => Math.round(v).toLocaleString('en-IN')} />
              <YAxis yAxisId="v" orientation="right" hide domain={[0, (m: number) => m * 4]} />
              <RTooltip content={<ChartTooltip fmt={(v, n) => n === 'Volume' ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2)} />} />
              {settings.showVolume && <Bar yAxisId="v" dataKey="volume" name="Volume" fill="rgb(var(--brand))" fillOpacity={0.25} />}
              {settings.chartType === 'Area' ? <Area yAxisId="p" dataKey="close" name="Close" stroke="rgb(var(--cyan))" strokeWidth={1.75} fill="url(#px)" dot={false} isAnimationActive={data.candles.length < 800} /> : <Line yAxisId="p" dataKey="close" name="Close" stroke="rgb(var(--cyan))" strokeWidth={2} dot={false} isAnimationActive={data.candles.length < 800} />}
            </ComposedChart></ResponsiveContainer></div>
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute"><span>Source: <b className="text-ink">{data.source}</b></span><span>Data retrieved: <b className="num text-ink">{new Date(data.fetchedAt).toLocaleString()}</b></span><span>{data.candles.length} daily bars{data.fromCache ? ' (served from cache)' : ''}</span>{data.gaps.length > 0 && <span className="text-warn">{data.gaps.length} gap(s) in history</span>}</p>
          </>) : <div className="mt-3"><EmptyState title="No price data" body="No bars were returned for this period." /></div>}
        </Card>
      ) : <EmptyState icon={<Search size={26} />} title="No stock selected" body="Search above and press Select to inspect prices and use the stock in analysis and backtests." />}
    </div>
  )
}
