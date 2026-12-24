import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { cn } from '../../lib/utils'

function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [open, onClose])
}

/** Keeps Tab inside the dialog, and gives focus back to where it was when the dialog closes. */
function useFocusTrap(open: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])') ?? [])]
    if (!ref.current?.contains(before)) ref.current?.focus()
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !ref.current?.contains(document.activeElement)) return
      const l = items(), at = document.activeElement
      if (e.shiftKey && (at === l[0] || at === ref.current)) { e.preventDefault(); l.at(-1)?.focus() } else if (!e.shiftKey && at === l.at(-1)) { e.preventDefault(); l[0]?.focus() }
    }
    document.addEventListener('keydown', k)
    return () => { document.removeEventListener('keydown', k); before?.focus?.() }
  }, [open])
  return ref
}

export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEsc(open, onClose)
  const ref = useFocusTrap(open)
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] !m-0 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-scrim/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={onClose} />
          <motion.div ref={ref} tabIndex={-1} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
            className={cn('relative flex max-h-[92vh] w-full flex-col rounded-t-lg bg-card shadow-pop outline-none sm:max-h-[88vh] sm:rounded-lg', width)}>
            <div className="flex items-center justify-between gap-4 border-b border-line py-3 pl-6 pr-3"><h2 className="t-section min-w-0 truncate">{title}</h2><button onClick={onClose} className="btn-icon" aria-label="Close"><X size={17} /></button></div>
            <div className="overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-6 py-3.5">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel = 'Confirm', danger }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; body: string; confirmLabel?: string; danger?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-md"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className={danger ? 'btn-danger' : 'btn-primary'} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</button></>}>
      <p className="text-sm leading-relaxed text-mute">{body}</p>
    </Modal>
  )
}

export function Drawer({ open, onClose, title, subtitle, children, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: string; subtitle?: ReactNode; children: ReactNode; width?: string }) {
  useEsc(open, onClose)
  const ref = useFocusTrap(open)
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] !m-0" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-scrim/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={onClose} />
          <motion.aside ref={ref} tabIndex={-1} initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
            className={cn('absolute right-0 top-0 flex h-full w-full flex-col bg-card shadow-pop outline-none', width)}>
            <div className="flex items-start justify-between gap-4 border-b border-line py-4 pl-6 pr-3"><div className="min-w-0"><h2 className="t-section">{title}</h2>{subtitle && <div className="t-note mt-0.5">{subtitle}</div>}</div><button onClick={onClose} className="btn-icon -mt-1" aria-label="Close panel"><X size={17} /></button></div>
            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

const edge = { success: 'border-l-up', error: 'border-l-down', info: 'border-l-faint', warning: 'border-l-warn' }
export function ToastHost() {
  const { toasts, dismissToast } = useApp()
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[200] flex w-[min(92vw,340px)] flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map(t => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={cn('popover pointer-events-auto flex items-start gap-3 border-l-2 py-3 pl-4 pr-2', edge[t.kind])}>
            <div className="min-w-0 flex-1"><div className="text-sm font-medium">{t.title}</div>{t.body && <div className="mt-0.5 text-[13px] leading-snug text-mute">{t.body}</div>}</div>
            <button onClick={() => dismissToast(t.id)} className="btn-icon !h-6 !w-6" aria-label="Dismiss"><X size={13} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
