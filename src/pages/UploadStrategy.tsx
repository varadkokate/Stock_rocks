import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api, ApiError, type ServerRule } from '../lib/api'
import { blankRule, compareLabel, compareOptions, isVolumeMultiple, metricLabel, opText, ruleTitle, typeLabel, VOLUME_MULTIPLE } from '../lib/rules'
import { Alert, EmptyState, Field, PageHeader, ProgressBar, RowsSkeleton, Select } from '../components/ui/primitives'
import { ConfirmDialog, Modal } from '../components/ui/overlays'
import { Busy, RuleList } from '../components/rules'
import { cn } from '../lib/utils'

const steps = ['Upload PDF', 'Extract Rules', 'Review Rules', 'Confirm & Save']
const MAX_MB = 10
type Phase = 'idle' | 'ready' | 'uploading' | 'extracting' | 'review' | 'saved'
const sz = (b: number) => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB')
const CATS = ['Value', 'Growth', 'Quality', 'Technical', 'Hybrid']

function Steps({ current }: { current: number }) {
  return (
    <ol className="mb-10 grid grid-cols-2 gap-x-5 gap-y-4 md:grid-cols-4">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined} className={cn('flex items-baseline gap-2.5 border-t-2 pt-2.5 text-sm transition-colors duration-200', i < current ? 'border-brand text-ink' : i === current ? 'border-brand font-medium text-ink' : 'border-line text-mute')}>
          <span className="num">{i + 1}</span>{s}{i < current && <span className="ml-auto text-[13px] text-mute">Done</span>}
        </li>
      ))}
    </ol>
  )
}

const METRIC_OPTS = Object.keys(metricLabel).map(k => ({ value: k, label: metricLabel[k] }))

export function RuleEditor({ rule, onClose, onSave }: { rule: ServerRule | null; onClose: () => void; onSave: (r: ServerRule) => void }) {
  const [r, setR] = useState<ServerRule | null>(rule)
  const [seen, setSeen] = useState(rule)
  if (rule !== seen) { setSeen(rule); setR(rule) }
  const open = !!rule && !!r
  const usesPeriod = r && (['sma', 'ema', 'rsi'].includes(r.metric) || isVolumeMultiple(r))
  const comparable = r ? compareOptions[r.metric] ?? [] : []
  const comparePeriod = r?.compare_metric && ['sma', 'ema', 'highest_high', 'lowest_low'].includes(r.compare_metric)
  const complete = !!r && (r.compare_metric ? !comparePeriod || !!r.compare_period : r.value !== null && Number.isFinite(r.value)) && (!usesPeriod || !!r.period)
  return (
    <Modal open={open} onClose={onClose} title="Edit rule"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!complete} onClick={() => r && onSave({ ...r, ambiguous: r.metric === 'unsupported', ambiguity_note: null, user_acknowledged: true })}>Save rule</button></>}>
      {r && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <Select label="Metric" value={r.metric} onChange={v => setR({ ...r, metric: v, period: ['sma', 'ema'].includes(v) ? r.period ?? 20 : v === 'rsi' ? 14 : null, value_unit: null, ...(r.compare_metric && !compareOptions[v]?.includes(r.compare_metric) ? { compare_metric: null, compare_period: null } : {}) })} options={METRIC_OPTS} />
            <Select label="Type" value={r.rule_type} onChange={v => setR({ ...r, rule_type: v as ServerRule['rule_type'] })} options={Object.entries(typeLabel).map(([value, label]) => ({ value, label }))} />
          </div>
          {r.metric === 'volume' && <Select label="Volume is measured in" value={isVolumeMultiple(r) ? 'multiple' : 'shares'} onChange={v => setR({ ...r, value_unit: v === 'multiple' ? VOLUME_MULTIPLE : null, period: v === 'multiple' ? r.period ?? 20 : null, value: null })} options={[{ value: 'multiple', label: 'Times the average volume' }, { value: 'shares', label: 'Number of shares' }]} />}
          {comparable.length > 0 && <div className="grid grid-cols-2 gap-4">
            <Select label="Compare with" value={r.compare_metric ?? ''} onChange={v => setR({ ...r, compare_metric: v || null, value: null, compare_period: ['sma', 'ema', 'highest_high', 'lowest_low'].includes(v) ? r.compare_period ?? 20 : null })} options={[{ value: '', label: 'A fixed number' }, ...comparable.map(value => ({ value, label: compareLabel[value] }))]} />
            {comparePeriod && <Field label="Over how many days"><input type="number" min={1} className="input num !text-sm" value={r.compare_period ?? ''} onChange={e => setR({ ...r, compare_period: e.target.value ? Number(e.target.value) : null })} /></Field>}
          </div>}
          {usesPeriod && <Field label={isVolumeMultiple(r) ? 'Average over how many days' : 'Period'}><input type="number" min={1} className="input num !text-sm" value={r.period ?? ''} onChange={e => setR({ ...r, period: e.target.value ? Number(e.target.value) : null })} /></Field>}
          <div className="grid grid-cols-2 gap-4">
            <Select label="Condition" value={r.operator} onChange={v => setR({ ...r, operator: v as ServerRule['operator'] })} options={Object.entries(opText).map(([value, label]) => ({ value, label: `${label} (${value})` }))} />
            <Field label="Required value"><input type="number" step="any" className="input num !text-sm" value={r.value ?? ''} disabled={!!r.compare_metric} onChange={e => setR({ ...r, value: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          </div>
          <div className="border-l-2 border-line pl-3 text-sm"><p className="leading-relaxed">“{r.original_text}”</p><p className="mt-1 text-[13px] text-mute">Original text from your PDF. It cannot be edited.</p></div>
        </div>
      )}
    </Modal>
  )
}

export default function UploadStrategy() {
  const { toast, refreshLive, notify } = useApp()
  const [phase, setPhase] = useState<Phase>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [fileErr, setFileErr] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [name, setName] = useState(''); const [desc, setDesc] = useState(''); const [cat, setCat] = useState('Hybrid')
  const [sid, setSid] = useState<string | null>(null)
  const [rules, setRules] = useState<ServerRule[]>([])
  const [info, setInfo] = useState<{ pages: number; model: string; warnings: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<number | null>(null); const [adding, setAdding] = useState<ServerRule | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const pick = (f?: File) => {
    if (!f) return
    setError(null)
    if (!(f.type === 'application/pdf' || /\.pdf$/i.test(f.name))) { setFileErr('Only PDF files are accepted.'); return }
    if (f.size > MAX_MB * 1e6) { setFileErr(`File exceeds the ${MAX_MB} MB limit.`); return }
    if (f.size === 0) { setFileErr('File is empty.'); return }
    setFileErr(null); setFile(f); setPhase('ready'); setName(n => n || f.name.replace(/\.pdf$/i, '').replace(/[-_]/g, ' '))
  }
  const reset = () => { setFile(null); setPhase('idle'); setRules([]); setSid(null); setInfo(null); setError(null); setFileErr(null); if (inputRef.current) inputRef.current.value = '' }
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'Something went wrong.')

  const process = async () => {
    if (!file || !name.trim()) { toast({ kind: 'error', title: 'Give the strategy a name first' }); return }
    setError(null)
    try {
      setPhase('uploading')
      let id = sid
      if (!id) { id = (await api.uploadStrategy(file, { name: name.trim(), description: desc, category: cat })).strategy.id; setSid(id) }
      setPhase('extracting')
      const r = await api.extract(id)
      setRules(r.rules); setInfo({ pages: r.pageCount, model: r.model, warnings: r.warnings }); setPhase('review'); refreshLive()
      toast({ kind: 'success', title: `${r.rules.length} rule${r.rules.length === 1 ? '' : 's'} extracted`, body: 'Review them carefully before confirming.' })
      notify('extraction', 'Rules ready to review', `${name.trim()}: ${r.rules.length} rules found`)
    } catch (e) { fail(e); setPhase('ready') }
  }
  const save = async (confirm: boolean) => {
    if (!sid) return
    setSaving(true); setError(null)
    try {
      const r = await api.saveRules(sid, rules, confirm); setRules(r.rules)
      await refreshLive()
      if (confirm) { setPhase('saved'); toast({ kind: 'success', title: 'Strategy confirmed', body: 'You can now analyze stocks and run backtests with it.' }) } else toast({ kind: 'success', title: 'Draft saved' })
    } catch (e) { fail(e) } finally { setSaving(false) }
  }
  const upd = (i: number, p: Partial<ServerRule>) => setRules(x => x.map((r, k) => (k === i ? { ...r, ...p } : r)))
  const stepIdx = phase === 'idle' || phase === 'ready' || phase === 'uploading' ? 0 : phase === 'extracting' ? 1 : phase === 'review' ? 2 : 3
  const pending = rules.filter(r => r.metric === 'unsupported' || (r.ambiguous && !r.user_acknowledged)).length

  const checks = file && !fileErr ? [
    { l: 'File format', v: 'PDF', done: true },
    { l: 'File size', v: `${sz(file.size)} of ${MAX_MB} MB`, done: true },
    { l: 'Document readability', v: phase === 'review' || phase === 'saved' ? 'Text found' : 'Checked on extraction', done: phase === 'review' || phase === 'saved' },
    { l: 'Page count', v: info ? `${info.pages} pages` : '—', done: !!info },
    { l: 'Extraction status', v: phase === 'extracting' ? 'Running…' : info ? `Complete` : 'Not started', done: !!info },
  ] : []

  const busy = phase === 'uploading' || phase === 'extracting'
  /** Opens the chosen file itself in a new tab. It never leaves the browser this way. */
  const preview = () => {
    if (!file) return
    const url = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
    window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  return (
    <div>
      <PageHeader title="Upload Strategy" sub="Upload a PDF of your trading rules. Quantora turns the text into rules you can check. Nothing is used until you confirm it." />
      <Steps current={stepIdx} />
      {error && <div className="mb-8"><Alert action={<button className="btn-icon -my-1.5" onClick={() => setError(null)} aria-label="Dismiss"><X size={15} /></button>}>{error}</Alert></div>}

      <div className="grid gap-x-14 gap-y-10 xl:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-9">
          <section aria-label="Document">
            <h2 className="t-section mb-4">Document</h2>
            {!file ? (<>
              <div onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]) }}
                onClick={() => inputRef.current?.click()} role="button" tabIndex={0} aria-label="Choose a PDF" onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                className={cn('flex min-h-[210px] cursor-pointer flex-col justify-between rounded-md p-5 transition-colors duration-150', drag ? 'bg-brand/15 outline outline-1 outline-brand' : 'bg-card hover:bg-elev')}>
                <div><p className="text-[15px] font-medium">{drag ? 'Drop to select this file' : 'Drop your strategy PDF here'}</p><p className="mt-1.5 text-sm leading-relaxed text-mute">One file, up to <span className="num">{MAX_MB} MB</span>. PDFs with selectable text give the best result.</p></div>
                <span className="btn-primary self-start">Choose PDF</span>
              </div>
              <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={e => pick(e.target.files?.[0])} />
              {fileErr && <div className="mt-3"><Alert>{fileErr}</Alert></div>}
            </>) : (
              <div className="surface p-5">
                <div className="flex gap-4">
                  {/* A small page, so the chosen document has a presence before it is read. */}
                  <svg width="46" height="60" viewBox="0 0 46 60" className="shrink-0" aria-hidden><path d="M1 1h32l12 12v46H1z" className="fill-bg stroke-faint" /><path d="M33 1v12h12" className="fill-none stroke-faint" /><path d="M8 23h30M8 30h30M8 37h22M8 44h27" className="stroke-line" strokeWidth="2" /></svg>
                  <div className="min-w-0 flex-1"><p className="break-words text-[15px] font-medium leading-snug">{file.name}</p><p className="num mt-1 text-[13px] text-mute">{sz(file.size)}{info ? `, ${info.pages} page${info.pages === 1 ? '' : 's'}` : ''}</p>
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1"><button type="button" className="btn-text" onClick={preview}>Open PDF</button>
                      {!busy && <><button type="button" className="btn-text !text-mute" onClick={() => { reset(); setTimeout(() => inputRef.current?.click(), 0) }}>Replace</button><button type="button" className="btn-text !text-mute" onClick={() => { reset(); toast({ kind: 'info', title: 'Selection cleared', body: sid ? 'The uploaded strategy remains in My Strategies.' : undefined }) }}>Remove</button></>}</div>
                  </div>
                </div>
                {busy && <div className="mt-5" role="status"><ProgressBar value={phase === 'uploading' ? 35 : 80} /><p className="mt-2 text-[13px] text-mute">{phase === 'uploading' ? 'Uploading to your private storage' : 'Reading the PDF and finding rules. This can take up to a minute.'}</p></div>}
              </div>
            )}
          </section>

          <section aria-label="Strategy details">
            <h2 className="t-section mb-4">Details</h2>
            <div className="space-y-5">
              <Field label="Strategy name"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Quality Value Screen" disabled={!!sid} maxLength={160} /></Field>
              <Select label="Category" value={cat} onChange={setCat} options={CATS} />
              <Field label="Description"><textarea className="input min-h-[76px] resize-y" value={desc} onChange={e => setDesc(e.target.value)} placeholder="What is this strategy trying to capture?" disabled={!!sid} maxLength={2000} /></Field>
              {phase === 'ready' && <button className="btn-primary w-full" onClick={process}>Upload and extract rules</button>}
            </div>
          </section>

          {checks.length > 0 && (
            <section aria-label="Document checks">
              <h2 className="t-section mb-2">Checks</h2>
              <dl>{checks.map(c => <div key={c.l} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 text-sm last:border-0"><dt className={c.done ? 'text-ink' : 'text-mute'}>{c.l}</dt><dd className={cn('text-[13px]', /\d/.test(c.v) && 'num', c.done ? 'text-up' : 'text-mute')}>{c.v}</dd></div>)}</dl>
            </section>
          )}
        </div>

        <section aria-label="Extracted rules" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="t-section">Extracted rules</h2><p className="t-note mt-1">{rules.length ? `${rules.length} rule${rules.length === 1 ? '' : 's'}. Compare each one with its original sentence.` : 'Rules appear here after the PDF is read.'}</p></div>
            {phase === 'review' && <button className="btn-ghost btn-sm" onClick={() => setAdding(blankRule())}>Add rule</button>}
          </div>
          {phase === 'extracting' && <RowsSkeleton rows={6} />}
          {(phase === 'idle' || phase === 'ready' || phase === 'uploading') && (
            <div className="border-t border-line py-8">
              <p className="text-[15px] font-semibold">What Quantora can read</p>
              <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-mute">Exact conditions, one per line. Anything it cannot read exactly is marked unsupported and never guessed.</p>
              <ul className="mt-5 max-w-[60ch] text-sm">{['Buy when the 14-day RSI is below 30', 'Volume above 1.5 times the 20-day average volume', 'Price above the 200-day moving average', 'Take profit at 8%, stop loss 4%'].map(x => <li key={x} className="border-b border-line py-2.5 last:border-0">“{x}”</li>)}</ul>
            </div>
          )}
          {(phase === 'review' || phase === 'saved') && (<>
            {info && info.warnings.length > 0 && <div className="mb-6 space-y-2">{info.warnings.map(w => <Alert key={w} tone="warn">{w}</Alert>)}</div>}
            {rules.length > 0 ? <RuleList rules={rules} readOnly={phase === 'saved'} onEdit={setEditing} onDelete={setDeleting} onAck={(i, b) => upd(i, { user_acknowledged: b })} />
              : <EmptyState title="No rules found" body="No trading rules were found in this PDF. Add rules yourself, or upload a different document." />}
            {phase === 'review' && (
              <div className="sticky bottom-0 mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-faint/60 bg-bg py-4">
                <p className={cn('mr-auto text-sm', pending > 0 ? 'text-warn' : 'text-mute')}>{pending > 0 ? `${pending} rule${pending === 1 ? ' needs' : 's need'} your review before you can confirm` : rules.length ? 'All rules are ready to confirm' : ''}</p>
                <button className="btn-ghost" disabled={saving} onClick={() => save(false)}>Save draft</button>
                <button className="btn-primary" disabled={saving || rules.length === 0 || pending > 0} onClick={() => save(true)}><Busy on={saving}>Confirm rules</Busy></button>
              </div>
            )}
            {phase === 'saved' && (
              <div className="mt-8 border-t-2 border-brand pt-5"><h3 className="text-[15px] font-semibold">Rules confirmed</h3><p className="mt-1 text-sm text-mute">This strategy is saved and ready to test.</p>
                <div className="mt-4 flex flex-wrap gap-3"><Link to="/analysis" className="btn-primary">Analyze a stock</Link><button className="btn-ghost" onClick={reset}>Upload another</button></div></div>
            )}
          </>)}
        </section>
      </div>

      <RuleEditor rule={editing !== null ? rules[editing] : adding} onClose={() => { setEditing(null); setAdding(null) }} onSave={r => { if (editing !== null) setRules(x => x.map((y, k) => (k === editing ? r : y))); else setRules(x => [...x, r]); setEditing(null); setAdding(null) }} />
      <ConfirmDialog open={deleting !== null} onClose={() => setDeleting(null)} danger title="Delete this rule?" body={deleting !== null ? `“${ruleTitle(rules[deleting] ?? { metric: '', period: null })}” will be removed from this strategy.` : ''} confirmLabel="Delete rule" onConfirm={() => setRules(x => x.filter((_, k) => k !== deleting))} />
    </div>
  )
}
