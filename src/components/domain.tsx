import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { ArrowDown, ArrowUp, Check, Eye, Star, Target, ShieldAlert, Timer } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { priceSeries, type Stock, type Trade } from '../data/mock'
import { Badge, ChartTooltip, Delta, outcomeTone } from './ui/primitives'
import { Drawer } from './ui/overlays'
import { cn, fmtDate, inr, pct, rng, hash, signed, tone } from '../lib/utils'

export function Sparkline({ symbol, up, w = 96, h = 32 }: { symbol: string; up: boolean; w?: number; h?: number }) {
  const pts = useMemo(() => priceSeries(symbol, 40).map(p => p.price), [symbol])
  const min = Math.min(...pts), max = Math.max(...pts)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * w},${h - ((p - min) / (max - min || 1)) * (h - 4) - 2}`).join(' ')
  return <svg width={w} height={h} aria-hidden><path d={d} fill="none" stroke={up ? 'rgb(var(--up))' : 'rgb(var(--down))'} strokeWidth={1.5} strokeLinejoin="round" /></svg>
}

export function StockCard({ stock, selected, watched, onSelect, onWatch, delay = 0 }: { stock: Stock; selected?: boolean; watched?: boolean; onSelect: () => void; onWatch?: () => void; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.3 }} className={cn('surface relative p-4 transition', selected ? 'border-brand' : 'hover:border-brand/40')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><span className="num rounded bg-elev px-1.5 py-0.5 text-[11px] font-semibold text-brand">{stock.exchange}:{stock.symbol}</span></div>
          <h4 className="mt-1.5 truncate text-[15px] font-semibold">{stock.name}</h4>
          <p className="truncate text-xs text-mute">{stock.sector}</p>
        </div>
        {onWatch && <button onClick={onWatch} aria-label="Toggle watchlist" className={cn('rounded-md p-1.5 transition hover:bg-elev', watched ? 'text-warn' : 'text-mute')}><Star size={16} fill={watched ? 'currentColor' : 'none'} /></button>}
      </div>
      <div className="mt-4 flex items-end justify-between">
        <div>
          <div className="num text-xl font-semibold">{inr(stock.price, 2)}</div>
          <Delta v={stock.change} />
        </div>
        <Sparkline symbol={stock.symbol} up={stock.change >= 0} />
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-mute">
        <span>Mkt cap <b className="num text-ink">₹{(stock.mcap / 1e5).toFixed(2)} L Cr</b></span>
        <button className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition', selected ? 'bg-accent text-white' : 'bg-elev text-ink hover:bg-accent hover:text-white')} onClick={onSelect}>
          {selected ? <><Check size={12} />Selected</> : 'Select'}
        </button>
      </div>
      <div className="absolute right-3 top-3 hidden"><span /></div>
      <span className="mt-2 block text-[9px] font-semibold uppercase tracking-widest text-warn/80">Simulated demo price</span>
    </motion.div>
  )
}

export const outcomeIcon = (o: string) => o === 'Target Hit' ? <Target size={12} /> : o === 'Stop Loss' ? <ShieldAlert size={12} /> : <Timer size={12} />

export function TradeTable({ trades, onSelect, sort, onSort }: { trades: Trade[]; onSelect: (t: Trade) => void; sort?: { key: string; dir: 1 | -1 }; onSort?: (k: string) => void }) {
  const cols: [string, string][] = [['id', 'Trade ID'], ['symbol', 'Stock'], ['entryDate', 'Entry date'], ['exitDate', 'Exit date'], ['entry', 'Entry ₹'], ['exit', 'Exit ₹'], ['target', 'Target ₹'], ['stop', 'Stop ₹'], ['pnl', 'P/L'], ['ret', 'Return'], ['outcome', 'Outcome']]
  const numeric = new Set(['entry', 'exit', 'target', 'stop', 'pnl', 'ret'])
  return (
    <div className="overflow-x-auto">
      <table className="w-full [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
        <thead className="border-y border-line bg-panel/60">
          <tr>{cols.map(([k, l]) => (
            <th key={k} className={cn('th', numeric.has(k) && '!text-right', onSort && 'cursor-pointer select-none hover:text-ink')} onClick={() => onSort?.(k)} aria-sort={sort?.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
              <span className="inline-flex items-center gap-1">{l}{sort?.key === k && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}</span>
            </th>
          ))}<th className="th" /></tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {trades.map(t => (
            <tr key={t.id + t.entryDate} onClick={() => onSelect(t)} className="cursor-pointer transition-colors duration-150 hover:bg-elev/50">
              <td className="td num font-medium text-brand">{t.id}</td>
              <td className="td font-semibold">{t.symbol}</td>
              <td className="td num text-mute">{fmtDate(t.entryDate)}</td>
              <td className="td num text-mute">{fmtDate(t.exitDate)}</td>
              <td className="td num text-right">{inr(t.entry, 2)}</td>
              <td className="td num text-right">{inr(t.exit, 2)}</td>
              <td className="td num text-right text-mute">{inr(t.target, 2)}</td>
              <td className="td num text-right text-mute">{inr(t.stop, 2)}</td>
              <td className={cn('td num text-right font-semibold', tone(t.pnl))}>{signed(Math.round(t.pnl))}</td>
              <td className={cn('td num text-right', tone(t.ret))}>{pct(t.ret, 2, true)}</td>
              <td className="td"><Badge tone={outcomeTone(t.outcome)}>{outcomeIcon(t.outcome)}{t.outcome}</Badge></td>
              <td className="td text-mute"><Eye size={15} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TradeDrawer({ trade, onClose, historical }: { trade: Trade | null; onClose: () => void; /** The trade comes from a real backtest, so nothing invented may be shown. */ historical?: boolean }) {
  const path = useMemo(() => {
    if (!trade || historical) return []
    const r = rng(hash(trade.id + trade.entryDate))
    const n = Math.max(trade.holdDays, 3)
    let p = trade.entry
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n
      p = i === n ? trade.exit : trade.entry + (trade.exit - trade.entry) * t + (r() - 0.5) * (trade.entry * 0.012) * (1 - t * 0.5)
      return { day: `D${i}`, price: +p.toFixed(2) }
    })
  }, [trade, historical])
  return (
    <Drawer open={!!trade} onClose={onClose} width="max-w-lg" title={trade ? `Trade ${trade.id}` : ''}
      subtitle={trade && <span className="flex items-center gap-2">{trade.symbol} · {trade.strategy}</span>}>
      {trade && (
        <div className="space-y-6">
          <div className="rounded-xl border border-line bg-elev/40 p-4">
            <div className="flex items-center justify-between"><Badge tone={outcomeTone(trade.outcome)}>{outcomeIcon(trade.outcome)}{trade.outcome}</Badge><span className="text-[10px] font-semibold tracking-wider text-warn">{historical ? 'BACKTEST' : 'SIMULATED'}</span></div>
            <div className={cn('num mt-3 text-3xl font-semibold', tone(trade.pnl))}>{signed(Math.round(trade.pnl))}</div>
            <div className={cn('num text-sm', tone(trade.ret))}>{pct(trade.ret, 2, true)} return · {trade.qty} shares</div>
          </div>
          {!historical && <div className="h-48">
            <ResponsiveContainer>
              <AreaChart data={path} margin={{ left: -10, right: 8, top: 8 }}>
                <defs><linearGradient id="td" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgb(var(--brand))" stopOpacity={0.22} /><stop offset="100%" stopColor="rgb(var(--brand))" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid stroke="rgb(var(--line))" fill="rgb(var(--panel))" fillOpacity={0.6} vertical={false} />
                <XAxis dataKey="day" tick={{ fill: 'rgb(var(--mute))', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis domain={[(d: number) => Math.min(d, trade.stop) * 0.995, (d: number) => Math.max(d, trade.target) * 1.005]} tick={{ fill: 'rgb(var(--mute))', fontSize: 10 }} axisLine={false} tickLine={false} width={56} tickFormatter={v => Math.round(v).toString()} />
                <RTooltip content={<ChartTooltip fmt={v => inr(v, 2)} />} />
                <ReferenceLine y={trade.target} stroke="rgb(var(--up))" strokeDasharray="4 4" label={{ value: 'Target', fill: 'rgb(var(--up))', fontSize: 10, position: 'insideTopRight' }} />
                <ReferenceLine y={trade.stop} stroke="rgb(var(--down))" strokeDasharray="4 4" label={{ value: 'Stop', fill: 'rgb(var(--down))', fontSize: 10, position: 'insideBottomRight' }} />
                <Area type="monotone" dataKey="price" name="Price" stroke="rgb(var(--brand))" strokeWidth={1.75} fill="url(#td)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>}
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([['Entry date', fmtDate(trade.entryDate)], ['Exit date', fmtDate(trade.exitDate)], ['Entry price', inr(trade.entry, 2)], ['Exit price', inr(trade.exit, 2)], ['Target', inr(trade.target, 2)], ['Stop loss', inr(trade.stop, 2)], ['Holding period', `${trade.holdDays} ${historical ? 'trading ' : ''}day${trade.holdDays === 1 ? '' : 's'}`], ['Position value', inr(trade.entry * trade.qty)]] as [string, string][]).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-line p-3"><dt className="text-xs text-mute">{k}</dt><dd className="num mt-0.5 font-semibold">{v}</dd></div>
            ))}
          </dl>
          <div>
            <h4 className="mb-2 text-sm font-semibold">Rules evaluated at entry</h4>
            <ul className="space-y-1.5">{trade.rulesAtEntry.map(r => <li key={r} className="flex items-center gap-2 text-sm text-mute"><Check size={14} className="text-up" />{r}</li>)}</ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Trade timeline</h4>
            <ol className="relative space-y-4 border-l border-line pl-5 text-sm">
              {[[`Entry signal — all rules satisfied`, trade.entryDate], [`Order filled at ${inr(trade.entry, 2)}`, trade.entryDate], [trade.outcome === 'Target Hit' ? 'Target reached — position closed' : trade.outcome === 'Stop Loss' ? 'Stop-loss triggered — position closed' : trade.outcome === ('Signal Exit' as string) ? 'Exit rule met — position closed' : trade.outcome === ('End of Data' as string) ? 'End of the test period — position closed' : 'Time-based exit — position closed', trade.exitDate]].map(([l, d], i) => (
                <li key={i} className="relative"><span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full border-2 border-brand bg-panel" /><div className="font-semibold">{l}</div><div className="num text-xs text-mute">{fmtDate(d)}</div></li>
              ))}
            </ol>
          </div>
          <p className="rounded-lg border border-warn/25 bg-warn/5 p-3 text-xs text-warn">{historical ? 'Historical simulation on daily prices. No order was placed, and past results do not predict future returns.' : 'Demo only: this trade was generated by a placeholder simulator, not a real backtest.'}</p>
        </div>
      )}
    </Drawer>
  )
}
