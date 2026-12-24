import { useEffect, useMemo, useState } from 'react'
import { Activity, Loader2, Play, RefreshCw } from 'lucide-react'
import { PageHeader, Card, EmptyState } from '../components/ui/primitives'
import { StockPicker } from '../components/StockPicker'
import { api, ApiError, type PaperPosition } from '../lib/api'
import { useApp, type LiveStock } from '../context/AppContext'
import { fmtDate, inr, pct } from '../lib/utils'

export default function PaperTrading() {
  const { liveStrategies, selected: appSelected, toast } = useApp()
  const confirmed = useMemo(() => liveStrategies.filter(s => s.status === 'confirmed'), [liveStrategies])
  const [strategyId, setStrategyId] = useState('')
  const [stock, setStock] = useState<LiveStock | null>(appSelected)
  const [positions, setPositions] = useState<PaperPosition[]>([])
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = async () => {
    setLoading(true)
    try { setPositions((await api.paperPositions()).positions); setError(null) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Could not load paper positions.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void refresh() }, [])
  useEffect(() => { if (!confirmed.some(s => s.id === strategyId)) setStrategyId(confirmed[0]?.id ?? '') }, [confirmed, strategyId])

  const run = async () => {
    if (!strategyId || !stock) return
    setBusy(true); setError(null)
    try {
      const result = await api.runPaperTrading({ strategyId, symbol: stock.symbol, exchange: stock.exchange, capital: 100_000, positionPct: 20, commissionPct: 0.1, slippagePct: 0.05 })
      toast({ kind: 'success', title: result.action, body: `${result.stock.exchange}:${result.stock.symbol} · latest price ${result.quote.price === null ? 'unavailable' : inr(result.quote.price, 2)}${result.quoteTime ? ` (${fmtDate(result.quoteTime)}, may be delayed)` : ' (may be delayed)'}` })
      await refresh()
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Paper evaluation failed.') }
    finally { setBusy(false) }
  }

  return <div className="space-y-6">
    <PageHeader title="Paper Trading" sub="Evaluate confirmed strategy rules against daily indicators and the latest available price. Only virtual positions are recorded." />
    <Card className="p-5">
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <div><label className="label" htmlFor="paper-strategy">Confirmed strategy</label><select id="paper-strategy" className="input" value={strategyId} onChange={e => setStrategyId(e.target.value)}><option value="">Select a confirmed strategy</option>{confirmed.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <StockPicker value={stock} onSelect={h => setStock({ symbol: h.symbol, exchange: h.exchange, name: h.name })} label="Stock to monitor" />
        <button className="btn-primary" disabled={busy || !strategyId || !stock} onClick={() => void run()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}Evaluate now</button>
      </div>
      <p className="mt-3 text-xs text-mute">Each click checks the latest quote and daily candle. Prices come from Twelve Data and may be delayed. No broker orders are sent.</p>
    </Card>
    {error && <div role="alert" className="rounded-lg border border-down/30 bg-down/10 p-4 text-sm text-down">{error}</div>}
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Paper position history</h2><button className="btn-ghost !p-2" onClick={() => void refresh()} aria-label="Refresh positions"><RefreshCw size={16} /></button></div>
      {loading ? <div className="py-8 text-center text-sm text-mute"><Loader2 className="mr-2 inline animate-spin" size={16} />Loading positions…</div> : positions.length === 0 ? <EmptyState icon={<Activity size={24} />} title="No paper positions yet" body="Choose a confirmed strategy and stock, then evaluate it." /> : <div className="overflow-x-auto"><table className="w-full text-left text-[13px]"><thead><tr className="border-y border-line bg-panel/60 text-[11px] uppercase tracking-[0.06em] text-mute [&>th]:whitespace-nowrap [&>th]:font-medium"><th className="p-3">Stock</th><th className="p-3">Strategy</th><th className="p-3">Entry</th><th className="p-3">Latest</th><th className="p-3">Quantity</th><th className="p-3">P/L</th><th className="p-3">State</th><th className="p-3">Exit</th></tr></thead><tbody>{positions.map(p => { const value = p.pnl ?? (+p.last_price - +p.entry_price) * p.quantity - +p.entry_fee; return <tr key={p.id} className="whitespace-nowrap border-b border-line/60 transition-colors duration-150 last:border-0 hover:bg-elev/50"><td className="p-3 font-semibold">{p.stocks?.exchange}:{p.stocks?.symbol}</td><td className="p-3">{p.strategies?.name ?? 'Strategy'}</td><td className="num p-3">{fmtDate(p.entry_date)} · {inr(+p.entry_price)}</td><td className="num p-3">{inr(+p.last_price)}</td><td className="num p-3">{p.quantity}</td><td className={`num p-3 font-semibold ${value >= 0 ? 'text-up' : 'text-down'}`}>{pct((value / (+p.entry_price * p.quantity)) * 100, 2, true)}</td><td className="p-3">{p.status === 'open' ? 'Open' : 'Closed'}</td><td className="p-3">{p.exit_reason ?? '—'}</td></tr>})}</tbody></table></div>}
    </Card>
  </div>
}
