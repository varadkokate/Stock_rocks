import { Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ServerRule } from '../lib/api'
import { opText, ruleTitle, ruleValue, typeLabel } from '../lib/rules'
import { Badge } from './ui/primitives'
import { cn } from '../lib/utils'

const groups: { type: ServerRule['rule_type']; title: string }[] = [
  { type: 'entry', title: 'Entry conditions' }, { type: 'filter', title: 'Filters' }, { type: 'exit', title: 'Exit conditions' }, { type: 'target', title: 'Profit target' }, { type: 'stop_loss', title: 'Stop-loss' },
]
interface Handlers { onEdit?: (i: number) => void; onDelete?: (i: number) => void; onAck?: (i: number, b: boolean) => void; readOnly?: boolean }

/** One rule, written the way a person would say it, with the sentence it came from. */
export function RuleRow({ rule, index, onEdit, onDelete, onAck, readOnly }: { rule: ServerRule; index: number } & Handlers) {
  const unsupported = rule.metric === 'unsupported', needsAck = rule.ambiguous && !rule.user_acknowledged
  return (
    <li className="border-b border-line py-4 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="min-w-0 text-[15px]">{unsupported ? <span className="text-mute">{ruleTitle(rule)}</span> : <><span className="font-medium">{ruleTitle(rule)}</span> <span className="text-mute">{opText[rule.operator].toLowerCase()}</span> <span className={cn('font-medium', /^[\d.−-]+( days|%)?$/.test(ruleValue(rule)) && 'num')}>{ruleValue(rule)}</span></>}</p>
        <Badge tone={unsupported ? 'down' : needsAck ? 'warn' : 'up'} dot>{unsupported ? 'Unsupported' : needsAck ? 'Needs review' : 'Valid'}</Badge>
      </div>
      <p className="mt-1.5 max-w-[70ch] text-sm leading-relaxed text-mute">“{rule.original_text}”</p>
      {rule.ambiguous && (
        <div className="mt-3 border-l-2 border-warn pl-3 text-sm">
          <p className="text-warn">{rule.ambiguity_note || 'This rule can be read in more than one way.'}</p>
          {!readOnly && !unsupported && <label className="mt-2 inline-flex cursor-pointer items-center gap-2.5"><input type="checkbox" className="h-4 w-4" checked={!!rule.user_acknowledged} onChange={e => onAck?.(index, e.target.checked)} />I reviewed this rule and it is correct</label>}
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-mute">
        <span>Rule <span className="num">{index + 1}</span></span>{rule.source_page && <span>Page <span className="num">{rule.source_page}</span></span>}<span>Confidence <span className="num">{Math.round(rule.confidence * 100)}%</span></span>
        {!readOnly && <span className="ml-auto flex gap-4"><button type="button" className="btn-text" onClick={() => onEdit?.(index)}>Edit</button><button type="button" className="btn-text !text-mute hover:!text-down" onClick={() => onDelete?.(index)}>Delete</button></span>}
      </div>
    </li>
  )
}
/** Rules in the order they act: what opens a trade, then what closes it. Numbers follow the order in the document. */
export function RuleList({ rules, ...h }: { rules: ServerRule[] } & Handlers) {
  const known = new Set(groups.map(g => g.type))
  const all = [...groups, ...[...new Set(rules.map(r => r.rule_type))].filter(t => !known.has(t)).map(type => ({ type, title: typeLabel[type] ?? 'Other' }))]
  return (
    <div className="space-y-6">{all.map(g => {
      const rows = rules.map((rule, index) => ({ rule, index })).filter(x => x.rule.rule_type === g.type)
      return rows.length > 0 && <div key={g.type}><h3 className="border-b border-faint/60 pb-2 text-[13px] text-mute">{g.title}</h3><ul>{rows.map(x => <RuleRow key={x.rule.id ?? `n${x.index}`} {...x} {...h} />)}</ul></div>
    })}</div>
  )
}
export const Busy = ({ on, children }: { on: boolean; children: ReactNode }) => <>{on && <Loader2 size={15} className={cn('animate-spin')} />}{children}</>
