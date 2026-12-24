import { useMemo } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import type { Trade } from '../data/mock'
import { Badge, outcomeTone } from './ui/primitives'
import { ChartTooltip, color, margin, xAxis, yAxis } from './charts'
import { Drawer } from './ui/overlays'
import { cn, fmtDate, inr, pct, rng, hash, signed, tone } from '../lib/utils'

const cols: [string, string, string?][] = [['id', 'Trade'], ['symbol', 'Stock'], ['entryDate', 'Entered', 'hidden sm:table-cell'], ['exitDate', 'Closed'], ['entry', 'Entry', 'hidden md:table-cell'], ['exit', 'Exit', 'hidden md:table-cell'], ['target', 'Target', 'hidden xl:table-cell'], ['stop', 'Stop', 'hidden xl:table-cell'], ['pnl', 'Profit / loss'], ['ret', 'Return', 'hidden sm:table-cell'], ['outcome', 'Closed by', 'hidden lg:table-cell']]
const hide = Object.fromEntries(cols.map(([k, , c]) => [k, c ?? '']))
const numeric = new Set(['entry', 'exit', 'target', 'stop', 'pnl', 'ret'])

export function TradeTable({ trades, onSelect, sort, onSort }: { trades: Trade[]; onSelect: (t: Trade) => void; sort?: { key: string; dir: 1 | -1 }; onSort?: (k: string) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead><tr>{cols.map(([k, l, c]) => (
          <th key={k} scope="col" className={cn('th', c, numeric.has(k) && '!text-right')} aria-sort={sort ? (sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none') : undefined}>
            {onSort ? <button type="button" className="inline-flex items-center gap-1 hover:text-ink" onClick={() => onSort(k)}>{l}{sort?.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button> : l}
          </th>
        ))}</tr></thead>
        <tbody>
          {trades.map(t => (
            <tr key={t.id + t.entryDate} onClick={() => onSelect(t)} className="row-link">
              <td className="td"><button type="button" className="num text-brand underline-offset-4 hover:underline" aria-label={`Open trade ${t.id}`}>{t.id}</button></td>
              <td className="td">{t.symbol}</td>
              <td className={cn('td num text-mute', hide.entryDate)}>{fmtDate(t.entryDate)}</td>
              <td className="td num text-mute">{fmtDate(t.exitDate)}</td>
              <td className={cn('td num text-right', hide.entry)}>{inr(t.entry, 2)}</td>
              <td className={cn('td num text-right', hide.exit)}>{inr(t.exit, 2)}</td>
              <td className={cn('td num text-right text-mute', hide.target)}>{inr(t.target, 2)}</td>
              <td className={cn('td num text-right text-mute', hide.stop)}>{inr(t.stop, 2)}</td>
              <td className={cn('td num text-right font-medium', tone(t.pnl))}>{signed(Math.round(t.pnl))}</td>
              <td className={cn('td num text-right', tone(t.ret), hide.ret)}>{pct(t.ret, 2, true)}</td>
              <td className={cn('td', hide.outcome)}><Badge tone={outcomeTone(t.outcome)} dot>{t.outcome}</Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Facts({ rows, className }: { rows: [string, React.ReactNode][]; className?: string }) {
  return <dl className={cn('text-sm', className)}>{rows.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-6 border-b border-line py-2 last:border-0"><dt className="text-mute">{k}</dt><dd className="num min-w-0 !whitespace-normal text-right">{v}</dd></div>)}</dl>
}

const closing: Record<string, string> = { 'Target Hit': 'Target reached, position closed', 'Stop Loss': 'Stop-loss reached, position closed', 'Signal Exit': 'Exit rule met, position closed', 'End of Data': 'End of the test period, position closed' }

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
    <Drawer open={!!trade} onClose={onClose} title={trade ? `Trade ${trade.id}` : ''} subtitle={trade && `${trade.symbol}, ${trade.strategy}`}>
      {trade && (
        <div className="space-y-7">
          <div>
            <div className={cn('num !text-[30px] font-medium leading-none', tone(trade.pnl))}>{signed(Math.round(trade.pnl))}</div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-mute"><span><span className="num">{pct(trade.ret, 2, true)}</span> on <span className="num">{trade.qty}</span> shares</span><Badge tone={outcomeTone(trade.outcome)} dot>{trade.outcome}</Badge></div>
          </div>
          {!historical && <div className="h-48">
            <ResponsiveContainer>
              <LineChart data={path} margin={margin}>
                <CartesianGrid stroke={color.rule} vertical={false} />
                <XAxis dataKey="day" {...xAxis} minTickGap={24} />
                <YAxis {...yAxis} domain={[(d: number) => Math.min(d, trade.stop) * 0.995, (d: number) => Math.max(d, trade.target) * 1.005]} width={48} tickFormatter={v => Math.round(v).toString()} />
                <RTooltip content={<ChartTooltip fmt={v => inr(v, 2)} />} />
                <ReferenceLine y={trade.target} stroke={color.up} strokeDasharray="3 3" label={{ value: 'Target', fill: 'rgb(var(--up-text))', fontSize: 11, position: 'insideTopRight' }} />
                <ReferenceLine y={trade.stop} stroke={color.down} strokeDasharray="3 3" label={{ value: 'Stop', fill: 'rgb(var(--down-text))', fontSize: 11, position: 'insideBottomRight' }} />
                <Line type="linear" dataKey="price" name="Price" stroke={color.line} strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>}
          <Facts rows={[['Entry', `${inr(trade.entry, 2)} on ${fmtDate(trade.entryDate)}`], ['Exit', `${inr(trade.exit, 2)} on ${fmtDate(trade.exitDate)}`], ['Target', inr(trade.target, 2)], ['Stop-loss', inr(trade.stop, 2)], ['Held for', `${trade.holdDays} ${historical ? 'trading ' : ''}day${trade.holdDays === 1 ? '' : 's'}`], ['Position value', inr(trade.entry * trade.qty)]]} />
          <div>
            <h3 className="mb-2 text-sm font-semibold">Rules met at entry</h3>
            <ul className="space-y-2 text-sm leading-relaxed text-mute">{trade.rulesAtEntry.map(r => <li key={r} className="border-l-2 border-up pl-3">{r}</li>)}</ul>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">What happened</h3>
            <ol className="text-sm">
              {([['All entry rules met', trade.entryDate], [`Bought at ${inr(trade.entry, 2)}`, trade.entryDate], [closing[trade.outcome as string] ?? 'Holding period ended, position closed', trade.exitDate]] as [string, string][]).map(([l, d], i) => (
                <li key={i} className="flex justify-between gap-4 border-b border-line py-2 last:border-0"><span>{l}</span><span className="num shrink-0 text-mute">{fmtDate(d)}</span></li>
              ))}
            </ol>
          </div>
          <p className="t-note">{historical ? 'Historical simulation on daily prices. No order was placed, and past results do not predict future returns.' : 'Sample data. This trade was generated as an example and is not a real backtest.'}</p>
        </div>
      )}
    </Drawer>
  )
}
