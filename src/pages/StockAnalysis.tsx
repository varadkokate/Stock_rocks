import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CalendarRange, Check, ChevronDown, Database, Eye, HelpCircle, Loader2, Play, X } from 'lucide-react'
import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from 'recharts'
import { useApp } from '../context/AppContext'
import { api, ApiError, type AnalysisResult, type EvalRow } from '../lib/api'
import { metricLabel, opText } from '../lib/rules'
import { DateRangeSelector, PeriodChip, presets, type Range } from '../components/DateRange'
import { StockPicker } from '../components/StockPicker'
import { Badge, Card, CardHeader, EmptyState, MetricCard, PageHeader, ProgressBar, Select } from '../components/ui/primitives'
import { cn, fmtDate } from '../lib/utils'

const tone = (r: EvalRow['result']) => (r === 'PASS' ? 'up' : r === 'FAIL' ? 'down' : 'warn')
const label = (r: EvalRow['result']) => (r === 'INSUFFICIENT_DATA' ? 'INSUFFICIENT DATA' : r)
const fmt = (n: number | null) => (n === null ? '—' : Math.abs(n) >= 1000 ? n.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : String(Math.round(n * 10000) / 10000))
const title = (e: EvalRow) => `${metricLabel[e.metric] ?? e.metric}${e.period ? ` (${e.period})` : ''}`

export default function StockAnalysis() {
  const { liveStrategies, liveStrategyId, setLiveStrategyId, selected, selectLive, toast } = useApp()
  const confirmed = useMemo(() => liveStrategies.filter(s => s.status === 'confirmed'), [liveStrategies])
  const sid = confirmed.some(s => s.id === liveStrategyId) ? liveStrategyId : confirmed[0]?.id ?? ''
  const [range, setRange] = useState<Range>(presets[2].range())
  const [running, setRunning] = useState(false); const [error, setError] = useState<string | null>(null)
  const [res, setRes] = useState<AnalysisResult | null>(null); const [open, setOpen] = useState<number | null>(0)
  const valid = range.start <= range.end

  const run = async () => {
    if (!selected || !sid || !valid) return
    setRunning(true); setError(null); setRes(null)
    try { const r = await api.analyze({ strategyId: sid, symbol: selected.symbol, exchange: selected.exchange, start: range.start, end: range.end }); setRes(r); setOpen(0); toast({ kind: 'success', title: 'Analysis complete', body: 'Results saved to your history.' }) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Analysis failed.') } finally { setRunning(false) }
  }
  const s = res?.summary

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Strategy × Stock" title="Stock Analysis" sub="Each confirmed rule is evaluated with deterministic code against Twelve Data. AI only explains the results." actions={<Badge tone="cyan"><Database size={11} />Real data · Twelve Data</Badge>} />
      {confirmed.length === 0 ? (
        <EmptyState icon={<Eye size={26} />} title="No confirmed strategy" body="Upload a PDF and confirm its extracted rules before running an analysis." action={<Link to="/upload" className="btn-primary">Upload strategy</Link>} />
      ) : (<>
        <Card glow>
          <CardHeader title="Analysis configuration" />
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-2">
              <Select label="Strategy" value={sid} onChange={setLiveStrategyId} options={confirmed.map(x => ({ value: x.id, label: x.name }))} />
              <StockPicker label="Stock" value={selected} onSelect={h => selectLive({ symbol: h.symbol, exchange: h.exchange, name: h.name })} />
            </div>
            <div className="lg:col-span-3"><label className="label">Historical period (analysis as of the end date)</label><DateRangeSelector value={range} onChange={setRange} /></div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-mute">{selected ? <b className="text-ink">{selected.exchange}:{selected.symbol}</b> : <span>Pick a stock</span>}<PeriodChip range={range} /></div>
            <button className="btn-primary" onClick={run} disabled={running || !selected || !valid}>{running ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}Run Analysis</button>
          </div>
        </Card>

        {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-down/30 bg-down/10 p-4 text-sm text-down"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{error}</div>}
        {running && <Card><div className="mx-auto max-w-md py-4 text-center"><div className="mb-3 text-sm font-semibold">Fetching market data and evaluating rules…</div><ProgressBar value={65} /></div></Card>}
        {!running && !res && !error && <EmptyState icon={<Eye size={26} />} title="No analysis yet" body="Choose a stock and period, then run the analysis." />}

        {res && s && !running && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <Card pad={false} className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-3 border-b border-line bg-panel/60 px-5 py-3 text-sm">
                <CalendarRange size={15} className="text-brand" /><span className="font-semibold">Analysis period</span><PeriodChip range={res.period} /><span className="text-mute">·</span><span className="text-mute">{res.stock.name} ({res.stock.exchange}:{res.stock.symbol}) · {res.strategy.name}</span>
              </div>
              <div className="grid items-center gap-6 p-6 md:grid-cols-[220px_1fr]">
                <div className="relative mx-auto h-[190px] w-[190px]">
                  <ResponsiveContainer><RadialBarChart innerRadius="86%" outerRadius="100%" data={[{ v: s.compliancePct ?? 0 }]} startAngle={90} endAngle={-270}><PolarAngleAxis type="number" domain={[0, 100]} tick={false} /><RadialBar dataKey="v" cornerRadius={3} fill={(s.compliancePct ?? 0) >= 75 ? 'rgb(var(--up))' : (s.compliancePct ?? 0) >= 50 ? 'rgb(var(--warn))' : 'rgb(var(--down))'} background={{ fill: 'rgb(var(--elev))' }} /></RadialBarChart></ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center"><div className="num text-4xl font-semibold">{s.compliancePct === null ? '—' : `${Math.round(s.compliancePct)}%`}</div><div className="text-[11px] font-semibold uppercase tracking-wider text-mute">Compliance</div></div>
                </div>
                <div>
                  <h2 className="text-xl font-semibold">{s.failed === 0 && s.passed > 0 ? 'All evaluated rules passed' : s.passed + s.failed === 0 ? 'No rule could be evaluated' : `${s.failed} rule(s) failed`}</h2>
                  <p className="mt-1 text-sm text-mute">Technical values as of <b className="num text-ink">{fmtDate(s.asOf)}</b>. Compliance counts only rules with data (PASS ÷ PASS+FAIL).</p>
                  <div className="mt-4 grid grid-cols-3 gap-3"><MetricCard label="Passed" numeric={s.passed} tone="up" /><MetricCard label="Failed" numeric={s.failed} tone={s.failed ? 'down' : 'neutral'} /><MetricCard label="Insufficient data" numeric={s.insufficient} tone={s.insufficient ? 'warn' : 'neutral'} /></div>
                  <p className="mt-3 flex flex-wrap items-center gap-x-4 text-xs text-mute"><span>Source: <b className="text-ink">{res.data.source}</b></span><span>Retrieved: <b className="num text-ink">{new Date(res.data.fetchedAt).toLocaleString()}</b></span><span>Last bar: <b className="num text-ink">{fmtDate(res.data.lastCandle)}</b></span></p>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader title="Individual rule evaluation" sub="Computed by code; expand any rule to see the original text, calculation and explanation" />
              <div className="space-y-3">
                {res.evaluations.map((e, i) => {
                  const isOpen = open === i, t = tone(e.result)
                  return (
                    <div key={e.ruleId + i} className={cn('overflow-hidden rounded-xl border bg-panel/50', t === 'up' ? 'border-up/25' : t === 'down' ? 'border-down/30' : 'border-warn/30')}>
                      <button className="flex w-full items-center gap-4 p-4 text-left" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
                        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', t === 'up' ? 'bg-up/15 text-up' : t === 'down' ? 'bg-down/15 text-down' : 'bg-warn/15 text-warn')}>{e.result === 'PASS' ? <Check size={17} /> : e.result === 'FAIL' ? <X size={17} /> : <HelpCircle size={17} />}</span>
                        <div className="min-w-0 flex-1"><div className="font-semibold">{title(e)}</div><div className="text-xs text-mute">Required: {opText[e.operator]} <span className="num">{e.compareLabel ? `${e.compareLabel} (${fmt(e.required)})` : fmt(e.required)}</span> · Actual: <span className="num font-semibold text-ink">{fmt(e.actual)}</span></div></div>
                        <Badge tone={t}>{label(e.result)}</Badge><ChevronDown size={17} className={cn('shrink-0 text-mute transition', isOpen && 'rotate-180')} />
                      </button>
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                            <div className="grid gap-5 border-t border-line p-5 lg:grid-cols-2">
                              <div className="space-y-4">
                                <div><div className="label">Original rule (from your PDF)</div><p className="border-l-2 border-brand/50 pl-3 text-sm italic text-mute">“{e.original_text}”</p></div>
                                <div className="grid grid-cols-2 gap-2.5">{([['Operator', `${e.operator} (${opText[e.operator]})`], ['Required value', e.compareLabel ? `${e.compareLabel} = ${fmt(e.required)}` : fmt(e.required)], ['Actual value', fmt(e.actual)], ['Result', label(e.result)]] as [string, string][]).map(([k, v]) => <div key={k} className="rounded-lg border border-line p-2.5"><div className="text-[11px] text-mute">{k}</div><div className="num text-sm font-semibold">{v}</div></div>)}</div>
                                <div className="text-xs text-mute">Data: <b className="text-ink">{e.dataSource}</b>{e.dataTimestamp ? <> · <span className="num">{new Date(e.dataTimestamp).toLocaleString()}</span></> : null}{!e.pointInTime && e.actual !== null && <span className="ml-1 text-warn">· latest snapshot, not point-in-time</span>}</div>
                              </div>
                              <div className="space-y-4">
                                <div><div className="label">Calculation (deterministic)</div><div className="num rounded-lg border border-line bg-elev/30 p-3 text-xs leading-relaxed text-mute">{e.calculation}</div></div>
                                <div><div className="label">Explanation <Badge tone={e.explanationSource === 'ai' ? 'brand' : 'neutral'} className="ml-1">{e.explanationSource === 'ai' ? 'AI-written, numbers verified' : 'Generated by code'}</Badge></div><p className="text-sm leading-relaxed text-mute">{e.explanation}</p></div>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
                {res.evaluations.length === 0 && <EmptyState title="No evaluable rules" body="This strategy has no entry or filter rules to evaluate." />}
              </div>
            </Card>

            {(s.exitParameters.length > 0 || s.notes.length > 0) && (
              <Card><CardHeader title="Notes" />
                {s.exitParameters.length > 0 && <div className="mb-3 text-sm text-mute"><b className="text-ink">Exit parameters in this strategy (used by backtests, not pass/fail):</b><ul className="mt-1 list-disc pl-5">{s.exitParameters.map((p, i) => <li key={i}>{metricLabel[p.metric] ?? p.metric}: <span className="num">{p.value ?? '—'}</span> — “{p.original_text}”</li>)}</ul></div>}
                <ul className="list-disc space-y-1 pl-5 text-sm text-mute">{s.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </Card>
            )}
          </motion.div>
        )}
      </>)}
    </div>
  )
}
