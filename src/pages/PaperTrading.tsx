import { useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Alert, Badge, EmptyState, PageHeader, RowsSkeleton, Section, Select } from '../components/ui/primitives'
import { Busy } from '../components/rules'
import { StockPicker } from '../components/StockPicker'
import { api, ApiError, type PaperPosition } from '../lib/api'
import { useApp, type LiveStock } from '../context/AppContext'
import { cn, fmtDate, inr, pct, tone } from '../lib/utils'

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
      toast({ kind: 'success', title: result.action, body: `${result.stock.exchange}:${result.stock.symbol}, latest price ${result.quote.price === null ? 'unavailable' : inr(result.quote.price, 2)}${result.quoteTime ? ` (${fmtDate(result.quoteTime)}, may be delayed)` : ' (may be delayed)'}` })
      await refresh()
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Paper evaluation failed.') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Paper Trading" sub="Follow a confirmed strategy with virtual positions. Each check uses daily indicators and the latest available price. No broker orders are sent." />
      <Section title="New check" note="Uses ₹1,00,000 with 20% per position" first>
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Confirmed strategy" value={strategyId} onChange={setStrategyId} options={[{ value: '', label: 'Select a confirmed strategy' }, ...confirmed.map(s => ({ value: s.id, label: s.name }))]} />
          <StockPicker value={stock} onSelect={h => setStock({ symbol: h.symbol, exchange: h.exchange, name: h.name })} label="Stock to monitor" />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3"><button className="btn-primary" disabled={busy || !strategyId || !stock} onClick={() => void run()}><Busy on={busy}>Evaluate now</Busy></button><p className="text-sm text-mute">Prices come from Twelve Data and may be delayed.</p></div>
      </Section>
      {error && <div className="mb-8"><Alert>{error}</Alert></div>}
      <Section title="Positions" wide right={<button className="btn-icon" onClick={() => void refresh()} aria-label="Refresh positions"><RefreshCw size={15} /></button>}>
        {loading ? <RowsSkeleton rows={3} /> : positions.length === 0 ? <EmptyState title="No paper positions yet" body="Choose a confirmed strategy and a stock, then evaluate it. A position opens only when every entry rule is met." /> : (
          <div className="overflow-x-auto"><table className="w-full"><thead><tr><th className="th">Stock</th><th className="th hidden md:table-cell">Strategy</th><th className="th hidden sm:table-cell">Opened</th><th className="th hidden !text-right sm:table-cell">Entry</th><th className="th hidden !text-right lg:table-cell">Latest</th><th className="th hidden !text-right lg:table-cell">Quantity</th><th className="th !text-right">Profit / loss</th><th className="th">State</th><th className="th hidden lg:table-cell">Closed by</th></tr></thead>
            <tbody>{positions.map(p => { const value = p.pnl ?? (+p.last_price - +p.entry_price) * p.quantity - +p.entry_fee; return (
              <tr key={p.id}><td className="td num">{p.stocks?.exchange}:{p.stocks?.symbol}</td><td className="td hidden max-w-[220px] truncate text-mute md:table-cell">{p.strategies?.name ?? 'Strategy'}</td><td className="td num hidden text-mute sm:table-cell">{fmtDate(p.entry_date)}</td><td className="td num hidden text-right sm:table-cell">{inr(+p.entry_price)}</td><td className="td num hidden text-right lg:table-cell">{inr(+p.last_price)}</td><td className="td num hidden text-right lg:table-cell">{p.quantity}</td>
                <td className={cn('td num text-right font-medium', tone(value))}>{pct((value / (+p.entry_price * p.quantity)) * 100, 2, true)}</td><td className="td"><Badge tone={p.status === 'open' ? 'brand' : 'neutral'} dot>{p.status === 'open' ? 'Open' : 'Closed'}</Badge></td><td className="td hidden text-mute lg:table-cell">{p.exit_reason ?? '—'}</td></tr>) })}</tbody></table></div>
        )}
      </Section>
    </div>
  )
}
