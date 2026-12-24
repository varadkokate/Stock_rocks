import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { strategies as seed, type Strategy } from '../data/mock'
import { api, type LiveStrategy, type SymbolHit } from '../lib/api'
import { defaultSettings, loadSettings, saveSettings, type SaveResult, type Settings } from '../lib/settings'
import { useAuth } from './AuthContext'

export type { Settings }
export interface Notice { id: number; title: string; body: string; at: number; unread: boolean }
export interface Toast { id: number; kind: 'success' | 'error' | 'info' | 'warning'; title: string; body?: string }

export type LiveStock = Pick<SymbolHit, 'symbol' | 'exchange'> & { name?: string | null }
interface Ctx {
  liveStrategies: LiveStrategy[]
  liveLoading: boolean
  liveError: string | null
  refreshLive: () => Promise<void>
  selected: LiveStock | null
  selectLive: (s: LiveStock) => void
  liveStrategyId: string
  setLiveStrategyId: (id: string) => void
  strategies: Strategy[]
  setStrategies: (f: (s: Strategy[]) => Strategy[]) => void
  selectedStock: string
  selectStock: (s: string) => void
  selectedStrategy: string
  setSelectedStrategy: (s: string) => void
  recent: string[]
  watchlist: string[]
  toggleWatch: (s: string) => void
  settings: Settings
  /** Applies at once and saves in the background (theme, animations). */
  updateSettings: (p: Partial<Settings>) => void
  /** Saves to the account and reports exactly what was and was not saved. */
  persistSettings: (p: Partial<Settings>) => Promise<SaveResult>
  settingsUnavailable: boolean
  collapsed: boolean
  setCollapsed: (b: boolean) => void
  mobileNav: boolean
  setMobileNav: (b: boolean) => void
  toasts: Toast[]
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void
  notifications: Notice[]
  notify: (kind: 'extraction' | 'backtests', title: string, body: string) => void
  markAllRead: () => void
  reduceMotion: boolean
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

const storedTheme = (): Settings['theme'] => { try { return localStorage.getItem('q.theme') === 'light' ? 'light' : 'dark' } catch { return 'dark' } }

export function AppProvider({ children }: { children: ReactNode }) {
  const [strategies, _set] = useState<Strategy[]>(seed)
  const [selectedStock, setStock] = useState('INFY')
  const [selectedStrategy, setSelectedStrategy] = useState('s1')
  const [recent, setRecent] = useState(['TCS', 'RELIANCE', 'HDFCBANK'])
  const [watchlist, setWatch] = useState(['INFY', 'ICICIBANK', 'LT'])
  const [settings, setSettings] = useState<Settings>(() => ({ ...defaultSettings, theme: storedTheme() }))
  const [settingsUnavailable, setSettingsUnavailable] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [notifications, setNotifs] = useState<Notice[]>([])
  const [osReduce, setOsReduce] = useState(false)
  const { session } = useAuth()
  const uid = session?.user.id ?? ''
  const [liveStrategies, setLive] = useState<LiveStrategy[]>([])
  const [liveLoading, setLiveLoading] = useState(false)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveStrategyId, setLiveStrategyId] = useState('')
  const [selected, setSelected] = useState<LiveStock | null>(() => { try { return JSON.parse(localStorage.getItem(`q.selected.${uid}`) ?? 'null') } catch { return null } })
  const refreshLive = useCallback(async () => {
    if (!uid) { setLive([]); return }
    setLiveLoading(true)
    try { setLive((await api.strategies()).strategies); setLiveError(null) } catch (e) { setLiveError((e as Error).message) } finally { setLiveLoading(false) }
  }, [uid])
  useEffect(() => { refreshLive() }, [refreshLive])
  useEffect(() => { const u = session?.user; if (u) setSettings(s => ({ ...s, name: s.name || (u.user_metadata?.full_name as string) || u.email?.split('@')[0] || '', email: u.email ?? '' })) }, [session])
  useEffect(() => {
    if (!uid) return
    let live = true
    loadSettings(uid).then(r => { if (live) { setSettings(s => ({ ...s, ...r.values })); setSettingsUnavailable(r.failed) } }).catch(() => live && setSettingsUnavailable(true))
    return () => { live = false }
  }, [uid])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setOsReduce(mq.matches)
    const h = () => setOsReduce(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  useEffect(() => { document.documentElement.setAttribute('data-theme', settings.theme); try { localStorage.setItem('q.theme', settings.theme) } catch { /* ignore */ } }, [settings.theme])
  useEffect(() => { document.documentElement.setAttribute('data-density', settings.density.toLowerCase()) }, [settings.density])

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setToasts(x => [...x, { ...t, id }])
    setTimeout(() => setToasts(x => x.filter(i => i.id !== id)), 4200)
  }, [])

  const persistSettings = useCallback(async (p: Partial<Settings>) => {
    const r = await saveSettings(uid, p)
    setSettings(s => ({ ...s, ...r.saved }))
    return r
  }, [uid])
  const notify = useCallback<Ctx['notify']>((kind, title, body) => {
    if (kind === 'extraction' ? !settings.notifyExtraction : !settings.notifyBacktests) return
    setNotifs(n => [{ id: Date.now() + Math.random(), title, body, at: Date.now(), unread: true }, ...n].slice(0, 20))
  }, [settings.notifyExtraction, settings.notifyBacktests])

  const value = useMemo<Ctx>(() => ({
    liveStrategies, liveLoading, liveError, refreshLive, selected, liveStrategyId, setLiveStrategyId,
    selectLive: s => { setSelected(s); try { localStorage.setItem(`q.selected.${uid}`, JSON.stringify(s)) } catch { /* ignore */ } },
    strategies, setStrategies: f => _set(f),
    selectedStock,
    selectStock: s => { setStock(s); setRecent(r => [s, ...r.filter(x => x !== s)].slice(0, 6)) },
    selectedStrategy, setSelectedStrategy,
    recent, watchlist,
    toggleWatch: s => setWatch(w => (w.includes(s) ? w.filter(x => x !== s) : [...w, s])),
    settings, updateSettings: p => { setSettings(s => ({ ...s, ...p })); saveSettings(uid, p).catch(() => { /* still applies to this visit */ }) }, persistSettings, settingsUnavailable,
    collapsed, setCollapsed, mobileNav, setMobileNav,
    toasts, toast, dismissToast: id => setToasts(x => x.filter(i => i.id !== id)),
    notifications, notify, markAllRead: () => setNotifs(n => n.map(x => ({ ...x, unread: false }))),
    reduceMotion: osReduce || !settings.animations,
  }), [liveStrategies, liveLoading, liveError, refreshLive, selected, liveStrategyId, strategies, selectedStock, selectedStrategy, recent, watchlist, settings, settingsUnavailable, persistSettings, notify, uid, collapsed, mobileNav, toasts, toast, notifications, osReduce])

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
