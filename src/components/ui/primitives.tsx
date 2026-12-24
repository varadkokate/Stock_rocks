import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { cn } from '../../lib/utils'

/* ---------- Status and labels ---------- */
export type Tone = 'up' | 'down' | 'warn' | 'brand' | 'neutral'
const text: Record<Tone, string> = { up: 'text-up', down: 'text-down', warn: 'text-warn', brand: 'text-brand', neutral: 'text-mute' }
const fill: Record<Tone, string> = { up: 'bg-up', down: 'bg-down', warn: 'bg-warn', brand: 'bg-brand', neutral: 'bg-faint' }

/** Marks a page or figure that does not use the person's own data. */
export function DemoTag({ className, label = 'Sample data' }: { className?: string; label?: string }) {
  return <span className={cn('whitespace-nowrap text-[13px] text-warn', className)} title="Example values, not live or historical market data">{label}</span>
}
/** A status in words. The mark carries the colour, so the text stays readable. */
export function Badge({ tone = 'neutral', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return <span className={cn('inline-flex items-center gap-2 whitespace-nowrap text-[13px]', text[tone], className)}>{dot && <span className={cn('h-[7px] w-[7px] rounded-[1px]', fill[tone])} />}{children}</span>
}
export const outcomeTone = (o: string): Tone => (o === 'Target Hit' || o === 'Passed' || o === 'Active' ? 'up' : o === 'Stop Loss' || o === 'Failed' ? 'down' : o === 'Draft' || o === 'Manual Review' ? 'warn' : 'neutral')

export function Alert({ tone = 'down', children, action }: { tone?: 'down' | 'warn' | 'up'; children: ReactNode; action?: ReactNode }) {
  return <div role={tone === 'up' ? 'status' : 'alert'} className={cn('alert', `alert-${tone}`)}><div className="min-w-0 flex-1">{children}</div>{action}</div>
}

/* ---------- Layout ---------- */
export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0"><h1 className="t-page">{title}</h1>{sub && <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-mute">{sub}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  )
}
/** The basic unit of every page: a rule, a title in the left margin, content beside it. `wide` puts the title above instead. */
export function Section({ title, note, right, children, wide, first, className }: { title: string; note?: ReactNode; right?: ReactNode; children: ReactNode; wide?: boolean; first?: boolean; className?: string }) {
  return (
    <section aria-label={title} className={cn(first ? '' : 'border-t border-line pt-6', 'pb-8', !wide && 'lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-x-10', className)}>
      <div className={cn('mb-4', wide ? 'flex flex-wrap items-end justify-between gap-x-6 gap-y-3' : 'lg:mb-0')}>
        <div><h2 className="t-section">{title}</h2>{note && <div className="t-note mt-1">{note}</div>}</div>
        {right}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/* ---------- Figures ---------- */
export function MetricCard({ label, value, numeric, format, sub, tone = 'neutral', hint, large }: {
  label: string; value?: string; numeric?: number; format?: (n: number) => string; sub?: string; tone?: Tone; hint?: string; large?: boolean
}) {
  const shown = numeric !== undefined ? (format ? format(numeric) : String(Math.round(numeric))) : value
  return (
    <div className="min-w-0 bg-bg py-3.5 pr-4" title={hint}>
      <dt className="truncate text-[13px] text-mute">{label}</dt>
      <dd className={cn('num mt-1 truncate font-medium leading-tight', large ? '!text-[26px]' : '!text-lg', tone === 'neutral' ? 'text-ink' : text[tone])}>{shown}</dd>
      {sub && <dd className="mt-1 truncate text-xs text-mute">{sub}</dd>}
    </div>
  )
}
/** A ruled strip of figures. The rules come from the gaps, so any number of columns lines up. */
export function Figures({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('grid gap-px border-y border-faint/60 bg-line [&>div]:pl-4', className)}>{children}</dl>
}
export function Delta({ v, className }: { v: number; className?: string }) {
  return <span className={cn('num text-[13px]', v >= 0 ? 'text-up' : 'text-down', className)}>{v >= 0 ? '+' : '−'}{Math.abs(v).toFixed(2)}%</span>
}

/* ---------- Choices ---------- */
export function Segmented<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex max-w-full gap-4 overflow-x-auto" role="group">
      {options.map(o => (
        <button key={o} type="button" onClick={() => onChange(o)} aria-pressed={value === o}
          className={cn('whitespace-nowrap border-b py-1 text-[13px] transition-colors duration-150', value === o ? 'border-brand font-medium text-ink' : 'border-transparent text-mute hover:text-ink')}>{o}</button>
      ))}
    </div>
  )
}
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-6 overflow-x-auto border-b border-line">
      {tabs.map(t => (
        <button key={t} type="button" onClick={() => onChange(t)} aria-pressed={value === t} className={cn('-mb-px whitespace-nowrap border-b-2 pb-2.5 pt-1 text-sm transition-colors duration-150', value === t ? 'border-brand font-medium text-ink' : 'border-transparent text-mute hover:text-ink')}>{t}</button>
      ))}
    </div>
  )
}
export function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={cn('h-8 whitespace-nowrap rounded border px-3 text-[13px] transition-colors duration-150', on ? 'border-brand bg-brand/10 font-medium text-ink' : 'border-line text-mute hover:border-faint hover:text-ink')}>{children}</button>
}

/* ---------- Form fields ---------- */
export function Select<T extends string | number>({ value, onChange, options, className, label, ariaLabel }: {
  value: T; onChange: (v: T) => void; options: readonly (T | { value: T; label: string })[]; className?: string; label?: string; ariaLabel?: string
}) {
  const id = useId()
  return (
    <div className={className}>
      {label && <label className="label" htmlFor={id}>{label}</label>}
      <div className="relative">
        <select id={id} aria-label={label ? undefined : ariaLabel} value={value} onChange={e => onChange((typeof value === 'number' ? Number(e.target.value) : e.target.value) as T)} className="input cursor-pointer appearance-none truncate pr-8">
          {options.map(o => { const v = typeof o === 'object' ? o.value : o; const l = typeof o === 'object' ? o.label : String(o); return <option key={String(v)} value={v}>{l}</option> })}
        </select>
        <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-faint" />
      </div>
    </div>
  )
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <div><label className="block"><span className="label">{label}</span>{children}</label>{hint && <p className="mt-1.5 text-xs leading-snug text-mute">{hint}</p>}</div>
}
export function NumberField({ label, value, onChange, suffix, step = 1, min = 0, max, hint }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number; min?: number; max?: number; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <span className="relative block">
        <input type="number" aria-label={label} className="input num !text-sm" style={suffix ? { paddingRight: 34 } : undefined} value={value} step={step} min={min} max={max} onChange={e => onChange(Number(e.target.value))} />
        {suffix && <span className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-mute">{suffix}</span>}
      </span>
    </Field>
  )
}
export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (b: boolean) => void; label: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line py-3 last:border-0">
      <div><div className="text-sm">{label}</div>{sub && <div className="mt-0.5 text-[13px] text-mute">{sub}</div>}</div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={cn('relative h-5 w-9 shrink-0 !rounded-full border transition-colors duration-150', checked ? 'border-brand bg-brand' : 'border-faint bg-transparent')}>
        <span className={cn('absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-all duration-150', checked ? 'left-[19px] bg-on-brand' : 'left-[3px] bg-faint')} />
      </button>
    </div>
  )
}

/* ---------- Tooltips and menus ---------- */
export function Tooltip({ text: t, children, side = 'right' }: { text: string; children: ReactNode; side?: 'right' | 'top' | 'bottom' }) {
  const pos = side === 'right' ? 'left-full top-1/2 ml-2 -translate-y-1/2' : side === 'top' ? 'bottom-full left-1/2 mb-2 -translate-x-1/2' : 'top-full left-1/2 mt-2 -translate-x-1/2'
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span role="tooltip" className={cn('popover pointer-events-none absolute z-[60] whitespace-nowrap px-2.5 py-1 text-[13px] text-ink opacity-0 transition-opacity duration-150 group-focus-within/tt:opacity-100 group-hover/tt:opacity-100', pos)}>{t}</span>
    </span>
  )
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
      {open && <motion.div initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.12, ease: 'easeOut' }} className={cn('popover absolute z-50 mt-1.5 py-1.5', width, align === 'right' ? 'right-0' : 'left-0')}>{children(() => setOpen(false))}</motion.div>}
    </div>
  )
}
export function MenuItem({ children, onClick, danger }: { children: ReactNode; onClick?: () => void; danger?: boolean }) {
  return <button type="button" onClick={onClick} className={cn('block w-full px-3.5 py-[7px] text-left text-sm transition-colors duration-100 hover:bg-line/60', danger ? 'text-down' : 'text-ink')}>{children}</button>
}
export const MenuRule = () => <div className="my-1.5 h-px bg-line" />

/* ---------- Loading, empty and error states ---------- */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) { return <div className={cn('skeleton', className)} style={style} /> }
export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <div key={i} className="flex items-center gap-6 border-b border-line py-4"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-4 w-1/6" /><Skeleton className="ml-auto h-4 w-1/6" /></div>)}</div>
}
export function ChartSkeleton({ h = 280 }: { h?: number }) { return <Skeleton className="w-full" style={{ height: h }} /> }

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="border-t border-line py-10">
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {body && <p className="mt-1.5 max-w-[56ch] text-sm leading-relaxed text-mute">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
export function ErrorState({ title = 'This could not be loaded', body, onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="border-l-2 border-down bg-card py-5 pl-5 pr-4">
      <h3 className="text-[15px] font-semibold">{title}</h3>{body && <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-mute">{body}</p>}
      {onRetry && <button className="btn-ghost btn-sm mt-4" onClick={onRetry}><RefreshCw size={13} />Try again</button>}
    </div>
  )
}
export function ProgressBar({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'up' | 'down' | 'warn' }) {
  return <div className="h-[3px] w-full overflow-hidden bg-line"><div className={cn('h-full transition-[width] duration-500 ease-out', fill[tone])} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
}

export function Pagination({ page, pages, onChange, total, pageSize }: { page: number; pages: number; onChange: (p: number) => void; total: number; pageSize: number }) {
  const from = total ? (page - 1) * pageSize + 1 : 0, to = Math.min(total, page * pageSize)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-[13px] text-mute">
      <span><span className="num text-ink">{from}–{to}</span> of <span className="num text-ink">{total}</span></span>
      <div className="flex items-center">
        <button className="btn-icon !h-8 !w-8" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
        <span className="num px-2">{page} / {pages}</span>
        <button className="btn-icon !h-8 !w-8" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
      </div>
    </div>
  )
}
