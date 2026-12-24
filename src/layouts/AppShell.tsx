import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3, Bell, BookOpen, CandlestickChart, ChevronsLeft, ChevronsRight, ChevronDown, FileText, FlaskConical, FolderKanban, HelpCircle, History,
  LayoutDashboard, LineChart, LogOut, Menu, Moon, Search, Settings as SettingsIcon, Sun, Upload, User, X, Radar, Activity, Clock3,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { api, type SymbolHit } from '../lib/api'
import { Dropdown, MenuItem, Tooltip } from '../components/ui/primitives'
import { ToastHost } from '../components/ui/overlays'
import { Particles } from '../components/Particles'
import { cn } from '../lib/utils'

export const nav = [
  { to: '/upload', label: 'Upload Strategy', icon: Upload },
  { to: '/strategies', label: 'My Strategies', icon: FolderKanban },
  { to: '/backtest', label: 'Backtesting', icon: FlaskConical },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

const comingSoon = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/stocks', label: 'Stock Screener', icon: Radar },
  { to: '/analysis', label: 'Stock Analysis', icon: CandlestickChart },
  { to: '/paper-trading', label: 'Paper Trading', icon: Activity },
  { to: '/analytics', label: 'Performance Analytics', icon: BarChart3 },
  { to: '/trades', label: 'Trade History', icon: History },
  { to: '/reports', label: 'Reports', icon: FileText },
]

/** These pages still show sample figures. Everything else uses the user's own data. */
const SAMPLE_PAGES = ['/', '/analytics', '/trades', '/reports']
const initials = (name: string) => name.trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase() || '?'
const ago = (t: number) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h` }

export function Logo({ small }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand/40 bg-brand/10">
        <LineChart size={18} className="text-brand" strokeWidth={2} />
      </div>
      {!small && <div className="leading-none"><div className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Quantora</div><div className="mt-1.5 text-[9px] font-medium uppercase tracking-[0.2em] text-mute">Strategy Lab</div></div>}
    </div>
  )
}

function SidebarBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { settings } = useApp()
  const { pathname } = useLocation()
  const [comingOpen, setComingOpen] = useState(comingSoon.some(item => item.to === pathname))
  const comingActive = comingSoon.some(item => item.to === pathname)
  useEffect(() => {
    if (comingActive) setComingOpen(true)
  }, [comingActive])
  return (
    <>
      <div className={cn('flex h-16 items-center border-b border-line px-4', collapsed && 'justify-center px-0')}><Logo small={collapsed} /></div>
      <nav className={cn('flex-1 space-y-0.5 px-3 py-4', collapsed ? '[&>span]:flex' : 'overflow-y-auto')} aria-label="Primary">
        {nav.slice(0, 3).map(n => {
          const link = (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={onNavigate}
              className={({ isActive }) => cn('group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors duration-150', collapsed && 'justify-center px-0', isActive ? 'text-ink' : 'text-mute hover:bg-elev/50 hover:text-ink')}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId={`nav-active-${collapsed}`} className="absolute inset-0 rounded-lg bg-brand/12 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-brand" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
                  <n.icon size={17} strokeWidth={1.75} className={cn('relative shrink-0', isActive && 'text-brand')} />
                  {!collapsed && <span className="relative truncate">{n.label}</span>}
                  {!collapsed && (n as { demo?: boolean }).demo && <span className="relative ml-auto rounded bg-warn/15 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-warn" title="This page still shows simulated demo data">DEMO</span>}
                </>
              )}
            </NavLink>
          )
          return collapsed ? <Tooltip key={n.to} text={n.label}><div className="w-full">{link}</div></Tooltip> : link
        })}
        <div className={cn('relative !my-3 border-y border-line/70 py-2')}>
          <button type="button" aria-expanded={comingOpen} aria-controls={`coming-soon-${collapsed ? 'collapsed' : 'expanded'}`} aria-label="Coming Soon menu" onClick={() => setComingOpen(open => !open)}
            className={cn('group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors duration-150', collapsed && 'justify-center px-0', comingActive ? 'text-ink' : 'text-mute hover:bg-elev/50 hover:text-ink')}>
            {comingActive && <motion.span layoutId={`nav-active-${collapsed}`} className="absolute inset-0 rounded-lg bg-brand/12 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-brand" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
            <Clock3 size={17} strokeWidth={1.75} className={cn('relative shrink-0', comingActive && 'text-brand')} />
            {!collapsed && <><span className="relative truncate">Coming Soon</span><span className="relative ml-auto num rounded border border-line bg-elev/60 px-1.5 py-px text-[10px] font-medium text-mute">7</span><ChevronDown size={14} className={cn('relative transition-transform', comingOpen && 'rotate-180')} /></>}
          </button>
          <AnimatePresence initial={false}>{comingOpen && <motion.div initial={collapsed ? { opacity: 0, x: -4 } : { opacity: 0, height: 0 }} animate={collapsed ? { opacity: 1, x: 0 } : { opacity: 1, height: 'auto' }} exit={collapsed ? { opacity: 0, x: -4 } : { opacity: 0, height: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} id={`coming-soon-${collapsed ? 'collapsed' : 'expanded'}`} className={cn('space-y-0.5', collapsed ? 'glass absolute left-full top-0 z-50 ml-3 w-60 rounded-xl border border-line p-1.5' : 'ml-[18px] mt-1 overflow-hidden border-l border-line pl-1.5')}>
            {comingSoon.map(item => {
              const ItemIcon = item.icon
              return <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={() => { setComingOpen(false); onNavigate?.() }}
                className={({ isActive }) => cn('flex items-center gap-2 rounded-lg px-2 py-[7px] text-[12.5px] transition-colors duration-150', isActive ? 'bg-brand/12 font-medium text-ink' : 'text-mute hover:bg-line/40 hover:text-ink')}>
                <ItemIcon size={14} strokeWidth={1.75} className="shrink-0" /><span className="min-w-0 flex-1 truncate">{item.label}</span><span className="text-[10px] font-medium text-mute/80">Soon</span>
              </NavLink>
            })}
          </motion.div>}</AnimatePresence>
        </div>
        {nav.slice(3).map(n => {
          const Icon = n.icon
          return <NavLink key={n.to} to={n.to} onClick={onNavigate}
            className={({ isActive }) => cn('group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors duration-150', collapsed && 'justify-center px-0', isActive ? 'text-ink' : 'text-mute hover:bg-elev/50 hover:text-ink')}>
            {({ isActive }) => <>{isActive && <motion.span layoutId={`nav-active-${collapsed}`} className="absolute inset-0 rounded-lg bg-brand/12 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r before:bg-brand" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}<Icon size={17} strokeWidth={1.75} className={cn('relative shrink-0', isActive && 'text-brand')} />{!collapsed && <span className="relative truncate">{n.label}</span>}</>}
          </NavLink>
        })}
      </nav>
      <div className={cn('border-t border-line p-3', collapsed && 'flex justify-center')}>
        <div className={cn('flex items-center gap-3 rounded-lg p-2', !collapsed && 'border border-line/70 bg-card/60')}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white">{initials(settings.name)}</div>
          {!collapsed && <div className="min-w-0"><div className="truncate text-sm font-semibold">{settings.name}</div><div className="truncate text-xs text-mute">{settings.role || settings.email}</div></div>}
        </div>
      </div>
    </>
  )
}

function GlobalSearch() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { selectLive, settings, toast } = useApp()
  const nav = useNavigate()
  const [results, setResults] = useState<SymbolHit[]>([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const t = q.trim()
    setResults([]); setErr(null)
    if (!t) { setBusy(false); return }
    setBusy(true)
    let live = true
    const id = setTimeout(() => api.searchStocks(t)
      .then(r => { if (live) setResults([...r.results].sort((a, b) => Number(b.exchange === settings.exchange) - Number(a.exchange === settings.exchange)).slice(0, 6)) })
      .catch(e => { if (live) setErr((e as Error).message) }).finally(() => { if (live) setBusy(false) }), 350)
    return () => { live = false; clearTimeout(id) }
  }, [q, settings.exchange])
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); ref.current?.querySelector('input')?.focus() } }
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [])
  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
      <input className="input pl-9 pr-14" placeholder="Search stocks, e.g. TCS or Reliance" value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} aria-label="Global stock search" />
      <kbd className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 py-0.5 text-[10px] font-semibold text-mute sm:block">Ctrl K</kbd>
      {open && q && (
        <div className="glass absolute z-50 mt-2 w-full rounded-xl border border-line p-1.5 shadow-pop">
          {results.length === 0 && <div className="px-3 py-4 text-center text-sm text-mute">{busy ? 'Searching…' : err ?? `No matches for “${q}”`}</div>}
          {results.map(s => (
            <button key={s.exchange + s.symbol} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-elev"
              onClick={() => { selectLive({ symbol: s.symbol, exchange: s.exchange, name: s.name }); setOpen(false); setQ(''); toast({ kind: 'info', title: `${s.name} selected`, body: `${s.exchange}:${s.symbol}` }); nav('/stocks') }}>
              <div className="min-w-0"><div className="truncate text-sm font-semibold">{s.name}</div><div className="text-xs text-mute">{[s.country, s.currency].filter(Boolean).join(' · ')}</div></div>
              <span className="num ml-3 shrink-0 rounded bg-elev px-1.5 py-0.5 text-[11px] font-semibold text-mute">{s.exchange}:{s.symbol}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Topbar() {
  const { setMobileNav, notifications, markAllRead, settings, updateSettings, toast } = useApp()
  const unread = notifications.filter(n => n.unread).length
  const auth = useAuth()
  const nav = useNavigate()
  const { pathname } = useLocation()
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-line bg-panel/95 px-4 backdrop-blur-sm lg:px-6">
      <button className="btn-ghost !p-2 lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={18} /></button>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {SAMPLE_PAGES.includes(pathname)
          ? <div className="hidden items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-warn xl:flex" title="This page is a preview and does not use your data"><span className="h-1.5 w-1.5 rounded-full bg-warn" /><b>Sample data</b> · preview page</div>
          : <div className="hidden items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-mute xl:flex" title="Prices come from Twelve Data and may be delayed"><span className="h-1.5 w-1.5 rounded-full bg-brand" />Daily market data · may be delayed</div>}
        <button className="btn-ghost !p-2" aria-label="Toggle theme" onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}>
          {settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <Dropdown width="w-80" trigger={() => (
          <button className="btn-ghost relative !p-2" aria-label="Notifications"><Bell size={17} />{unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-down px-1 text-[10px] font-semibold text-white">{unread}</span>}</button>
        )}>
          {() => (
            <div>
              <div className="flex items-center justify-between px-3 py-2"><span className="text-sm font-semibold">Notifications</span><button className="text-xs font-semibold text-brand" onClick={e => { e.stopPropagation(); markAllRead() }}>Mark all read</button></div>
              {notifications.length === 0 && <div className="px-3 py-5 text-center text-sm text-mute">Nothing yet. Finished PDF readings and backtests from this visit appear here.</div>}
              {notifications.map(n => (
                <div key={n.id} className="flex gap-3 rounded-lg px-3 py-2.5 hover:bg-elev">
                  <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.unread ? 'bg-brand' : 'bg-line')} />
                  <div className="min-w-0"><div className="text-sm font-semibold">{n.title}</div><div className="text-xs text-mute">{n.body}</div></div>
                  <span className="ml-auto text-[11px] text-mute">{ago(n.at)}</span>
                </div>
              ))}
            </div>
          )}
        </Dropdown>
        <Dropdown width="w-60" trigger={() => <button className="btn-ghost !p-2" aria-label="Help center"><HelpCircle size={17} /></button>}>
          {close => (<>
            <MenuItem icon={<BookOpen size={15} />} onClick={() => { close(); toast({ kind: 'info', title: 'Getting started', body: 'Upload a PDF, check the rules it found, confirm them, then run a backtest.' }) }}>Getting started guide</MenuItem>
            <MenuItem icon={<FileText size={15} />} onClick={() => { close(); toast({ kind: 'info', title: 'PDF formatting tips', body: 'Write one rule per line with exact numbers, such as “Buy when the 14-day RSI is below 30”.' }) }}>PDF formatting tips</MenuItem>
            <MenuItem icon={<HelpCircle size={15} />} onClick={() => { close(); toast({ kind: 'info', title: 'Support is not available yet', body: 'A contact address has not been set up.' }) }}>Contact support</MenuItem>
          </>)}
        </Dropdown>
        <Dropdown width="w-60" trigger={() => (
          <button className="flex items-center gap-2 rounded-lg border border-line bg-elev/40 py-1 pl-1 pr-2.5 hover:bg-elev" aria-label="Profile menu">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-semibold text-white">{initials(settings.name)}</span>
            <span className="hidden text-sm font-semibold md:block">{settings.name.split(' ')[0]}</span>
          </button>
        )}>
          {close => (<>
            <div className="px-3 py-2"><div className="text-sm font-semibold">{settings.name}</div><div className="truncate text-xs text-mute">{settings.email}</div></div>
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={<User size={15} />} onClick={() => { close(); nav('/settings') }}>Profile & settings</MenuItem>
            <MenuItem icon={<LogOut size={15} />} danger onClick={() => { close(); auth.signOut() }}>Sign out</MenuItem>
          </>)}
        </Dropdown>
      </div>
    </header>
  )
}

export default function AppShell() {
  const { collapsed, setCollapsed, mobileNav, setMobileNav, reduceMotion } = useApp()
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  return (
    <div className="relative flex min-h-screen">
      {!reduceMotion && <Particles />}
      <div className="pointer-events-none fixed inset-0 -z-0">
        <div className="absolute inset-x-0 top-0 h-[360px] bg-gradient-to-b from-panel to-transparent" />
      </div>
      <aside className={cn('sticky top-0 z-30 hidden h-screen shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-300 lg:flex', collapsed ? 'w-[76px]' : 'w-64')}>
        <SidebarBody collapsed={collapsed} />
        <button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute -right-3 top-[72px] flex h-6 w-6 items-center justify-center rounded-full border border-line bg-elev text-mute hover:text-ink">
          {collapsed ? <ChevronsRight size={13} /> : <ChevronsLeft size={13} />}
        </button>
      </aside>
      <AnimatePresence>
        {mobileNav && (
          <div className="fixed inset-0 z-[80] lg:hidden">
            <motion.div className="absolute inset-0 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
            <motion.aside initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 320, damping: 36 }} className="absolute left-0 top-0 flex h-full w-72 flex-col bg-panel">
              <button className="absolute right-3 top-4 text-mute" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button>
              <SidebarBody collapsed={false} onNavigate={() => setMobileNav(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {/* Fade only: a transform here would trap fixed drawers and dialogs inside the page. */}
          <motion.div key={loc.pathname} style={{ willChange: 'auto' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}><ErrorBoundary><Outlet /></ErrorBoundary></motion.div>
        </main>
        <footer className="border-t border-line px-6 py-4 text-center text-xs text-mute">
          {SAMPLE_PAGES.includes(loc.pathname) ? <>Quantora · figures on this page are <b className="text-warn">sample data</b>, not results.</> : <>Quantora · historical simulations on daily prices from Twelve Data, which may be delayed. Past results do not predict future returns. Not investment advice.</>}
        </footer>
      </div>
      <ToastHost />
    </div>
  )
}
