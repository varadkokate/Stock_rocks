import { useMemo, useState } from 'react'
import { Search, SearchX } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { simulateTrades, stocks, strategies as seedStrategies, type Trade } from '../data/mock'
import { TradeDrawer, TradeTable } from '../components/domain'
import { Card, DemoTag, EmptyState, PageHeader, Pagination, Segmented, Select, Tabs, Skeleton } from '../components/ui/primitives'
import { cn, compactInr, signed, tone, useFakeLoad } from '../lib/utils'

const tabs = ['All trades', 'Winning', 'Losing', 'Target achieved', 'Stop-loss triggered'] as const
const pairs: [string, string][] = [['RELIANCE', 's2'], ['TCS', 's1'], ['INFY', 's1'], ['HDFCBANK', 's4'], ['SBIN', 's3'], ['LT', 's2'], ['ICICIBANK', 's4']]
const all: Trade[] = pairs.flatMap(([symbol, strategyId]) => simulateTrades({ symbol, strategyId, start: '2024-01-01', end: '2026-10-15', capital: 1000000, sizing: 20, target: 8, stop: 4 }).slice(0, 22))

export default function TradeHistory() {
  const { strategies } = useApp()
  const [tab, setTab] = useState<(typeof tabs)[number]>('All trades')
  const [q, setQ] = useState(''); const [strat, setStrat] = useState('All'); const [sym, setSym] = useState('All')
  const [from, setFrom] = useState(''); const [to, setTo] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'entryDate', dir: -1 })
  const [page, setPage] = useState(1); const [sel, setSel] = useState<Trade | null>(null)
  const loading = useFakeLoad([], 600)
  const rows = useMemo(() => {
    const r = all.filter(t =>
      (tab === 'All trades' || (tab === 'Winning' && t.pnl > 0) || (tab === 'Losing' && t.pnl < 0) || (tab === 'Target achieved' && t.outcome === 'Target Hit') || (tab === 'Stop-loss triggered' && t.outcome === 'Stop Loss')) &&
      (strat === 'All' || t.strategyId === strat) && (sym === 'All' || t.symbol === sym) && (!from || t.entryDate >= from) && (!to || t.exitDate <= to) &&
      (!q.trim() || (t.id + t.symbol + t.strategy).toLowerCase().includes(q.toLowerCase())))
    const k = sort.key as keyof Trade
    return [...r].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * sort.dir)
  }, [tab, q, strat, sym, from, to, sort])
  const pageSize = 12, pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const net = rows.reduce((a, t) => a + t.pnl, 0)
  const setF = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPage(1) }
  const stratOpts = [{ value: 'All', label: 'All strategies' }, ...strategies.map(s => ({ value: s.id, label: s.name }))]

  return (
    <div className="space-y-5">
      <PageHeader title="Trade History" sub="Every simulated trade across your strategies and stocks. Click a row to open the trade analysis panel." actions={<DemoTag label="SIMULATED TRADES" />} />
      <Card pad={false}>
        <div className="space-y-4 p-4">
          <Tabs tabs={tabs} value={tab} onChange={setF(setTab)} />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
            <div className="relative xl:col-span-2"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="input pl-9" placeholder="Search trade ID, stock, strategy" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} aria-label="Search trades" /></div>
            <Select value={strat} onChange={setF(setStrat)} options={stratOpts} />
            <Select value={sym} onChange={setF(setSym)} options={[{ value: 'All', label: 'All stocks' }, ...stocks.filter(s => pairs.some(p => p[0] === s.symbol)).map(s => ({ value: s.symbol, label: s.symbol }))]} />
            <input type="date" aria-label="From date" className="input num" value={from} onChange={e => { setFrom(e.target.value); setPage(1) }} />
            <input type="date" aria-label="To date" className="input num" value={to} onChange={e => { setTo(e.target.value); setPage(1) }} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="text-mute"><b className="num text-ink">{rows.length}</b> trades · net <b className={cn('num', tone(net))}>{signed(Math.round(net))}</b></div>
            <div className="flex items-center gap-2 text-xs text-mute">Sort by<Select value={sort.key} onChange={v => setSort({ key: v, dir: sort.dir })} options={[{ value: 'entryDate', label: 'Entry date' }, { value: 'pnl', label: 'Profit / loss' }, { value: 'ret', label: 'Return %' }, { value: 'holdDays', label: 'Holding days' }, { value: 'symbol', label: 'Stock' }]} className="w-40" /><Segmented options={['Desc', 'Asc'] as const} value={sort.dir === -1 ? 'Desc' : 'Asc'} onChange={v => setSort({ ...sort, dir: v === 'Desc' ? -1 : 1 })} size="sm" /></div>
          </div>
        </div>
        {loading ? <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : rows.length === 0 ? <div className="p-4 pt-0"><EmptyState icon={<SearchX size={24} />} title="No trades match" body="Loosen your filters or clear the search to see more." action={<button className="btn-ghost" onClick={() => { setQ(''); setStrat('All'); setSym('All'); setFrom(''); setTo(''); setTab('All trades') }}>Reset filters</button>} /></div> : <>
          <TradeTable trades={rows.slice((page - 1) * pageSize, page * pageSize)} onSelect={setSel} sort={sort} onSort={k => setSort(s => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : -1 }))} />
          <Pagination page={page} pages={pages} onChange={setPage} total={rows.length} pageSize={pageSize} /></>}
      </Card>
      <TradeDrawer trade={sel} onClose={() => setSel(null)} />
    </div>
  )
}
