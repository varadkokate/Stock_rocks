import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api, ApiError, type AnalysisResult, type EvalRow } from '../lib/api'
import { metricLabel, opText } from '../lib/rules'
import { DateRangeSelector, presets, type Range } from '../components/DateRange'
import { StockPicker } from '../components/StockPicker'
import { Busy } from '../components/rules'
import { Facts } from '../components/domain'
import { Alert, Badge, EmptyState, Figures, MetricCard, PageHeader, ProgressBar, Section, Select } from '../components/ui/primitives'
import { cn, fmtDate } from '../lib/utils'

const tone = (r: EvalRow['result']) => (r === 'PASS' ? 'up' : r === 'FAIL' ? 'down' : 'warn')
const label = (r: EvalRow['result']) => (r === 'INSUFFICIENT_DATA' ? 'Not enough data' : r === 'PASS' ? 'Passed' : 'Failed')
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
    <div>
      <PageHeader title="Stock Analysis" sub="Check each confirmed rule against real prices for one stock on one date. Every result is calculated, and you can open the calculation." />
      {confirmed.length === 0 ? (
        <EmptyState title="No confirmed strategy" body="Upload a PDF and confirm its rules before you run an analysis." action={<Link to="/upload" className="btn-primary">Upload a strategy</Link>} />
      ) : (<>
        <Section title="Strategy" first>
          <div className="grid gap-5 sm:grid-cols-2">
            <Select label="Strategy" value={sid} onChange={setLiveStrategyId} options={confirmed.map(x => ({ value: x.id, label: x.name }))} />
            <StockPicker label="Stock" value={selected} onSelect={h => selectLive({ symbol: h.symbol, exchange: h.exchange, name: h.name })} />
          </div>
        </Section>
        <Section title="Period" note="Rules are checked on the end date"><DateRangeSelector value={range} onChange={setRange} /></Section>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line pt-5">
          <button className="btn-primary" onClick={run} disabled={running || !selected || !valid}><Busy on={running}>{running ? 'Running' : 'Run analysis'}</Busy></button>
          <p className="text-sm text-mute">{selected ? <><span className="num text-ink">{selected.exchange}:{selected.symbol}</span> on <span className="num text-ink">{fmtDate(range.end)}</span></> : 'Choose a stock first.'}</p>
        </div>

        <div className="mt-12" aria-live="polite">
        {error && <Alert>{error}</Alert>}
        {running && <div className="max-w-md"><p className="mb-3 text-sm text-mute">Getting prices and checking each rule</p><ProgressBar value={65} /></div>}
        {!running && !res && !error && <EmptyState title="No analysis yet" body="Choose a stock and an end date, then run the analysis." />}

        {res && s && !running && (<>
          <header className="border-t-2 border-ink pt-5">
            <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.018em]">{s.failed === 0 && s.passed > 0 ? 'All evaluated rules passed' : s.passed + s.failed === 0 ? 'No rule could be evaluated' : `${s.failed} of ${s.passed + s.failed} rules failed`}</h2>
            <p className="mt-2 text-sm leading-relaxed text-mute">{res.strategy.name} on {res.stock.name} <span className="num text-ink">({res.stock.exchange}:{res.stock.symbol})</span>, values as of <span className="num text-ink">{fmtDate(s.asOf)}</span>.</p>
          </header>
          <Figures className="mt-6 grid-cols-2 md:grid-cols-4">
            <MetricCard large label="Rules met" value={s.compliancePct === null ? '—' : `${Math.round(s.compliancePct)}%`} sub="of rules with data" />
            <MetricCard large label="Passed" numeric={s.passed} tone="up" /><MetricCard large label="Failed" numeric={s.failed} tone={s.failed ? 'down' : 'neutral'} /><MetricCard large label="Not enough data" numeric={s.insufficient} tone={s.insufficient ? 'warn' : 'neutral'} />
          </Figures>

          <Section title="Rules" note="Open a rule to see its wording, calculation and explanation" wide className="mt-10 !border-0 !pt-0">
            <div className="border-t border-faint/60">
              {res.evaluations.map((e, i) => {
                const isOpen = open === i
                return (
                  <div key={e.ruleId + i} className="border-b border-line">
                    <button type="button" className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-1 py-4 text-left md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_110px_130px_16px]" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
                      <span className="text-[15px] font-medium">{title(e)}</span>
                      <span className="order-3 text-sm text-mute md:order-none">{opText[e.operator].toLowerCase()} <span className="num">{e.compareLabel ? `${e.compareLabel} (${fmt(e.required)})` : fmt(e.required)}</span></span>
                      <span className="num order-4 text-right text-sm md:order-none">{fmt(e.actual)}</span>
                      <Badge tone={tone(e.result)} dot>{label(e.result)}</Badge>
                      <ChevronDown size={15} className={cn('hidden self-center text-faint transition-transform duration-150 md:block', isOpen && 'rotate-180')} />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} className="overflow-hidden">
                          <div className="grid gap-x-12 gap-y-6 pb-7 pt-1 lg:grid-cols-2">
                            <div><p className="border-l-2 border-line pl-3 text-sm leading-relaxed">“{e.original_text}”</p>
                              <Facts className="mt-4" rows={[['Condition', `${opText[e.operator]} (${e.operator})`], ['Required', e.compareLabel ? `${e.compareLabel} = ${fmt(e.required)}` : fmt(e.required)], ['Actual', fmt(e.actual)]]} />
                              <p className="t-note mt-2">{e.dataSource}{e.dataTimestamp ? <>, <span className="num">{new Date(e.dataTimestamp).toLocaleString('en-IN')}</span></> : null}{!e.pointInTime && e.actual !== null && <span className="text-warn">. Latest snapshot, not the value on that date</span>}</p></div>
                            <div className="space-y-5"><div><h3 className="mb-1.5 text-[13px] text-mute">Calculation</h3><p className="num surface !whitespace-normal p-4 text-[13px] leading-relaxed">{e.calculation}</p></div>
                              <div><h3 className="mb-1.5 text-[13px] text-mute">Explanation{e.explanationSource === 'ai' ? ', written by AI with its numbers checked' : ''}</h3><p className="text-sm leading-relaxed">{e.explanation}</p></div></div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )
              })}
              {res.evaluations.length === 0 && <EmptyState title="No rules to check" body="This strategy has no entry or filter rules." />}
            </div>
          </Section>

          <Section title="Notes and data">
            <div className="max-w-[72ch] space-y-3 text-sm leading-relaxed text-mute">
              <p>Prices from {res.data.source}, retrieved <span className="num">{new Date(res.data.fetchedAt).toLocaleString('en-IN')}</span>. The last bar is <span className="num">{fmtDate(res.data.lastCandle)}</span>.</p>
              {s.exitParameters.length > 0 && <div><p>Exits in this strategy, used by backtests and not checked here:</p><ul className="mt-1.5 space-y-1">{s.exitParameters.map((p, i) => <li key={i} className="border-l-2 border-line pl-3">{metricLabel[p.metric] ?? p.metric} <span className="num text-ink">{p.value ?? '—'}</span>, from “{p.original_text}”</li>)}</ul></div>}
              {s.notes.map((n, i) => <p key={i}>{n}</p>)}
            </div>
          </Section>
        </>)}
        </div>
      </>)}
    </div>
  )
}
