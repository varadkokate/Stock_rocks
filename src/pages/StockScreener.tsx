import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Area, Bar, ComposedChart, Line, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { Search, Star } from 'lucide-react'
import { useApp, type LiveStock } from '../context/AppContext'
import { api, ApiError, type Candle, type SymbolHit } from '../lib/api'
import { Alert, ChartSkeleton, Choice, EmptyState, ErrorState, Figures, MetricCard, PageHeader, RowsSkeleton, Section, Segmented } from '../components/ui/primitives'
import { ChartTooltip, color, grid, margin, xAxis, yAxis } from '../components/charts'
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

  const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: range === '5Y' ? '2-digit' : undefined })
  const star = (h: LiveStock) => <button type="button" onClick={() => toggleWatch(h)} aria-label={isWatched(h) ? `Remove ${h.symbol} from watchlist` : `Add ${h.symbol} to watchlist`} aria-pressed={isWatched(h)} className={cn('btn-icon !h-8 !w-8', isWatched(h) && '!text-brand')}><Star size={15} fill={isWatched(h) ? 'currentColor' : 'none'} strokeWidth={1.6} /></button>

  return (
    <div>
      <PageHeader title="Stock Search" sub="Find a listed stock, look at its past prices, then use it in an analysis or a backtest." />
      <div className="relative"><Search size={18} className="absolute left-0 top-1/2 -translate-y-1/2 text-faint" /><input className="h-12 w-full border-b border-faint bg-transparent pl-8 text-lg outline-none transition-colors duration-150 placeholder:text-mute focus:border-brand" placeholder="Company name or ticker" value={q} onChange={e => setQ(e.target.value)} aria-label="Search stocks" /></div>
      {(recent.length > 0 || watch.length > 0) && !q && (
        <dl className="mt-5 space-y-3 text-[13px]">
          {recent.length > 0 && <div className="flex flex-wrap items-center gap-2"><dt className="w-20 text-mute">Recent</dt>{recent.map(s => <dd key={key(s)}><Choice on={!!selected && key(selected) === key(s)} onClick={() => choose(s)}><span className="num">{key(s)}</span></Choice></dd>)}</div>}
          {watch.length > 0 && <div className="flex flex-wrap items-center gap-2"><dt className="w-20 text-mute">Watchlist</dt>{watch.map(s => <dd key={key(s)}><Choice on={!!selected && key(selected) === key(s)} onClick={() => choose(s)}><span className="num">{key(s)}</span></Choice></dd>)}</div>}
        </dl>
      )}
      {err && <div className="mt-6"><ErrorState title="Search failed" body={err} /></div>}
      {busy && <RowsSkeleton rows={3} />}
      {!busy && searched && !err && hits.length === 0 && <p className="mt-6 text-sm text-mute">Nothing found for “{q}”. Check the spelling, or try the ticker.</p>}
      {hits.length > 0 && !busy && (
        <ul className="mt-2">{hits.map(h => (
          <li key={key(h)} className="flex items-center gap-4 border-b border-line py-3">
            <span className="num w-28 shrink-0 text-[13px]">{key(h)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{h.name}</span><span className="block truncate text-[13px] text-mute">{[h.country, h.instrument_type, h.currency].filter(Boolean).join(', ')}</span></span>
            {star(h)}<button className="btn-ghost btn-sm" onClick={() => choose(h)}>Select</button>
          </li>
        ))}</ul>
      )}

      {selected ? (
        <section className="mt-12 border-t-2 border-ink pt-5" aria-label="Selected stock">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h2 className="text-[22px] font-semibold leading-tight tracking-[-0.018em]">{selected.name ?? selected.symbol}</h2><p className="mt-1.5 flex items-center gap-2 text-sm text-mute"><span className="num">{key(selected)}</span>{data?.stock.currency && <span>in {data.stock.currency}</span>}{star(selected)}</p></div>
            <button className="btn-primary" onClick={() => nav('/analysis')}>Analyze with a strategy</button>
          </div>
          {dLoading ? <div className="mt-6"><ChartSkeleton h={420} /></div> : dErr ? <div className="mt-6"><ErrorState title="Price data unavailable" body={dErr} /></div> : data && stats ? (<>
            <Figures className="mt-6 grid-cols-2 md:grid-cols-4">
              <MetricCard large label="Last close" value={stats.last.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })} sub={fmtDate(stats.last.date)} />
              <MetricCard large label="Change" value={`${stats.change >= 0 ? '+' : '−'}${Math.abs(stats.change).toFixed(2)}%`} tone={stats.change >= 0 ? 'up' : 'down'} sub={`over ${range}`} />
              <MetricCard large label="Period high" value={stats.hi.toLocaleString('en-IN', { maximumFractionDigits: 2 })} sub={`low ${stats.lo.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} />
              <MetricCard large label="Average volume" value={Math.round(stats.vol).toLocaleString('en-IN')} sub="shares a day" />
            </Figures>
            <div className="mb-3 mt-8 flex flex-wrap items-baseline justify-between gap-3"><h3 className="text-sm font-medium">Daily close <span className="ml-2 font-normal text-mute">Completed days only</span></h3><Segmented options={['1M', '3M', '6M', '1Y', '5Y'] as const} value={range} onChange={setRange} /></div>
            <div className="h-[320px]"><ResponsiveContainer><ComposedChart data={data.candles} margin={margin}>
              {settings.showGrid && grid}<XAxis dataKey="date" tickFormatter={day} {...xAxis} minTickGap={44} />
              <YAxis yAxisId="p" domain={['auto', 'auto']} {...yAxis} width={52} tickFormatter={v => Math.round(v).toLocaleString('en-IN')} /><YAxis yAxisId="v" orientation="right" hide domain={[0, (m: number) => m * 4]} />
              <RTooltip content={<ChartTooltip head={d => fmtDate(d)} fmt={(v, n) => n === 'Volume' ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2)} />} />
              {settings.showVolume && <Bar yAxisId="v" dataKey="volume" name="Volume" fill={color.quiet} fillOpacity={0.4} isAnimationActive={false} />}
              {settings.chartType === 'Area' ? <Area yAxisId="p" type="linear" dataKey="close" name="Close" stroke={color.line} strokeWidth={1.75} fill={color.line} fillOpacity={0.08} dot={false} isAnimationActive={false} /> : <Line yAxisId="p" type="linear" dataKey="close" name="Close" stroke={color.line} strokeWidth={1.75} dot={false} isAnimationActive={false} />}
            </ComposedChart></ResponsiveContainer></div>
            <p className="t-note mt-4">Prices from {data.source}, retrieved <span className="num">{new Date(data.fetchedAt).toLocaleString('en-IN')}</span>. <span className="num">{data.candles.length}</span> daily bars{data.fromCache ? ', from saved data' : ''}.</p>
            {data.gaps.length > 0 && <div className="mt-3"><Alert tone="warn">{data.gaps.length} gap(s) in the price history</Alert></div>}
          </>) : <div className="mt-6"><EmptyState title="No price data" body="No prices were returned for this period." /></div>}
        </section>
      ) : !q && <div className="mt-10"><EmptyState title="No stock selected" body="Search above and press Select. The stock then appears here and in your tests." /></div>}
    </div>
  )
}
