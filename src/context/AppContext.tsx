import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { notificationsMock, strategies as seed, type Strategy } from '../data/mock'
import { api, type LiveStrategy, type SymbolHit } from '../lib/api'
import { useAuth } from './AuthContext'

export interface Settings {
  name: string; email: string; role: string
  density: 'Comfortable' | 'Compact'; currency: 'INR (₹)' | 'USD ($)'; animations: boolean
  exchange: 'NSE' | 'BSE'; timeframe: string; target: number; stop: number
  chartType: 'Area' | 'Line'; showGrid: boolean; showVolume: boolean
  notifyReports: boolean; notifyBacktests: boolean; notifyExtraction: boolean; notifyEmail: boolean
  theme: 'dark' | 'light'
}
const defaults: Settings = {
  name: 'Ravi Kumar', email: 'aiml2@walchandsangli.ac.in', role: 'Research Analyst',
  density: 'Comfortable', currency: 'INR (₹)', animations: true,
  exchange: 'NSE', timeframe: 'Daily', target: 8, stop: 4,
  chartType: 'Area', showGrid: true, showVolume: false,
  notifyReports: true, notifyBacktests: true, notifyExtraction: true, notifyEmail: false,
  theme: 'dark',
}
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
  updateSettings: (p: Partial<Settings>) => void
  collapsed: boolean
  setCollapsed: (b: boolean) => void
  mobileNav: boolean
  setMobileNav: (b: boolean) => void
  toasts: Toast[]
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void
  notifications: typeof notificationsMock
  markAllRead: () => void
  reduceMotion: boolean
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

export function AppProvider({ children }: { children: ReactNode }) {
  const [strategies, _set] = useState<Strategy[]>(seed)
  const [selectedStock, setStock] = useState('INFY')
  const [selectedStrategy, setSelectedStrategy] = useState('s1')
  const [recent, setRecent] = useState(['TCS', 'RELIANCE', 'HDFCBANK'])
  const [watchlist, setWatch] = useState(['INFY', 'ICICIBANK', 'LT'])
  const [settings, setSettings] = useState(defaults)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [notifications, setNotifs] = useState(notificationsMock)
  const [osReduce, setOsReduce] = useState(false)
  const { session } = useAuth()
  const [liveStrategies, setLive] = useState<LiveStrategy[]>([])
  const [liveLoading, setLiveLoading] = useState(false)
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveStrategyId, setLiveStrategyId] = useState('')
  const [selected, setSelected] = useState<LiveStock | null>(() => { try { return JSON.parse(localStorage.getItem('q.selected') ?? 'null') } catch { return null } })
  const refreshLive = useCallback(async () => {
    if (!session) { setLive([]); return }
    setLiveLoading(true)
    try { setLive((await api.strategies()).strategies); setLiveError(null) } catch (e) { setLiveError((e as Error).message) } finally { setLiveLoading(false) }
  }, [session])
  useEffect(() => { refreshLive() }, [refreshLive])
  useEffect(() => { const u = session?.user; if (u) setSettings(s => ({ ...s, name: (u.user_metadata?.full_name as string) || u.email?.split('@')[0] || s.name, email: u.email ?? s.email })) }, [session])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setOsReduce(mq.matches)
    const h = () => setOsReduce(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  useEffect(() => { document.documentElement.setAttribute('data-theme', settings.theme) }, [settings.theme])

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random()
    setToasts(x => [...x, { ...t, id }])
    setTimeout(() => setToasts(x => x.filter(i => i.id !== id)), 4200)
  }, [])

  const value = useMemo<Ctx>(() => ({
    liveStrategies, liveLoading, liveError, refreshLive, selected, liveStrategyId, setLiveStrategyId,
    selectLive: s => { setSelected(s); try { localStorage.setItem('q.selected', JSON.stringify(s)) } catch { /* ignore */ } },
    strategies, setStrategies: f => _set(f),
    selectedStock,
    selectStock: s => { setStock(s); setRecent(r => [s, ...r.filter(x => x !== s)].slice(0, 6)) },
    selectedStrategy, setSelectedStrategy,
    recent, watchlist,
    toggleWatch: s => setWatch(w => (w.includes(s) ? w.filter(x => x !== s) : [...w, s])),
    settings, updateSettings: p => setSettings(s => ({ ...s, ...p })),
    collapsed, setCollapsed, mobileNav, setMobileNav,
    toasts, toast, dismissToast: id => setToasts(x => x.filter(i => i.id !== id)),
    notifications, markAllRead: () => setNotifs(n => n.map(x => ({ ...x, unread: false }))),
    reduceMotion: osReduce || !settings.animations,
  }), [liveStrategies, liveLoading, liveError, refreshLive, selected, liveStrategyId, strategies, selectedStock, selectedStrategy, recent, watchlist, settings, collapsed, mobileNav, toasts, toast, notifications, osReduce])

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
