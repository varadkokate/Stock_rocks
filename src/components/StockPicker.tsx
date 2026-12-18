import { useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { api, ApiError, type SymbolHit } from '../lib/api'
import { useApp, type LiveStock } from '../context/AppContext'

/** Live Twelve Data symbol search with debounce and keyboard-friendly dropdown. */
export function StockPicker({ value, onSelect, label = 'Stock' }: { value: LiveStock | null; onSelect: (s: SymbolHit) => void; label?: string }) {
  const { settings } = useApp()
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<SymbolHit[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const t = q.trim()
    if (t.length < 1) { setHits([]); setErr(null); return }
    const id = setTimeout(async () => {
      setBusy(true)
      try { const r = await api.searchStocks(t); setHits([...r.results].sort((a, b) => Number(b.exchange === settings.exchange) - Number(a.exchange === settings.exchange))); setErr(null) }
      catch (e) { setErr(e instanceof ApiError ? e.message : 'Search failed'); setHits([]) } finally { setBusy(false) }
    }, 350)
    return () => clearTimeout(id)
  }, [q, settings.exchange])
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h) }, [])
  return (
    <div ref={ref} className="relative">
      <label className="label">{label}</label>
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <input className="input pl-9 pr-9" placeholder={value ? `${value.exchange}:${value.symbol}${value.name ? ' — ' + value.name : ''}` : 'Search company or ticker…'} value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} aria-label="Search stock" />
        {busy && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-mute" />}
      </div>
      {open && q.trim() && (
        <div className="glass absolute z-40 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border border-line p-1.5 shadow-2xl">
          {err && <div className="px-3 py-3 text-sm text-down">{err}</div>}
          {!err && !busy && hits.length === 0 && <div className="px-3 py-3 text-sm text-mute">No matches.</div>}
          {hits.map(h => (
            <button key={h.exchange + h.symbol} type="button" className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-elev" onClick={() => { onSelect(h); setQ(''); setOpen(false) }}>
              <div className="min-w-0"><div className="truncate text-sm font-semibold">{h.name}</div><div className="text-xs text-mute">{h.country ?? ''} {h.instrument_type ? '· ' + h.instrument_type : ''} {h.currency ? '· ' + h.currency : ''}</div></div>
              <span className="num ml-3 shrink-0 rounded bg-elev px-1.5 py-0.5 text-[11px] font-semibold text-brand">{h.exchange}:{h.symbol}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}