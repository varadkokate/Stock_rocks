import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Edit3, FileText, Loader2, Plus, RefreshCw, ScanText, Trash2, UploadCloud, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api, ApiError, type ServerRule } from '../lib/api'
import { blankRule, metricLabel, opText, ruleTitle, ruleValue, typeLabel, compareLabel, compareOptions, isVolumeMultiple, VOLUME_MULTIPLE } from '../lib/rules'
import { Badge, Card, CardHeader, EmptyState, Field, PageHeader, ProgressBar, Select } from '../components/ui/primitives'
import { ConfirmDialog, Modal } from '../components/ui/overlays'
import { cn } from '../lib/utils'

const steps = ['Upload PDF', 'Extract Rules', 'Review Rules', 'Confirm & Save']
const MAX_MB = 10
type Phase = 'idle' | 'ready' | 'uploading' | 'extracting' | 'review' | 'saved'
const sz = (b: number) => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB')
const CATS = ['Value', 'Growth', 'Quality', 'Technical', 'Hybrid']

function Stepper({ current }: { current: number }) {
  return (
    <ol className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
      {steps.map((s, i) => {
        const done = i < current, active = i === current
        return (
          <li key={s} className={cn('flex items-center gap-3 rounded-xl border p-3.5 transition', active ? 'border-brand/60 bg-brand/10' : done ? 'border-line bg-card' : 'border-line bg-card/40')}>
            <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold', done ? 'bg-up/15 text-up' : active ? 'bg-accent text-white' : 'bg-elev text-mute')}>{done ? <Check size={15} /> : i + 1}</span>
            <div><div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Step {i + 1}</div><div className="text-sm font-semibold">{s}</div></div>
          </li>
        )
      })}
    </ol>
  )
}

export function RuleCard({ rule, onEdit, onDelete, onAck, index = 0, readOnly }: { rule: ServerRule; onEdit?: () => void; onDelete?: () => void; onAck?: (b: boolean) => void; index?: number; readOnly?: boolean }) {
  const needsAck = rule.ambiguous && !rule.user_acknowledged
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ delay: Math.min(index, 8) * 0.05 }} className={cn('surface p-4', needsAck && 'border-warn/50')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-mute">Rule {index + 1}<Badge tone={rule.rule_type === 'entry' ? 'up' : rule.rule_type === 'stop_loss' ? 'down' : rule.rule_type === 'target' ? 'cyan' : 'brand'}>{typeLabel[rule.rule_type]}</Badge></div>
          <h4 className="mt-1.5 text-[15px] font-semibold">{ruleTitle(rule)}</h4>
        </div>
        <Badge tone={rule.metric === 'unsupported' ? 'down' : needsAck ? 'warn' : 'up'} dot>{rule.metric === 'unsupported' ? 'Unsupported' : needsAck ? 'Needs review' : 'Valid'}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg bg-elev/50 p-3">
        <div><div className="text-[11px] text-mute">Condition</div><div className="text-sm font-semibold">{opText[rule.operator]}</div></div>
        <div><div className="text-[11px] text-mute">Required value</div><div className="num text-sm font-semibold">{ruleValue(rule)}</div></div>
      </div>
      <p className="mt-3 border-l-2 border-brand/40 pl-3 text-xs italic text-mute">“{rule.original_text}” <span className="not-italic">{rule.source_page ? `— p.${rule.source_page}` : ''}</span></p>
      <div className="mt-2 text-[11px] text-mute">Extraction confidence <b className="num text-ink">{Math.round(rule.confidence * 100)}%</b></div>
      {rule.ambiguous && (
        <div className="mt-2 rounded-lg border border-warn/30 bg-warn/10 p-2.5 text-xs text-warn">
          <div className="flex items-start gap-1.5"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{rule.ambiguity_note || 'This rule is ambiguous.'}</div>
          {!readOnly && rule.metric !== 'unsupported' && <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold text-ink"><input type="checkbox" checked={!!rule.user_acknowledged} onChange={e => onAck?.(e.target.checked)} />I reviewed this rule and it is correct</label>}
        </div>
      )}
      {!readOnly && (
        <div className="mt-3 flex gap-2">
          <button className="btn-ghost !px-3 !py-1.5 !text-xs" onClick={onEdit}><Edit3 size={13} />Edit</button>
          <button className="btn-ghost !px-3 !py-1.5 !text-xs hover:!border-down/50 hover:!text-down" onClick={onDelete}><Trash2 size={13} />Delete</button>
        </div>
      )}
    </motion.div>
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
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Select label="Metric" value={r.metric} onChange={v => setR({ ...r, metric: v, period: ['sma', 'ema'].includes(v) ? r.period ?? 20 : v === 'rsi' ? 14 : null, value_unit: null, ...(r.compare_metric && !compareOptions[v]?.includes(r.compare_metric) ? { compare_metric: null, compare_period: null } : {}) })} options={METRIC_OPTS} />
            <Select label="Type" value={r.rule_type} onChange={v => setR({ ...r, rule_type: v as ServerRule['rule_type'] })} options={Object.entries(typeLabel).map(([value, label]) => ({ value, label }))} />
          </div>
          {r.metric === 'volume' && <Select label="Volume is measured in" value={isVolumeMultiple(r) ? 'multiple' : 'shares'} onChange={v => setR({ ...r, value_unit: v === 'multiple' ? VOLUME_MULTIPLE : null, period: v === 'multiple' ? r.period ?? 20 : null, value: null })} options={[{ value: 'multiple', label: 'Times the average volume' }, { value: 'shares', label: 'Number of shares' }]} />}
          {comparable.length > 0 && <div className="grid grid-cols-2 gap-3">
            <Select label="Compare with" value={r.compare_metric ?? ''} onChange={v => setR({ ...r, compare_metric: v || null, value: null, compare_period: ['sma', 'ema', 'highest_high', 'lowest_low'].includes(v) ? r.compare_period ?? 20 : null })} options={[{ value: '', label: 'A fixed number' }, ...comparable.map(value => ({ value, label: compareLabel[value] }))]} />
            {comparePeriod && <Field label="Over how many days"><input type="number" min={1} className="input num" value={r.compare_period ?? ''} onChange={e => setR({ ...r, compare_period: e.target.value ? Number(e.target.value) : null })} /></Field>}
          </div>}
          {usesPeriod && <Field label={isVolumeMultiple(r) ? 'Average over how many days' : 'Period'}><input type="number" min={1} className="input num" value={r.period ?? ''} onChange={e => setR({ ...r, period: e.target.value ? Number(e.target.value) : null })} /></Field>}
          <div className="grid grid-cols-2 gap-3">
            <Select label="Condition" value={r.operator} onChange={v => setR({ ...r, operator: v as ServerRule['operator'] })} options={Object.entries(opText).map(([value, label]) => ({ value, label: `${label} (${value})` }))} />
            <Field label="Required value"><input type="number" step="any" className="input num" value={r.value ?? ''} disabled={!!r.compare_metric} onChange={e => setR({ ...r, value: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          </div>
          <div className="rounded-lg border border-line bg-elev/30 p-3 text-xs"><div className="mb-1 font-semibold text-mute">Original text from your PDF (cannot be edited)</div><p className="italic">“{r.original_text}”</p></div>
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
      toast({ kind: 'success', title: `${r.rules.length} rule(s) extracted`, body: 'Review them carefully before confirming.' })
      notify('extraction', 'Rules ready to review', `${name.trim()}: ${r.rules.length} rule(s) found`)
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

  return (
    <div>
      <PageHeader eyebrow="Step-by-step" title="Upload Strategy" sub="Upload a PDF of your rules. The text is extracted and converted to structured rules for you to review — nothing is used until you confirm it." />
      <Stepper current={stepIdx} />
      {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-down/30 bg-down/10 p-3.5 text-sm text-down"><AlertTriangle size={16} className="mt-0.5 shrink-0" /><div className="flex-1">{error}</div><button onClick={() => setError(null)} aria-label="Dismiss"><X size={14} /></button></div>}

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title="1 · PDF document" sub={`Accepted: .pdf · Max ${MAX_MB} MB · must contain selectable text`} />
            <AnimatePresence mode="wait">
              {!file ? (
                <motion.div key="drop" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <div onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]) }}
                    onClick={() => inputRef.current?.click()} role="button" tabIndex={0} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                    className={cn('cursor-pointer rounded-xl border border-dashed p-8 text-center transition', drag ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/60 hover:bg-brand/5')}>
                    <div className="relative mx-auto mb-4 flex h-20 w-16 items-center justify-center rounded-lg border border-line bg-elev"><FileText size={30} className="text-down" /><span className="absolute -bottom-2 -right-3 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white"><UploadCloud size={15} /></span></div>
                    <p className="font-semibold">Drag & drop your strategy PDF</p>
                    <p className="mt-1 text-xs text-mute">or click to browse · PDF only · up to {MAX_MB} MB</p>
                    <button className="btn-primary mt-5" onClick={e => { e.stopPropagation(); inputRef.current?.click() }}><UploadCloud size={16} />Choose PDF</button>
                  </div>
                  <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={e => pick(e.target.files?.[0])} />
                  {fileErr && <div role="alert" className="mt-3 flex items-center gap-2 rounded-lg border border-down/30 bg-down/10 p-3 text-sm text-down"><AlertTriangle size={15} />{fileErr}</div>}
                </motion.div>
              ) : (
                <motion.div key="file" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                  <div className="flex items-center gap-3 rounded-xl border border-line bg-elev/40 p-3.5">
                    <div className="flex h-12 w-10 items-center justify-center rounded-md bg-down/15 text-down"><FileText size={22} /></div>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{file.name}</div><div className="num text-xs text-mute">{sz(file.size)}</div></div>
                    {phase === 'uploading' || phase === 'extracting' ? <Loader2 size={18} className="animate-spin text-brand" /> : <CheckCircle2 size={18} className="text-up" />}
                  </div>
                  {(phase === 'uploading' || phase === 'extracting') && <div className="mt-3"><div className="mb-1 text-xs text-mute">{phase === 'uploading' ? 'Uploading securely to private storage…' : 'Reading the PDF and extracting rules with AI (this can take up to a minute)…'}</div><ProgressBar value={phase === 'uploading' ? 35 : 80} /></div>}
                  {(phase === 'ready' || phase === 'review' || phase === 'saved') && (
                    <div className="mt-3 flex gap-2">
                      <button className="btn-ghost flex-1 !text-xs" onClick={() => { reset(); setTimeout(() => inputRef.current?.click(), 0) }}><RefreshCw size={13} />Replace</button>
                      <button className="btn-ghost flex-1 !text-xs hover:!text-down" onClick={() => { reset(); toast({ kind: 'info', title: 'Selection cleared', body: sid ? 'The uploaded strategy remains in My Strategies.' : undefined }) }}><X size={13} />Remove</button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </Card>

          <Card>
            <CardHeader title="Strategy details" />
            <div className="space-y-4">
              <Field label="Strategy name"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Quality Value Screen" disabled={!!sid} maxLength={160} /></Field>
              <Select label="Category" value={cat} onChange={setCat} options={CATS} />
              <Field label="Description"><textarea className="input min-h-[70px] resize-y" value={desc} onChange={e => setDesc(e.target.value)} placeholder="What is this strategy trying to capture?" disabled={!!sid} maxLength={2000} /></Field>
              {phase === 'ready' && <button className="btn-primary w-full" onClick={process}><ScanText size={16} />Upload & extract rules</button>}
            </div>
          </Card>

          <Card>
            <CardHeader title="PDF validation" />
            {checks.length === 0 ? <p className="py-4 text-center text-sm text-mute">Select a PDF to see validation checks.</p> : (
              <ul className="space-y-1">{checks.map(c => (
                <li key={c.l} className="flex items-center justify-between rounded-lg px-2 py-2.5 text-sm"><span className="flex items-center gap-2.5">{c.done ? <CheckCircle2 size={15} className="text-up" /> : phase === 'extracting' || phase === 'uploading' ? <Loader2 size={15} className="animate-spin text-brand" /> : <span className="h-3.5 w-3.5 rounded-full border border-line" />}{c.l}</span><span className="num text-xs text-mute">{c.v}</span></li>
              ))}</ul>
            )}
          </Card>
        </div>

        <div className="xl:col-span-3">
          <Card className="min-h-[420px]">
            <CardHeader title="2 · Extracted rules" sub={rules.length ? `${rules.length} rules · edit, delete or acknowledge before confirming` : 'Rules appear here after extraction'}
              right={phase === 'review' && <button className="btn-ghost !text-xs" onClick={() => setAdding(blankRule())}><Plus size={14} />Add rule</button>} />
            {phase === 'extracting' && <div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map(i => <div key={i} className="surface space-y-2 p-4"><div className="skeleton h-4 w-1/3" /><div className="skeleton h-5 w-2/3" /><div className="skeleton h-12" /></div>)}</div>}
            {(phase === 'idle' || phase === 'ready' || phase === 'uploading') && <EmptyState icon={<ScanText size={26} />} title="No rules yet" body="Upload a PDF and the rules found in it will appear here as editable cards." />}
            {(phase === 'review' || phase === 'saved') && (<>
              {info?.warnings.map(w => <div key={w} className="mb-3 rounded-lg border border-warn/30 bg-warn/10 p-3 text-xs text-warn">{w}</div>)}
              <div className="grid gap-3 sm:grid-cols-2">
                <AnimatePresence>{rules.map((r, i) => <RuleCard key={r.id ?? `n${i}-${r.original_text.slice(0, 12)}`} rule={r} index={i} readOnly={phase === 'saved'} onEdit={() => setEditing(i)} onDelete={() => setDeleting(i)} onAck={b => upd(i, { user_acknowledged: b })} />)}</AnimatePresence>
                {rules.length === 0 && <div className="sm:col-span-2"><EmptyState title="No rules found" body="The AI found no trading rules in this PDF. Add rules manually or upload a different document." /></div>}
              </div>
              {phase === 'review' && (
                <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
                  {pending > 0 && <span className="mr-auto text-xs text-warn">{pending} rule(s) still need your review</span>}
                  <button className="btn-ghost" disabled={saving} onClick={() => save(false)}>Save draft</button>
                  <button className="btn-primary" disabled={saving || rules.length === 0 || pending > 0} onClick={() => save(true)}>{saving ? <Loader2 size={15} className="animate-spin" /> : null}Confirm rules<ArrowRight size={15} /></button>
                </div>
              )}
              {phase === 'saved' && (
                <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-up/30 bg-up/10 p-4"><CheckCircle2 className="text-up" /><div className="flex-1 text-sm"><b>Rules confirmed and saved.</b> This strategy is ready for analysis.</div><Link to="/analysis" className="btn-primary">Analyze a stock<ArrowRight size={15} /></Link><button className="btn-ghost" onClick={reset}>Upload another</button></div>
              )}
            </>)}
          </Card>
        </div>
      </div>

      <RuleEditor rule={editing !== null ? rules[editing] : adding} onClose={() => { setEditing(null); setAdding(null) }} onSave={r => { if (editing !== null) setRules(x => x.map((y, k) => (k === editing ? r : y))); else setRules(x => [...x, r]); setEditing(null); setAdding(null) }} />
      <ConfirmDialog open={deleting !== null} onClose={() => setDeleting(null)} danger title="Delete this rule?" body={deleting !== null ? `“${ruleTitle(rules[deleting] ?? { metric: '', period: null })}” will be removed from this strategy.` : ''} confirmLabel="Delete rule" onConfirm={() => setRules(x => x.filter((_, k) => k !== deleting))} />
    </div>
  )
}
