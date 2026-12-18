import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, FlaskConical, Inbox, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react'
import { cn, useCountUp } from '../../lib/utils'

export function DemoTag({ className, label = 'DEMO DATA' }: { className?: string; label?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border border-warn/30 bg-warn/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-warn', className)} title="Simulated values — not live or historical market data">
      <FlaskConical size={10} />{label}
    </span>
  )
}

type Tone = 'up' | 'down' | 'warn' | 'brand' | 'neutral' | 'cyan'
const toneCls: Record<Tone, string> = {
  up: 'bg-up/12 text-up border-up/25', down: 'bg-down/12 text-down border-down/25', warn: 'bg-warn/12 text-warn border-warn/25',
  brand: 'bg-brand/12 text-brand border-brand/25', neutral: 'bg-elev text-mute border-line', cyan: 'bg-cyan/12 text-cyan border-cyan/25',
}
export function Badge({ tone = 'neutral', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold', toneCls[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}{children}
    </span>
  )
}
export const outcomeTone = (o: string): Tone => (o === 'Target Hit' || o === 'Passed' || o === 'Active' ? 'up' : o === 'Stop Loss' || o === 'Failed' ? 'down' : o === 'Draft' || o === 'Manual Review' ? 'warn' : 'neutral')

export function Card({ children, className, pad = true, glow, ...rest }: { children: ReactNode; className?: string; pad?: boolean; glow?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={cn('surface', pad && 'p-5', glow && 'gradient-border', className)}>{children}</div>
}
export function CardHeader({ title, sub, right, demo }: { title: string; sub?: string; right?: ReactNode; demo?: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2"><h3 className="text-[15px] font-bold">{title}</h3>{demo && <DemoTag />}</div>
        {sub && <p className="mt-0.5 text-xs text-mute">{sub}</p>}
      </div>
      {right}
    </div>
  )
}
export function PageHeader({ title, sub, actions, eyebrow }: { title: string; sub?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-brand">{eyebrow}</div>}
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-mute">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function MetricCard({ label, value, numeric, format, sub, tone = 'neutral', icon, hint, delay = 0 }: {
  label: string; value?: string; numeric?: number; format?: (n: number) => string; sub?: string; tone?: Tone; icon?: ReactNode; hint?: string; delay?: number
}) {
  const counted = useCountUp(numeric ?? 0, 1100, numeric !== undefined && !Number.isInteger(numeric) ? 1 : 0)
  const shown = numeric !== undefined ? (format ? format(+counted) : counted) : value
  const color = tone === 'up' ? 'text-up' : tone === 'down' ? 'text-down' : tone === 'warn' ? 'text-warn' : tone === 'brand' ? 'text-brand' : tone === 'cyan' ? 'text-cyan' : 'text-ink'
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.35 }} whileHover={{ y: -2 }}
      className="surface group relative overflow-hidden p-4" title={hint}>
      <div className={cn('absolute inset-x-0 top-0 h-px opacity-70', tone === 'down' ? 'bg-down' : tone === 'up' ? 'bg-up' : tone === 'warn' ? 'bg-warn' : 'bg-gradient-to-r from-brand to-cyan')} />
      <div className="flex items-center justify-between text-xs font-semibold text-mute">
        <span>{label}</span>{icon && <span className="text-mute/70 transition group-hover:text-brand">{icon}</span>}
      </div>
      <div className={cn('num mt-2 text-[26px] font-semibold leading-none', color)}>{shown}</div>
      {sub && <div className="mt-2 text-xs text-mute">{sub}</div>}
    </motion.div>
  )
}

export function Delta({ v, className }: { v: number; className?: string }) {
  const up = v >= 0
  return (
    <span className={cn('num inline-flex items-center gap-1 text-xs font-semibold', up ? 'text-up' : 'text-down', className)}>
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{up ? '+' : ''}{v.toFixed(2)}%
    </span>
  )
}

export function Segmented<T extends string>({ options, value, onChange, size = 'md' }: { options: readonly T[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-panel p-0.5">
      {options.map(o => (
        <button key={o} onClick={() => onChange(o)}
          className={cn('relative whitespace-nowrap rounded-md font-semibold transition', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs', value === o ? 'text-white' : 'text-mute hover:text-ink')}>
          {value === o && <motion.span layoutId={`seg-${options.join('')}`} className="absolute inset-0 rounded-md bg-gradient-to-br from-brand to-[#2563eb] shadow-glow" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
          <span className="relative">{o}</span>
        </button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map(t => (
        <button key={t} onClick={() => onChange(t)} className={cn('relative whitespace-nowrap px-4 py-2.5 text-sm font-semibold transition', value === t ? 'text-ink' : 'text-mute hover:text-ink')}>
          {t}{value === t && <motion.span layoutId="tabline" className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-gradient-to-r from-brand to-cyan" />}
        </button>
      ))}
    </div>
  )
}

export function Select<T extends string | number>({ value, onChange, options, className, label }: {
  value: T; onChange: (v: T) => void; options: readonly (T | { value: T; label: string })[]; className?: string; label?: string
}) {
  return (
    <div className={className}>
      {label && <label className="label">{label}</label>}
      <div className="relative">
        <select value={value} onChange={e => onChange((typeof value === 'number' ? Number(e.target.value) : e.target.value) as T)} className="input cursor-pointer appearance-none pr-9">
          {options.map(o => { const v = typeof o === 'object' ? o.value : o; const l = typeof o === 'object' ? o.label : String(o); return <option key={String(v)} value={v}>{l}</option> })}
        </select>
        <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute" />
      </div>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <div><label className="label">{label}</label>{children}{hint && <p className="mt-1 text-[11px] text-mute">{hint}</p>}</div>
}
export function NumberField({ label, value, onChange, suffix, step = 1, min = 0, max }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number; min?: number; max?: number }) {
  return (
    <Field label={label}>
      <div className="relative">
        <input type="number" className="input num pr-10" value={value} step={step} min={min} max={max} onChange={e => onChange(Number(e.target.value))} />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-mute">{suffix}</span>}
      </div>
    </Field>
  )
}
export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (b: boolean) => void; label: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div><div className="text-sm font-semibold">{label}</div>{sub && <div className="text-xs text-mute">{sub}</div>}</div>
      <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={cn('relative h-6 w-11 shrink-0 rounded-full border transition', checked ? 'border-brand bg-brand' : 'border-line bg-elev')}>
        <motion.span layout transition={{ type: 'spring', stiffness: 500, damping: 32 }} className={cn('absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow', checked ? 'right-0.5' : 'left-0.5')} style={{ height: 18, width: 18 }} />
      </button>
    </div>
  )
}

export function Tooltip({ text, children, side = 'right' }: { text: string; children: ReactNode; side?: 'right' | 'top' | 'bottom' }) {
  const pos = side === 'right' ? 'left-full top-1/2 ml-2 -translate-y-1/2' : side === 'top' ? 'bottom-full left-1/2 mb-2 -translate-x-1/2' : 'top-full left-1/2 mt-2 -translate-x-1/2'
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span role="tooltip" className={cn('pointer-events-none absolute z-[60] whitespace-nowrap rounded-md border border-line bg-elev px-2 py-1 text-xs font-semibold text-ink opacity-0 shadow-lg transition group-hover/tt:opacity-100', pos)}>{text}</span>
    </span>
  )
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) { return <div className={cn('skeleton', className)} style={style} /> }
export function CardSkeleton({ rows = 4 }: { rows?: number }) {
  return <div className="surface space-y-3 p-5"><Skeleton className="h-4 w-1/3" />{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
}
export function ChartSkeleton({ h = 280 }: { h?: number }) { return <Skeleton className="w-full" style={{ height: h }} /> }

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line px-6 py-14 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-elev text-mute">{icon ?? <Inbox size={26} />}</div>
      <h4 className="text-base font-bold">{title}</h4>
      {body && <p className="mt-1 max-w-sm text-sm text-mute">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
export function ErrorState({ title = 'Something went wrong', body = 'This is a demo error state. Nothing was lost.', onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-down/25 bg-down/5 px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-down/15 text-down"><AlertTriangle size={22} /></div>
      <h4 className="font-bold">{title}</h4><p className="mt-1 text-sm text-mute">{body}</p>
      {onRetry && <button className="btn-ghost mt-4" onClick={onRetry}><RefreshCw size={14} />Try again</button>}
    </div>
  )
}

export function ProgressBar({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'up' | 'down' | 'warn' }) {
  const c = tone === 'up' ? 'bg-up' : tone === 'down' ? 'bg-down' : tone === 'warn' ? 'bg-warn' : 'bg-gradient-to-r from-brand to-cyan'
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-elev"><motion.div className={cn('h-full rounded-full', c)} initial={{ width: 0 }} animate={{ width: `${Math.min(100, Math.max(0, value))}%` }} transition={{ duration: 0.6 }} /></div>
}

export function Dropdown({ trigger, children, align = 'right', width = 'w-64' }: { trigger: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; width?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen(o => !o)}>{trigger(open)}</div>
      {open && (
        <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.14 }}
          className={cn('glass absolute z-50 mt-2 rounded-xl border border-line p-1.5 shadow-2xl', width, align === 'right' ? 'right-0' : 'left-0')}>
          {children(() => setOpen(false))}
        </motion.div>
      )}
    </div>
  )
}
export function MenuItem({ icon, children, onClick, danger }: { icon?: ReactNode; children: ReactNode; onClick?: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={cn('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition hover:bg-elev', danger ? 'text-down' : 'text-ink')}>
      {icon && <span className="text-mute">{icon}</span>}{children}
    </button>
  )
}

export function Pagination({ page, pages, onChange, total, pageSize }: { page: number; pages: number; onChange: (p: number) => void; total: number; pageSize: number }) {
  const from = total ? (page - 1) * pageSize + 1 : 0, to = Math.min(total, page * pageSize)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-mute">
      <span>Showing <b className="text-ink">{from}–{to}</b> of <b className="text-ink">{total}</b></span>
      <div className="flex items-center gap-1">
        <button className="btn-ghost !px-2 !py-1" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft size={14} /></button>
        {Array.from({ length: pages }).slice(0, 7).map((_, i) => (
          <button key={i} onClick={() => onChange(i + 1)} className={cn('h-7 min-w-7 rounded-md px-2 text-xs font-semibold', page === i + 1 ? 'bg-brand text-white' : 'hover:bg-elev')}>{i + 1}</button>
        ))}
        <button className="btn-ghost !px-2 !py-1" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight size={14} /></button>
      </div>
    </div>
  )
}

export function ChartTooltip({ active, payload, label, fmt }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; fmt?: (n: number, name: string) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="glass rounded-lg border border-line px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 font-semibold text-mute">{label}</div>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} /><span className="text-mute">{p.name}</span><span className="num ml-auto font-semibold">{fmt ? fmt(p.value, p.name) : p.value}</span></div>
      ))}
    </div>
  )
}

