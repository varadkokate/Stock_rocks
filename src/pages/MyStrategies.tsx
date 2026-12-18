import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Copy, Edit3, Eye, FileText, FolderKanban, LayoutGrid, Loader2, MoreHorizontal, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api, ApiError, type LiveStrategy, type ServerRule } from '../lib/api'
import { blankRule, ruleTitle } from '../lib/rules'
import { Badge, Card, CardSkeleton, Dropdown, EmptyState, ErrorState, Field, MenuItem, PageHeader, Segmented, Select } from '../components/ui/primitives'
import { ConfirmDialog, Drawer, Modal } from '../components/ui/overlays'
import { RuleCard, RuleEditor } from './UploadStrategy'
import { cn, fmtDate } from '../lib/utils'

const statusTone = { confirmed: 'up', needs_review: 'warn', uploaded: 'neutral', extracting: 'brand', failed: 'down' } as const
const statusText = { confirmed: 'Confirmed', needs_review: 'Needs review', uploaded: 'Uploaded', extracting: 'Extracting', failed: 'Failed' } as const
const ruleCount = (s: LiveStrategy) => { const x = s.extracted_rules as { count: number }[] | undefined; return x?.[0]?.count ?? 0 }

export default function MyStrategies() {
  const { liveStrategies, liveLoading, liveError, refreshLive, toast, setLiveStrategyId } = useApp()
  const nav = useNavigate()
  const [q, setQ] = useState(''); const [cat, setCat] = useState('All'); const [sort, setSort] = useState('Newest modified')
  const [view, setView] = useState<'Grid' | 'List'>('Grid')
  const [viewing, setViewing] = useState<(LiveStrategy & { extracted_rules: ServerRule[] }) | null>(null)
  const [editing, setEditing] = useState<{ s: LiveStrategy; rules: ServerRule[] } | null>(null)
  const [ruleEdit, setRuleEdit] = useState<{ i: number | null; rule: ServerRule } | null>(null)
  const [renaming, setRenaming] = useState<LiveStrategy | null>(null); const [newName, setNewName] = useState('')
  const [deleting, setDeleting] = useState<LiveStrategy | null>(null)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)

  const list = useMemo(() => {
    const l = liveStrategies.filter(s => (cat === 'All' || s.category === cat) && (s.name + (s.pdf_filename ?? '')).toLowerCase().includes(q.toLowerCase()))
    const by: Record<string, (a: LiveStrategy, b: LiveStrategy) => number> = {
      'Newest modified': (a, b) => b.updated_at.localeCompare(a.updated_at), 'Newest created': (a, b) => b.created_at.localeCompare(a.created_at),
      'Oldest created': (a, b) => a.created_at.localeCompare(b.created_at), 'Name A–Z': (a, b) => a.name.localeCompare(b.name),
    }
    return [...l].sort(by[sort])
  }, [liveStrategies, q, cat, sort])

  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true); setErr(null)
    try { await f(); await refreshLive(); toast({ kind: 'success', title: ok }); return true } catch (e) { const m = e instanceof ApiError ? e.message : 'Action failed'; setErr(m); toast({ kind: 'error', title: m }); return false } finally { setBusy(false) }
  }
  const analyze = (s: LiveStrategy) => {
    if (s.status !== 'confirmed') { toast({ kind: 'warning', title: 'Confirm this strategy first', body: 'Open Edit rules, review, and confirm before analysis.' }); return }
    setLiveStrategyId(s.id); nav('/analysis')
  }
  const openRules = async (s: LiveStrategy, mode: 'view' | 'edit') => {
    try { const { strategy } = await api.strategy(s.id); if (mode === 'view') setViewing(strategy); else setEditing({ s, rules: strategy.extracted_rules }) } catch (e) { toast({ kind: 'error', title: (e as Error).message }) }
  }
  const saveEdits = async () => {
    if (!editing) return
    const confirm = editing.s.status === 'confirmed' || editing.rules.every(r => !r.ambiguous || r.user_acknowledged)
    const ok = await run(() => api.saveRules(editing.s.id, editing.rules, confirm), confirm ? 'Rules saved and confirmed' : 'Rules saved')
    if (ok) setEditing(null)
  }

  const menu = (s: LiveStrategy) => (
    <Dropdown width="w-52" trigger={() => <button className="rounded-md p-1.5 text-mute hover:bg-elev hover:text-ink" aria-label={`Actions for ${s.name}`}><MoreHorizontal size={17} /></button>}>
      {close => (<>
        <MenuItem icon={<Eye size={15} />} onClick={() => { close(); openRules(s, 'view') }}>View strategy</MenuItem>
        <MenuItem icon={<Edit3 size={15} />} onClick={() => { close(); openRules(s, 'edit') }}>Edit rules</MenuItem>
        <MenuItem icon={<Pencil size={15} />} onClick={() => { close(); setRenaming(s); setNewName(s.name) }}>Rename</MenuItem>
        <MenuItem icon={<Copy size={15} />} onClick={() => { close(); run(() => api.duplicateStrategy(s.id), 'Strategy duplicated') }}>Duplicate</MenuItem>
        <MenuItem icon={<Play size={15} />} onClick={() => { close(); analyze(s) }}>Start analysis</MenuItem>
        <div className="my-1 h-px bg-line" />
        <MenuItem icon={<Trash2 size={15} />} danger onClick={() => { close(); setDeleting(s) }}>Delete</MenuItem>
      </>)}
    </Dropdown>
  )
  const badge = (s: LiveStrategy) => <Badge tone={statusTone[s.status]} dot>{statusText[s.status]}</Badge>

  return (
    <div>
      <PageHeader title="My Strategies" sub="Strategies extracted from your PDFs. Only confirmed strategies can be used for analysis and backtests." actions={<Link to="/upload" className="btn-primary"><Plus size={16} />New strategy</Link>} />
      <Card className="mb-5 !p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="input pl-9" placeholder="Search strategies or PDF names" value={q} onChange={e => setQ(e.target.value)} aria-label="Search strategies" /></div>
          <Select value={cat} onChange={setCat} options={['All', 'Value', 'Growth', 'Quality', 'Technical', 'Hybrid']} className="w-40" />
          <Select value={sort} onChange={setSort} options={['Newest modified', 'Newest created', 'Oldest created', 'Name A–Z']} className="w-48" />
          <Segmented options={['Grid', 'List'] as const} value={view} onChange={setView} size="sm" />
        </div>
      </Card>
      {err && <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-down/30 bg-down/10 p-3 text-sm text-down"><AlertTriangle size={15} />{err}</div>}

      {liveLoading && !liveStrategies.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <CardSkeleton key={i} />)}</div>
        : liveError ? <ErrorState title="Could not load strategies" body={liveError} onRetry={refreshLive} />
        : list.length === 0 ? <EmptyState icon={<FolderKanban size={26} />} title={liveStrategies.length ? 'No strategies match' : 'No strategies yet'} body={liveStrategies.length ? 'Try a different search or filter.' : 'Upload a PDF of your trading rules to create your first strategy.'} action={<Link to="/upload" className="btn-primary">Upload PDF</Link>} />
        : view === 'Grid' ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <AnimatePresence>
              {list.map((s, i) => (
                <motion.div layout key={s.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ delay: i * 0.04 }} whileHover={{ y: -3 }} className="surface flex flex-col p-5 transition hover:border-brand/40">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><div className="mb-2 flex items-center gap-2">{badge(s)}<Badge>{s.category}</Badge></div><h3 className="truncate text-base font-bold">{s.name}</h3></div>{menu(s)}
                  </div>
                  <p className="mt-1.5 line-clamp-2 min-h-[2rem] text-xs text-mute">{s.description || 'No description'}</p>
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-mute"><FileText size={13} className="text-down" /><span className="truncate">{s.pdf_filename ?? 'No PDF'}</span></div>
                  {s.status === 'failed' && s.extraction_error && <p className="mt-2 text-xs text-down">{s.extraction_error}</p>}
                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-elev/50 p-3 text-center">
                    <div><div className="num text-lg font-semibold">{ruleCount(s)}</div><div className="text-[10px] uppercase tracking-wider text-mute">Rules</div></div>
                    <div><div className="num text-lg font-semibold">{s.page_count ?? '—'}</div><div className="text-[10px] uppercase tracking-wider text-mute">PDF pages</div></div>
                  </div>
                  <div className="mt-3 flex justify-between text-[11px] text-mute"><span>Created {fmtDate(s.created_at)}</span><span>Modified {fmtDate(s.updated_at)}</span></div>
                  <button className={cn('btn-ghost mt-4 w-full', s.status !== 'confirmed' && 'opacity-60')} onClick={() => analyze(s)}><Play size={14} />Start analysis</button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <Card pad={false} className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-line bg-panel/60"><tr>{['Strategy', 'PDF', 'Rules', 'Created', 'Modified', 'Status', ''].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line/60">{list.map(s => (
                <tr key={s.id} className="hover:bg-elev/40"><td className="td"><div className="font-semibold">{s.name}</div><div className="text-xs text-mute">{s.category}</div></td><td className="td text-mute">{s.pdf_filename}</td><td className="td num">{ruleCount(s)}</td><td className="td num text-mute">{fmtDate(s.created_at)}</td><td className="td num text-mute">{fmtDate(s.updated_at)}</td><td className="td">{badge(s)}</td><td className="td">{menu(s)}</td></tr>
              ))}</tbody>
            </table>
          </Card>
        )}

      <Drawer open={!!viewing} onClose={() => setViewing(null)} width="max-w-xl" title={viewing?.name ?? ''} subtitle={viewing && <span>{viewing.pdf_filename} · {viewing.extracted_rules.length} rules</span>}>
        {viewing && (
          <div className="space-y-5">
            <p className="text-sm text-mute">{viewing.description || 'No description'}</p>
            <div className="space-y-3">{viewing.extracted_rules.map((r, i) => <RuleCard key={r.id} rule={r} index={i} readOnly />)}</div>
            <button className="btn-primary w-full" onClick={() => { analyze(viewing); setViewing(null) }}><Play size={15} />Start analysis</button>
          </div>
        )}
      </Drawer>

      <Modal open={!!editing} onClose={() => setEditing(null)} width="max-w-3xl" title={`Edit rules · ${editing?.s.name ?? ''}`}
        footer={<><button className="btn-ghost" onClick={() => setRuleEdit({ i: null, rule: blankRule() })}><Plus size={14} />Add rule</button><button className="btn-primary" disabled={busy} onClick={saveEdits}>{busy && <Loader2 size={14} className="animate-spin" />}Save</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {editing?.rules.map((r, i) => <RuleCard key={r.id ?? i} rule={r} index={i} onEdit={() => setRuleEdit({ i, rule: r })} onDelete={() => setEditing({ ...editing, rules: editing.rules.filter((_, k) => k !== i) })} onAck={b => setEditing({ ...editing, rules: editing.rules.map((x, k) => (k === i ? { ...x, user_acknowledged: b } : x)) })} />)}
          {editing?.rules.length === 0 && <div className="sm:col-span-2"><EmptyState title="No rules" body="Add a rule to get started." /></div>}
        </div>
      </Modal>
      <RuleEditor rule={ruleEdit?.rule ?? null} onClose={() => setRuleEdit(null)} onSave={r => { if (editing && ruleEdit) setEditing({ ...editing, rules: ruleEdit.i === null ? [...editing.rules, r] : editing.rules.map((x, k) => (k === ruleEdit.i ? r : x)) }); setRuleEdit(null) }} />

      <Modal open={!!renaming} onClose={() => setRenaming(null)} title="Rename strategy" width="max-w-md"
        footer={<><button className="btn-ghost" onClick={() => setRenaming(null)}>Cancel</button><button className="btn-primary" disabled={!newName.trim() || busy} onClick={async () => { if (await run(() => api.patchStrategy(renaming!.id, { name: newName.trim() }), 'Strategy renamed')) setRenaming(null) }}>Save</button></>}>
        <Field label="Strategy name"><input className="input" autoFocus value={newName} onChange={e => setNewName(e.target.value)} maxLength={160} /></Field>
      </Modal>
      <ConfirmDialog open={!!deleting} danger onClose={() => setDeleting(null)} title="Delete strategy?" body={`“${deleting?.name}”, its rules and its stored PDF will be permanently deleted. Existing analyses and backtests for it are deleted too.`} confirmLabel="Delete strategy" onConfirm={() => run(() => api.deleteStrategy(deleting!.id), 'Strategy deleted')} />
    </div>
  )
}
