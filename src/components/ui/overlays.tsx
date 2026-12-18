import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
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

export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEsc(open, onClose)
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div initial={{ opacity: 0, y: 20, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.97 }} transition={{ duration: 0.2 }}
            className={cn('surface gradient-border relative max-h-[88vh] w-full overflow-y-auto bg-card', width)}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h3 className="text-base font-bold">{title}</h3>
              <button onClick={onClose} className="rounded-md p-1 text-mute hover:bg-elev hover:text-ink" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="p-5">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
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
      <div className="flex gap-3">
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', danger ? 'bg-down/15 text-down' : 'bg-brand/15 text-brand')}><AlertTriangle size={18} /></div>
        <p className="text-sm text-mute">{body}</p>
      </div>
    </Modal>
  )
}

export function Drawer({ open, onClose, title, subtitle, children, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: string; subtitle?: ReactNode; children: ReactNode; width?: string }) {
  useEsc(open, onClose)
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 320, damping: 36 }}
            className={cn('absolute right-0 top-0 flex h-full w-full flex-col border-l border-line bg-panel shadow-2xl', width)}>
            <div className="flex items-start justify-between border-b border-line px-5 py-4">
              <div><h3 className="text-base font-bold">{title}</h3>{subtitle && <div className="mt-1 text-xs text-mute">{subtitle}</div>}</div>
              <button onClick={onClose} className="rounded-md p-1 text-mute hover:bg-elev hover:text-ink" aria-label="Close panel"><X size={18} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

const toastIcon = { success: <CheckCircle2 size={18} className="text-up" />, error: <XCircle size={18} className="text-down" />, info: <Info size={18} className="text-brand" />, warning: <AlertTriangle size={18} className="text-warn" /> }
export function ToastHost() {
  const { toasts, dismissToast } = useApp()
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[200] flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map(t => (
          <motion.div key={t.id} layout initial={{ opacity: 0, x: 40, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }}
            className="glass pointer-events-auto flex items-start gap-3 rounded-xl border border-line p-3.5 shadow-2xl">
            <div className="mt-0.5">{toastIcon[t.kind]}</div>
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{t.title}</div>{t.body && <div className="mt-0.5 text-xs text-mute">{t.body}</div>}</div>
            <button onClick={() => dismissToast(t.id)} className="text-mute hover:text-ink" aria-label="Dismiss"><X size={14} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
