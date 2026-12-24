import { Choice, Field, Select } from './ui/primitives'
import { cn, fmtDate, iso } from '../lib/utils'

export interface Range { start: string; end: string }
/** The latest selectable day: today, at midnight. */
export const TODAY = new Date(new Date().toISOString().slice(0, 10))
const yrs = (n: number): Range => ({ start: iso(new Date(TODAY.getFullYear() - n, TODAY.getMonth(), TODAY.getDate())), end: iso(TODAY) })

export const presets: { label: string; range: () => Range }[] = [
  { label: '2022–2023', range: () => ({ start: '2022-01-01', end: '2023-12-31' }) },
  { label: '2023–2024', range: () => ({ start: '2023-01-01', end: '2024-12-31' }) },
  { label: '2024–2025', range: () => ({ start: '2024-01-01', end: '2025-12-31' }) },
  { label: '2025–2026', range: () => ({ start: '2025-01-01', end: iso(TODAY) < '2026-12-31' ? iso(TODAY) : '2026-12-31' }) },
  { label: 'Last 1 Year', range: () => yrs(1) },
  { label: 'Last 2 Years', range: () => yrs(2) },
  { label: 'Last 5 Years', range: () => yrs(5) },
]
export const matchPreset = (r: Range) => presets.find(p => { const x = p.range(); return x.start === r.start && x.end === r.end })?.label ?? 'Custom Date Range'

export function DateRangeSelector({ value, onChange, compact }: { value: Range; onChange: (r: Range) => void; compact?: boolean }) {
  const current = matchPreset(value)
  const invalid = value.start > value.end
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {[...presets.map(p => p.label), 'Custom Date Range'].map(l => (
          <Choice key={l} on={current === l} onClick={() => { const p = presets.find(x => x.label === l); if (p) onChange(p.range()) }}>{l}</Choice>
        ))}
      </div>
      <div className={cn('grid grid-cols-2 gap-4', !compact && 'max-w-md')}>
        <Field label="Start date"><input type="date" className="input num" value={value.start} max={value.end} onChange={e => onChange({ ...value, start: e.target.value })} /></Field>
        <Field label="End date"><input type="date" className="input num" value={value.end} min={value.start} max={iso(TODAY)} onChange={e => onChange({ ...value, end: e.target.value })} /></Field>
      </div>
      {invalid && <p className="text-xs text-down">Start date must be before the end date.</p>}
    </div>
  )
}

export function PeriodChip({ range }: { range: Range }) {
  return (
    <span className="num whitespace-nowrap text-[13px]">{fmtDate(range.start)} to {fmtDate(range.end)}</span>
  )
}

// compact range dropdown for overview-style charts
export const quickRanges = ['1 Month', '3 Months', '6 Months', '1 Year', '2 Years', 'Custom Range'] as const
export { Select }
