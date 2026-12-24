import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MoreHorizontal, Search } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { api, ApiError, type LiveStrategy, type ServerRule } from '../lib/api'
import { blankRule } from '../lib/rules'
import { Alert, Badge, Dropdown, EmptyState, ErrorState, Field, MenuItem, MenuRule, PageHeader, RowsSkeleton, Segmented, Select } from '../components/ui/primitives'
import { ConfirmDialog, Drawer, Modal } from '../components/ui/overlays'
import { Busy, RuleList } from '../components/rules'
import { RuleEditor } from './UploadStrategy'
import { fmtDate } from '../lib/utils'

const statusTone = { confirmed: 'up', needs_review: 'warn', uploaded: 'neutral', extracting: 'brand', failed: 'down' } as const
const statusText = { confirmed: 'Confirmed', needs_review: 'Needs review', uploaded: 'Uploaded', extracting: 'Extracting', failed: 'Failed' } as const
const ruleCount = (s: LiveStrategy) => { const x = s.extracted_rules as { count: number }[] | undefined; return x?.[0]?.count ?? 0 }

export default function MyStrategies() {
  const { liveStrategies, liveLoading, liveError, refreshLive, toast, setLiveStrategyId } = useApp()
  const nav = useNavigate()
  const [q, setQ] = useState(''); const [cat, setCat] = useState('All'); const [sort, setSort] = useState('Newest modified')
  const [view, setView] = useState<'List' | 'Grid'>('List')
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
    <Dropdown width="w-48" trigger={() => <button className="btn-icon !h-8 !w-8" aria-label={`Actions for ${s.name}`}><MoreHorizontal size={17} /></button>}>
      {close => (<>
        <MenuItem onClick={() => { close(); openRules(s, 'view') }}>View strategy</MenuItem>
        <MenuItem onClick={() => { close(); openRules(s, 'edit') }}>Edit rules</MenuItem>
        <MenuItem onClick={() => { close(); setRenaming(s); setNewName(s.name) }}>Rename</MenuItem>
        <MenuItem onClick={() => { close(); run(() => api.duplicateStrategy(s.id), 'Strategy duplicated') }}>Duplicate</MenuItem>
        <MenuItem onClick={() => { close(); analyze(s) }}>Start analysis</MenuItem>
        <MenuRule />
        <MenuItem danger onClick={() => { close(); setDeleting(s) }}>Delete</MenuItem>
      </>)}
    </Dropdown>
  )
  const badge = (s: LiveStrategy) => <Badge tone={statusTone[s.status]} dot>{statusText[s.status]}</Badge>
  const name = (s: LiveStrategy) => <button type="button" className="text-left text-[15px] font-medium leading-snug underline-offset-4 hover:underline" onClick={() => openRules(s, 'view')}>{s.name}</button>
  /** The next useful thing to do with a strategy depends on where it stands. */
  const next = (s: LiveStrategy) => s.status === 'confirmed' ? <button className="btn-text" onClick={() => analyze(s)}>Start analysis</button> : s.status === 'needs_review' ? <button className="btn-text" onClick={() => openRules(s, 'edit')}>Review rules</button> : <button className="btn-text !text-mute" onClick={() => openRules(s, 'view')}>View</button>

  return (
    <div>
      <PageHeader title="My Strategies" sub="Strategies read from your PDFs. Confirm the rules of a strategy before you test it." actions={<Link to="/upload" className="btn-primary">New strategy</Link>} />
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="relative w-full min-w-[200px] sm:w-auto sm:flex-1 sm:max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" /><input className="input pl-9" placeholder="Strategy or PDF name" value={q} onChange={e => setQ(e.target.value)} aria-label="Search strategies" /></div>
        <Select value={cat} onChange={setCat} options={[{ value: 'All', label: 'All categories' }, 'Value', 'Growth', 'Quality', 'Technical', 'Hybrid']} className="w-40" ariaLabel="Category" />
        <Select value={sort} onChange={setSort} options={['Newest modified', 'Newest created', 'Oldest created', 'Name A–Z']} className="w-44" ariaLabel="Sort by" />
        <div className="sm:ml-auto"><Segmented options={['List', 'Grid'] as const} value={view} onChange={setView} /></div>
      </div>
      {err && <div className="my-4"><Alert>{err}</Alert></div>}

      {liveLoading && !liveStrategies.length ? <RowsSkeleton />
        : liveError ? <div className="mt-6"><ErrorState title="Could not load strategies" body={liveError} onRetry={refreshLive} /></div>
        : list.length === 0 ? <div className="mt-6"><EmptyState title={liveStrategies.length ? 'No strategies match' : 'No strategies yet'} body={liveStrategies.length ? 'Try a different search or category.' : 'Upload a PDF of your trading rules. Quantora reads the conditions, and you check them before any test.'} action={liveStrategies.length ? <button className="btn-ghost" onClick={() => { setQ(''); setCat('All') }}>Clear filters</button> : <Link to="/upload" className="btn-primary">Upload a PDF</Link>} /></div>
        : view === 'Grid' ? (
          <ul className="mt-6 grid gap-x-10 md:grid-cols-2 xl:grid-cols-3">
            {list.map(s => (
              <li key={s.id} className="flex flex-col border-t border-line py-5">
                <div className="flex items-start justify-between gap-3">{name(s)}<div className="-mt-1">{menu(s)}</div></div>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-mute">{s.description || 'No description'}</p>
                {s.status === 'failed' && s.extraction_error && <p className="mt-2 text-[13px] text-down">{s.extraction_error}</p>}
                <p className="mt-3 text-[13px] text-mute"><span className="num">{ruleCount(s)}</span> rules, <span className="num">{s.page_count ?? '—'}</span> pages, {s.category}</p>
                <div className="mt-3 flex items-center justify-between">{badge(s)}{next(s)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <table className="mt-4 w-full">
            <thead><tr><th className="th">Strategy</th><th className="th hidden !text-right sm:table-cell">Rules</th><th className="th hidden lg:table-cell">Category</th><th className="th hidden xl:table-cell">Created</th><th className="th hidden md:table-cell">Modified</th><th className="th hidden sm:table-cell">Status</th><th className="th"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{list.map(s => (
              <tr key={s.id} className="align-top">
                <td className="td w-full max-w-0 !whitespace-normal !py-4 sm:max-w-[420px]">{name(s)}<div className="mt-1 truncate text-[13px] text-mute">{s.pdf_filename ?? 'No PDF'}</div>{s.status === 'failed' && s.extraction_error && <div className="mt-1 text-[13px] text-down">{s.extraction_error}</div>}<div className="mt-2 sm:hidden">{badge(s)}</div></td>
                <td className="td num hidden !py-[18px] text-right sm:table-cell">{ruleCount(s)}</td>
                <td className="td hidden !py-[18px] text-mute lg:table-cell">{s.category}</td>
                <td className="td num hidden !py-[18px] text-mute xl:table-cell">{fmtDate(s.created_at)}</td>
                <td className="td num hidden !py-[18px] text-mute md:table-cell">{fmtDate(s.updated_at)}</td>
                <td className="td hidden !py-[18px] sm:table-cell">{badge(s)}</td>
                <td className="td !py-3"><div className="flex items-center justify-end gap-2"><span className="hidden md:block">{next(s)}</span>{menu(s)}</div></td>
              </tr>
            ))}</tbody>
          </table>
        )}

      <Drawer open={!!viewing} onClose={() => setViewing(null)} width="max-w-xl" title={viewing?.name ?? ''} subtitle={viewing && `${viewing.pdf_filename ?? 'No PDF'}, ${viewing.extracted_rules.length} rules`}>
        {viewing && (
          <div className="space-y-6">
            {viewing.description && <p className="text-sm leading-relaxed text-mute">{viewing.description}</p>}
            {viewing.extracted_rules.length ? <RuleList rules={viewing.extracted_rules} readOnly /> : <EmptyState title="No rules saved" body="This document has not been read successfully yet." />}
            <button className="btn-primary w-full" onClick={() => { analyze(viewing); setViewing(null) }}>Start analysis</button>
          </div>
        )}
      </Drawer>

      <Modal open={!!editing} onClose={() => setEditing(null)} width="max-w-2xl" title={editing ? `Edit rules of ${editing.s.name}` : 'Edit rules'}
        footer={<><button className="btn-ghost mr-auto" onClick={() => setRuleEdit({ i: null, rule: blankRule() })}>Add rule</button><button className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button><button className="btn-primary" disabled={busy} onClick={saveEdits}><Busy on={busy}>Save</Busy></button></>}>
        {editing && (editing.rules.length ? <RuleList rules={editing.rules} onEdit={i => setRuleEdit({ i, rule: editing.rules[i] })} onDelete={i => setEditing({ ...editing, rules: editing.rules.filter((_, k) => k !== i) })} onAck={(i, b) => setEditing({ ...editing, rules: editing.rules.map((x, k) => (k === i ? { ...x, user_acknowledged: b } : x)) })} />
          : <EmptyState title="No rules" body="Add a rule to get started." />)}
        {err && editing && <div className="mt-4"><Alert>{err}</Alert></div>}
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
