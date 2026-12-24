import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { BarChart3, Bell, CandlestickChart, ChevronDown, ChevronsLeft, ChevronsRight, CircleHelp, Clock3, FileText, FlaskConical, FolderKanban, History, LayoutDashboard, Menu, Moon, Radar, Search, Settings as SettingsIcon, Sun, Upload, X, Activity } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { api, type SymbolHit } from '../lib/api'
import { Dropdown, MenuItem, MenuRule, Tooltip } from '../components/ui/primitives'
import { ToastHost } from '../components/ui/overlays'
import { Logo } from '../components/Logo'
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
const ago = (t: number) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h` }

const item = (active: boolean, collapsed: boolean) => cn('relative flex h-9 w-full items-center gap-3 text-sm transition-colors duration-150', collapsed ? 'justify-center' : 'px-5', active ? 'font-medium text-ink' : 'text-mute hover:text-ink')
/** The active page is marked by a short bar on the edge of the sidebar, not by a filled block. */
const Mark = () => <span className="absolute inset-y-2 left-0 w-[3px] bg-brand" aria-hidden />

function SidebarBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { settings } = useApp()
  const { pathname } = useLocation()
  const comingActive = comingSoon.some(i => i.to === pathname)
  const [comingOpen, setComingOpen] = useState(comingActive && !collapsed)
  useEffect(() => { if (comingActive && !collapsed) setComingOpen(true) }, [comingActive, collapsed])
  const link = (n: (typeof nav)[number]) => {
    const el = (
      <NavLink key={n.to} to={n.to} onClick={onNavigate} aria-label={collapsed ? n.label : undefined} className={({ isActive }) => item(isActive, collapsed)}>
        {({ isActive }) => <>{isActive && <Mark />}<n.icon size={16} strokeWidth={1.6} className={cn('shrink-0', isActive ? 'text-brand' : 'text-faint')} />{!collapsed && n.label}</>}
      </NavLink>
    )
    return collapsed ? <Tooltip key={n.to} text={n.label}>{<span className="block w-[64px]">{el}</span>}</Tooltip> : el
  }
  const listId = `coming-soon-${collapsed ? 'collapsed' : 'expanded'}`
  return (
    <>
      <div className={cn('flex h-[68px] shrink-0 items-center', collapsed ? 'justify-center' : 'px-5')}><Logo small={collapsed} /></div>
      <nav className={cn('flex-1 pb-4 pt-3', !collapsed && 'overflow-y-auto')} aria-label="Primary">
        {nav.slice(0, 3).map(link)}
        <div className="relative my-3 border-y border-line py-2">
          <button type="button" aria-expanded={comingOpen} aria-controls={listId} aria-label="Coming Soon menu" onClick={() => setComingOpen(o => !o)} className={item(comingActive, collapsed)}>
            {comingActive && (collapsed || !comingOpen) && <Mark />}
            <Clock3 size={16} strokeWidth={1.6} className={cn('shrink-0', comingActive ? 'text-brand' : 'text-faint')} />
            {!collapsed && <>Coming Soon<ChevronDown size={14} className={cn('ml-auto text-faint transition-transform duration-150', comingOpen && 'rotate-180')} /></>}
          </button>
          <AnimatePresence initial={false}>{comingOpen && (
            <motion.div id={listId} initial={collapsed ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={collapsed ? { opacity: 1 } : { opacity: 1, height: 'auto' }} exit={collapsed ? { opacity: 0 } : { opacity: 0, height: 0 }} transition={{ duration: 0.16, ease: 'easeOut' }}
              className={collapsed ? 'popover absolute left-full top-0 z-50 ml-2 w-56 py-1.5' : 'overflow-hidden'}>
              {comingSoon.map(i => (
                <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => { if (collapsed) setComingOpen(false); onNavigate?.() }}
                  className={({ isActive }) => cn('relative flex h-8 items-center text-[13px] transition-colors duration-150', collapsed ? 'px-4' : 'pl-12 pr-5', isActive ? 'font-medium text-ink' : 'text-mute hover:text-ink')}>
                  {({ isActive }) => <>{isActive && <Mark />}{i.label}</>}
                </NavLink>
              ))}
            </motion.div>
          )}</AnimatePresence>
        </div>
        {link(nav[3])}
      </nav>
      <div className={cn('shrink-0 border-t border-line py-4', collapsed ? 'flex justify-center' : 'px-5')}>
        {collapsed ? <span className="num text-mute" title={settings.name}>{initials(settings.name)}</span>
          : <><div className="truncate text-sm font-medium">{settings.name}</div><div className="mt-0.5 truncate text-[13px] text-mute">{settings.role || settings.email}</div></>}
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
    <div ref={ref} className="relative w-full max-w-sm">
      <Search size={15} className="absolute left-0 top-1/2 -translate-y-1/2 text-faint" />
      <input className="h-9 w-full border-b border-transparent bg-transparent pl-6 pr-14 text-sm outline-none transition-colors duration-150 placeholder:text-mute focus:border-brand" placeholder="Search stocks" value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={e => e.key === 'Escape' && setOpen(false)} aria-label="Global stock search" />
      <kbd className="num pointer-events-none absolute right-0 top-1/2 hidden -translate-y-1/2 !text-xs text-mute md:block">Ctrl K</kbd>
      {open && q && (
        <div className="popover absolute z-50 mt-1.5 w-full min-w-[260px] py-1.5">
          {results.length === 0 && <div className="px-3.5 py-3 text-sm text-mute">{busy ? 'Searching…' : err ?? `No matches for “${q}”`}</div>}
          {results.map(s => (
            <button key={s.exchange + s.symbol} className="flex w-full items-baseline justify-between gap-4 px-3.5 py-2 text-left hover:bg-line/60"
              onClick={() => { selectLive({ symbol: s.symbol, exchange: s.exchange, name: s.name }); setOpen(false); setQ(''); toast({ kind: 'info', title: `${s.name} selected`, body: `${s.exchange}:${s.symbol}` }); nav('/stocks') }}>
              <span className="min-w-0"><span className="block truncate text-sm">{s.name}</span><span className="text-[13px] text-mute">{[s.country, s.currency].filter(Boolean).join(', ')}</span></span>
              <span className="num shrink-0 text-[13px] text-mute">{s.exchange}:{s.symbol}</span>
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
  const dark = settings.theme === 'dark'
  return (
    <header className="sticky top-0 z-40 flex h-[68px] shrink-0 items-center gap-3 border-b border-line bg-bg px-4 sm:px-6 lg:px-10">
      <button className="btn-icon -ml-2 lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={18} /></button>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-0.5">
        <span className="mr-4 hidden whitespace-nowrap text-[13px] text-mute xl:block">{SAMPLE_PAGES.includes(pathname) ? <span className="text-warn">Preview page with sample data</span> : 'Daily market data, may be delayed'}</span>
        <button className="btn-icon" aria-label="Toggle theme" title={dark ? 'Use the light theme' : 'Use the dark theme'} onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}>{dark ? <Sun size={17} strokeWidth={1.6} /> : <Moon size={17} strokeWidth={1.6} />}</button>
        <Dropdown width="w-[min(20rem,calc(100vw-2rem))]" trigger={() => (
          <button className="btn-icon relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}><Bell size={17} strokeWidth={1.6} />{unread > 0 && <span className="absolute right-2 top-2 h-[7px] w-[7px] rounded-full bg-brand" />}</button>
        )}>
          {() => (
            <div>
              <div className="flex items-baseline justify-between px-3.5 pb-1.5 pt-1"><span className="text-sm font-medium">Notifications</span>{unread > 0 && <button className="btn-text" onClick={e => { e.stopPropagation(); markAllRead() }}>Mark all read</button>}</div>
              {notifications.length === 0 && <p className="px-3.5 pb-2 pt-1 text-[13px] leading-relaxed text-mute">Nothing yet. Finished PDF readings and backtests from this visit appear here.</p>}
              {notifications.map(n => (
                <div key={n.id} className="flex gap-3 border-t border-line px-3.5 py-2.5">
                  <div className="min-w-0"><div className={cn('text-sm', n.unread && 'font-medium')}>{n.title}</div><div className="text-[13px] text-mute">{n.body}</div></div><span className="num ml-auto shrink-0 !text-xs text-mute">{ago(n.at)}</span>
                </div>
              ))}
            </div>
          )}
        </Dropdown>
        <Dropdown width="w-56" trigger={() => <button className="btn-icon" aria-label="Help center"><CircleHelp size={17} strokeWidth={1.6} /></button>}>
          {close => (<>
            <MenuItem onClick={() => { close(); toast({ kind: 'info', title: 'Getting started', body: 'Upload a PDF, check the rules it found, confirm them, then run a backtest.' }) }}>Getting started guide</MenuItem>
            <MenuItem onClick={() => { close(); toast({ kind: 'info', title: 'PDF formatting tips', body: 'Write one rule per line with exact numbers, such as “Buy when the 14-day RSI is below 30”.' }) }}>PDF formatting tips</MenuItem>
            <MenuItem onClick={() => { close(); toast({ kind: 'info', title: 'Support is not available yet', body: 'A contact address has not been set up.' }) }}>Contact support</MenuItem>
          </>)}
        </Dropdown>
        <Dropdown width="w-60" trigger={() => (
          <button className="ml-1.5 flex h-8 w-8 items-center justify-center !rounded-full border border-faint text-xs font-medium transition-colors duration-150 hover:border-ink" aria-label="Profile menu">{initials(settings.name)}</button>
        )}>
          {close => (<>
            <div className="px-3.5 pb-1 pt-1"><div className="truncate text-sm font-medium">{settings.name}</div><div className="truncate text-[13px] text-mute">{settings.email}</div></div>
            <MenuRule />
            <MenuItem onClick={() => { close(); nav('/settings') }}>Profile and settings</MenuItem>
            <MenuItem onClick={() => { close(); auth.signOut() }}>Sign out</MenuItem>
          </>)}
        </Dropdown>
      </div>
    </header>
  )
}

export default function AppShell() {
  const { collapsed, setCollapsed, mobileNav, setMobileNav } = useApp()
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  useEffect(() => {
    if (!mobileNav) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setMobileNav(false)
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [mobileNav, setMobileNav])
  return (
    <div className="flex min-h-screen">
      <aside className={cn('sticky top-0 z-50 hidden h-screen shrink-0 flex-col bg-side transition-[width] duration-200 lg:flex', collapsed ? 'w-[64px]' : 'w-[232px]')}>
        <SidebarBody key={String(collapsed)} collapsed={collapsed} />
        <button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className={cn('btn-icon absolute top-[17px]', collapsed ? 'left-full ml-0.5 opacity-60 hover:opacity-100' : 'right-2')}>{collapsed ? <ChevronsRight size={15} /> : <ChevronsLeft size={15} />}</button>
      </aside>
      <AnimatePresence>
        {mobileNav && (
          <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <motion.div className="absolute inset-0 bg-scrim/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} onClick={() => setMobileNav(false)} />
            <motion.aside initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ duration: 0.2, ease: [0.2, 0.7, 0.2, 1] }} className="absolute left-0 top-0 flex h-full w-[272px] flex-col bg-side">
              <button className="btn-icon absolute right-3 top-[17px]" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button>
              <SidebarBody collapsed={false} onNavigate={() => setMobileNav(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-14 pt-9 sm:px-6 lg:px-10"><ErrorBoundary key={loc.pathname}><Outlet /></ErrorBoundary></main>
        <footer className="border-t border-line px-4 py-5 sm:px-6 lg:px-10"><p className="max-w-[90ch] text-[13px] leading-relaxed text-mute">
          {SAMPLE_PAGES.includes(loc.pathname) ? 'The figures on this page are sample data, not results.' : 'Historical simulations on daily prices from Twelve Data, which may be delayed. Past results do not predict future returns. Not investment advice.'}
        </p></footer>
      </div>
      <ToastHost />
    </div>
  )
}
