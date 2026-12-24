import type { ReactNode } from 'react'
import { CartesianGrid, ResponsiveContainer } from 'recharts'
import { cn } from '../lib/utils'

/* One place for how every chart looks. Colours are theme tokens, so charts follow the theme by themselves. */
export const color = { line: 'rgb(var(--brand))', up: 'rgb(var(--up))', down: 'rgb(var(--down))', warn: 'rgb(var(--warn))', quiet: 'rgb(var(--faint))', rule: 'rgb(var(--line))', ink: 'rgb(var(--ink))' }
/** For comparing up to five things. Separated by lightness as well as hue. */
export const series = [color.line, color.warn, color.ink, color.quiet, color.down]
const tick = { fill: 'rgb(var(--mute))', fontSize: 11 }
export const xAxis = { tick, axisLine: { stroke: color.quiet, strokeOpacity: 0.6 }, tickLine: false, tickMargin: 8 } as const
export const yAxis = { tick, axisLine: false, tickLine: false, tickMargin: 6 } as const
export const grid = <CartesianGrid stroke={color.rule} vertical={false} />
export const gridX = <CartesianGrid stroke={color.rule} horizontal={false} />
export const margin = { left: 0, right: 20, top: 8, bottom: 0 }

export function ChartFrame({ title, note, right, height = 220, children, className }: { title: string; note?: ReactNode; right?: ReactNode; height?: number; children: React.ReactElement; className?: string }) {
  return (
    <figure className={cn('min-w-0', className)}>
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4"><span><span className="text-sm font-medium">{title}</span>{note && <span className="ml-2.5 text-[13px] text-mute">{note}</span>}</span>{right}</figcaption>
      <div style={{ height }}><ResponsiveContainer>{children}</ResponsiveContainer></div>
    </figure>
  )
}
export function Key({ items }: { items: { name: string; color: string }[] }) {
  return <span className="flex gap-4 text-[13px] text-mute">{items.map(i => <span key={i.name} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[1px]" style={{ background: i.color }} />{i.name}</span>)}</span>
}
export function ChartTooltip({ active, payload, label, fmt, head }: { active?: boolean; payload?: { name: string; value: number; color: string; payload?: unknown }[]; label?: string; fmt?: (n: number, name: string) => string; head?: (l: string) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="popover min-w-[150px] px-3 py-2">
      {label !== undefined && label !== '' && <div className="mb-1 text-[13px] text-mute">{head ? head(String(label)) : label}</div>}
      {payload.map(p => <div key={p.name} className="flex items-baseline justify-between gap-5 text-[13px]"><span className="text-mute">{p.name}</span><span className="num text-ink">{fmt ? fmt(p.value, p.name) : p.value}</span></div>)}
    </div>
  )
}
/** Shares of a whole, as one bar and a readable list. */
export function Shares({ items }: { items: { name: string; v: number; c: string }[] }) {
  const total = items.reduce((a, i) => a + i.v, 0) || 1
  return (
    <div>
      <div className="flex h-2.5 gap-0.5" aria-hidden>{items.filter(i => i.v > 0).map(i => <span key={i.name} style={{ width: `${(i.v / total) * 100}%`, background: i.c }} />)}</div>
      <dl className="mt-3">{items.map(i => (
        <div key={i.name} className="flex items-baseline gap-3 border-b border-line py-2 text-sm last:border-0"><dt className="flex items-center gap-2.5 text-mute"><span className="h-2 w-2 rounded-[1px]" style={{ background: i.c }} />{i.name}</dt><dd className="num ml-auto">{i.v}</dd><dd className="num w-16 text-right text-mute">{((i.v / total) * 100).toFixed(1)}%</dd></div>
      ))}</dl>
    </div>
  )
}
