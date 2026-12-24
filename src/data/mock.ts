// ALL DATA IN THIS FILE IS SIMULATED DEMO DATA. Nothing here is live or historical market data.
import { addDays, hash, iso, rng } from '../lib/utils'

export type Category = 'Value' | 'Growth' | 'Quality' | 'Technical' | 'Hybrid'
export type RuleCategory = 'Valuation' | 'Profitability' | 'Leverage' | 'Growth' | 'Technical'
export type Op = '<' | '>' | '<=' | '>='
export type MetricKey = 'pe' | 'roe' | 'de' | 'revGrowth' | 'rsi' | 'pb' | 'divYield' | 'promoter'

export interface Rule {
  id: string
  name: string
  metric: MetricKey
  op: Op
  value: number
  unit: string
  category: RuleCategory
  source: string // original PDF sentence
  page: number
  validation: 'valid' | 'warning'
  manual?: boolean
}
export interface Strategy {
  id: string
  name: string
  description: string
  category: Category
  pdf: string
  rules: Rule[]
  created: string
  modified: string
  stocksAnalyzed: number
  winRate: number
  trades: number
  pnl: number
  status: 'Active' | 'Draft' | 'Archived'
  lastAnalyzed: string
}
export interface Stock {
  symbol: string
  name: string
  exchange: 'NSE' | 'BSE'
  sector: string
  price: number
  change: number
  mcap: number // ₹ Cr
  about: string
  hq: string
  founded: number
  metrics: Record<MetricKey, number>
  high52: number
  low52: number
}
export type Outcome = 'Target Hit' | 'Stop Loss' | 'Time Exit' | 'Signal Exit' | 'End of Data' | 'Signal Exit' | 'End of Data'
export interface Trade {
  id: string
  symbol: string
  strategyId: string
  strategy: string
  entryDate: string
  exitDate: string
  entry: number
  exit: number
  target: number
  stop: number
  qty: number
  pnl: number
  ret: number
  outcome: Outcome
  holdDays: number
  rulesAtEntry: string[]
}

const R = (
  id: string, name: string, metric: MetricKey, op: Op, value: number, unit: string,
  category: RuleCategory, source: string, page: number, extra: Partial<Rule> = {},
): Rule => ({ id, name, metric, op, value, unit, category, source, page, validation: 'valid', ...extra })

export const sampleRules: Rule[] = [
  R('r1', 'P/E Ratio', 'pe', '<', 25, '', 'Valuation', 'Prefer companies whose trailing price-to-earnings ratio is below 25.', 3),
  R('r2', 'Return on Equity', 'roe', '>', 15, '%', 'Profitability', 'Return on equity must exceed 15% on a sustained basis.', 4),
  R('r3', 'Debt-to-Equity', 'de', '<', 1, '', 'Leverage', 'Avoid leveraged balance sheets — debt/equity should stay under 1.0.', 5),
  R('r4', 'Revenue Growth (YoY)', 'revGrowth', '>', 10, '%', 'Growth', 'Year-on-year revenue growth should be above ten percent.', 6),
  R('r5', 'RSI (14)', 'rsi', '<', 70, '', 'Technical', 'Do not enter when the 14-day RSI is overbought (>= 70).', 8, { validation: 'warning' }),
]

export const stocks: Stock[] = [
  mk('RELIANCE', 'Reliance Industries', 'NSE', 'Energy & Conglomerate', 2894.5, 0.82, 1958000, 'Diversified conglomerate spanning energy, retail, digital services and new energy.', 'Mumbai', 1973, { pe: 27.4, roe: 9.2, de: 0.38, revGrowth: 9.8, rsi: 58, pb: 2.4, divYield: 0.4, promoter: 50.3 }),
  mk('TCS', 'Tata Consultancy Services', 'NSE', 'Information Technology', 4120.2, -0.34, 1491000, 'Global IT services, consulting and business solutions organisation.', 'Mumbai', 1968, { pe: 29.1, roe: 51.2, de: 0.08, revGrowth: 6.4, rsi: 49, pb: 14.2, divYield: 1.5, promoter: 72.3 }),
  mk('HDFCBANK', 'HDFC Bank', 'NSE', 'Banking', 1712.9, 1.21, 1302000, 'Private-sector bank offering retail, wholesale and treasury banking.', 'Mumbai', 1994, { pe: 18.6, roe: 16.4, de: 6.9, revGrowth: 18.2, rsi: 63, pb: 2.7, divYield: 1.2, promoter: 0 }),
  mk('INFY', 'Infosys', 'NSE', 'Information Technology', 1684.3, 0.45, 698000, 'Next-generation digital services and consulting company.', 'Bengaluru', 1981, { pe: 23.5, roe: 31.8, de: 0.09, revGrowth: 8.1, rsi: 54, pb: 7.1, divYield: 2.4, promoter: 14.9 }),
  mk('ICICIBANK', 'ICICI Bank', 'NSE', 'Banking', 1189.6, 0.97, 836000, 'Universal bank with retail, corporate, and international operations.', 'Mumbai', 1994, { pe: 17.9, roe: 17.9, de: 6.1, revGrowth: 16.5, rsi: 66, pb: 3.1, divYield: 0.8, promoter: 0 }),
  mk('LT', 'Larsen & Toubro', 'NSE', 'Infrastructure & Capital Goods', 3612.8, 1.68, 497000, 'Engineering, construction, manufacturing and technology conglomerate.', 'Mumbai', 1938, { pe: 33.2, roe: 15.1, de: 1.12, revGrowth: 14.7, rsi: 72, pb: 5.4, divYield: 0.9, promoter: 0 }),
  mk('SBIN', 'State Bank of India', 'NSE', 'Banking (PSU)', 812.4, -0.71, 725000, "India's largest public-sector bank by assets and branch network.", 'Mumbai', 1955, { pe: 10.4, roe: 17.2, de: 8.4, revGrowth: 12.9, rsi: 44, pb: 1.7, divYield: 1.7, promoter: 57.5 }),
  mk('ITC', 'ITC Limited', 'NSE', 'FMCG & Hotels', 468.7, 0.28, 585000, 'FMCG, hotels, paperboards and agri-business conglomerate.', 'Kolkata', 1910, { pe: 26.8, roe: 28.9, de: 0.01, revGrowth: 7.6, rsi: 51, pb: 7.6, divYield: 3.1, promoter: 0 }),
  mk('BHARTIARTL', 'Bharti Airtel', 'BSE', 'Telecom', 1598.1, 1.03, 951000, 'Telecommunications services across India, South Asia and Africa.', 'New Delhi', 1995, { pe: 61.2, roe: 17.4, de: 1.9, revGrowth: 19.3, rsi: 67, pb: 9.8, divYield: 0.5, promoter: 53.1 }),
  mk('ASIANPAINT', 'Asian Paints', 'BSE', 'Consumer Durables', 2402.0, -1.12, 230000, 'Paints, coatings, home décor and related products.', 'Mumbai', 1942, { pe: 52.3, roe: 26.1, de: 0.09, revGrowth: 4.3, rsi: 38, pb: 13.2, divYield: 0.8, promoter: 52.6 }),
  mk('SUNPHARMA', 'Sun Pharmaceutical', 'NSE', 'Pharmaceuticals', 1741.9, 0.64, 418000, 'Specialty and generic pharmaceutical formulations globally.', 'Mumbai', 1983, { pe: 36.1, roe: 17.8, de: 0.05, revGrowth: 11.2, rsi: 61, pb: 5.9, divYield: 0.7, promoter: 54.5 }),
  mk('MARUTI', 'Maruti Suzuki India', 'NSE', 'Automobiles', 12480.0, -0.22, 392000, 'Passenger vehicle manufacturer, the largest in the Indian market.', 'New Delhi', 1981, { pe: 24.3, roe: 16.3, de: 0.0, revGrowth: 12.4, rsi: 47, pb: 4.4, divYield: 0.9, promoter: 58.2 }),
]
function mk(symbol: string, name: string, exchange: 'NSE' | 'BSE', sector: string, price: number, change: number, mcap: number, about: string, hq: string, founded: number, metrics: Stock['metrics']): Stock {
  return { symbol, name, exchange, sector, price, change, mcap, about, hq, founded, metrics, high52: +(price * 1.18).toFixed(1), low52: +(price * 0.74).toFixed(1) }
}
export const getStock = (s: string) => stocks.find(x => x.symbol === s) ?? stocks[0]

export const strategies: Strategy[] = [
  { id: 's1', name: 'Quality Value Screen', description: 'Reasonably priced, high-return, low-debt compounders with healthy growth.', category: 'Quality', pdf: 'quality-value-playbook.pdf', rules: sampleRules, created: '2026-03-12', modified: '2026-10-22', stocksAnalyzed: 14, winRate: 64.2, trades: 148, pnl: 284500, status: 'Active', lastAnalyzed: '2026-10-29' },
  { id: 's2', name: 'Momentum Breakout', description: 'Trend-following entries on strong relative strength and volume expansion.', category: 'Technical', pdf: 'momentum-rules-v3.pdf', rules: sampleRules.slice(3).concat([R('r6', 'Price vs 50-DMA', 'rsi', '>', 50, '', 'Technical', 'Price should be trading above the 50-day moving average.', 2)]), created: '2026-05-04', modified: '2026-10-18', stocksAnalyzed: 9, winRate: 52.8, trades: 212, pnl: 142200, status: 'Active', lastAnalyzed: '2026-10-27' },
  { id: 's3', name: 'Dividend Aristocrats IN', description: 'Stable dividend payers with strong promoter holding and low leverage.', category: 'Value', pdf: 'dividend-income-guide.pdf', rules: [R('r7', 'Dividend Yield', 'divYield', '>', 1, '%', 'Valuation', 'Dividend yield above 1%.', 2), R('r8', 'Debt-to-Equity', 'de', '<', 0.5, '', 'Leverage', 'Debt/equity below 0.5.', 3), R('r9', 'Promoter Holding', 'promoter', '>', 40, '%', 'Profitability', 'Promoter holding above 40%.', 4, { manual: true })], created: '2026-06-21', modified: '2026-09-30', stocksAnalyzed: 7, winRate: 58.9, trades: 96, pnl: 76400, status: 'Active', lastAnalyzed: '2026-10-12' },
  { id: 's4', name: 'Growth at Reasonable Price', description: 'GARP screen balancing revenue growth with moderate valuations.', category: 'Growth', pdf: 'garp-handbook.pdf', rules: sampleRules.slice(0, 4), created: '2026-07-09', modified: '2026-10-02', stocksAnalyzed: 11, winRate: 61.4, trades: 121, pnl: 193800, status: 'Active', lastAnalyzed: '2026-10-20' },
  { id: 's5', name: 'Contrarian RSI Reversal', description: 'Buy oversold large-caps with strong balance sheets.', category: 'Technical', pdf: 'rsi-reversal-notes.pdf', rules: [R('r10', 'RSI (14)', 'rsi', '<', 40, '', 'Technical', 'Enter when RSI falls below 40.', 1), R('r11', 'Return on Equity', 'roe', '>', 12, '%', 'Profitability', 'ROE above 12%.', 2)], created: '2026-08-15', modified: '2026-09-14', stocksAnalyzed: 5, winRate: 47.3, trades: 64, pnl: -18900, status: 'Draft', lastAnalyzed: '2026-09-14' },
  { id: 's6', name: 'Legacy Banking Rules', description: 'Earlier price-to-book framework for banking names.', category: 'Value', pdf: 'banking-pb-framework.pdf', rules: [R('r12', 'Price-to-Book', 'pb', '<', 3, '', 'Valuation', 'P/B under 3.', 2), R('r13', 'Return on Equity', 'roe', '>', 14, '%', 'Profitability', 'ROE above 14%.', 3)], created: '2025-11-02', modified: '2026-01-19', stocksAnalyzed: 4, winRate: 55.0, trades: 48, pnl: 22100, status: 'Archived', lastAnalyzed: '2026-01-19' },
]
export const getStrategy = (id: string) => strategies.find(s => s.id === id) ?? strategies[0]

export const opLabel: Record<Op, string> = { '<': 'Below', '>': 'Above', '<=': 'At most', '>=': 'At least' }
export const compare = (a: number, op: Op, b: number) => (op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b)

// -------- Price series (simulated random walk) --------
export function priceSeries(symbol: string, days: number, endDate = new Date('2026-10-31')) {
  const base = getStock(symbol).price
  const r = rng(hash(symbol))
  const out: { date: string; price: number; vol: number }[] = []
  let p = base * 0.78
  for (let i = days; i >= 0; i--) {
    p *= 1 + (r() - 0.472) * 0.022
    out.push({ date: iso(addDays(endDate, -i)), price: 0, vol: Math.round(40 + r() * 60) })
    out[out.length - 1].price = p
  }
  const k = base / out[out.length - 1].price
  return out.map(o => ({ ...o, price: +(o.price * k).toFixed(2) }))
}

// -------- Simulated trades --------
export interface BtConfig {
  symbol: string; strategyId: string; start: string; end: string
  capital: number; sizing: number; target: number; stop: number
}
export function simulateTrades(c: BtConfig): Trade[] {
  const st = getStock(c.symbol), sg = getStrategy(c.strategyId)
  const r = rng(hash(c.symbol + c.strategyId + c.target + c.stop) ^ 0x9e3779b9)
  const s = new Date(c.start), e = new Date(c.end)
  const span = Math.max((e.getTime() - s.getTime()) / 864e5, 20)
  const n = Math.max(6, Math.min(140, Math.round(span / 9)))
  const trades: Trade[] = []
  let cursor = 0
  const winBias = 0.45 + (sg.winRate - 50) / 200 + Math.min(c.target / c.stop, 3) * -0.04
  for (let i = 0; i < n; i++) {
    cursor += (span / n) * (0.6 + r() * 0.8)
    if (cursor > span - 3) break
    const entryDate = addDays(s, Math.floor(cursor))
    const entry = +(st.price * (0.7 + r() * 0.35)).toFixed(2)
    const roll = r()
    let outcome: Outcome, exit: number, hold: number
    if (roll < winBias) { outcome = 'Target Hit'; exit = entry * (1 + c.target / 100); hold = 3 + Math.floor(r() * 22) }
    else if (roll < winBias + 0.34) { outcome = 'Stop Loss'; exit = entry * (1 - c.stop / 100); hold = 1 + Math.floor(r() * 14) }
    else { outcome = 'Time Exit'; exit = entry * (1 + ((r() - 0.45) * Math.min(c.target, c.stop) * 1.1) / 100); hold = 25 + Math.floor(r() * 10) }
    exit = +exit.toFixed(2)
    const qty = Math.max(1, Math.floor((c.capital * (c.sizing / 100)) / entry))
    const pnl = +((exit - entry) * qty).toFixed(2)
    const exitDate = addDays(entryDate, hold)
    trades.push({
      id: `T-${(1000 + i + (hash(c.symbol) % 90) * 10).toString()}`,
      symbol: c.symbol, strategyId: sg.id, strategy: sg.name,
      entryDate: iso(entryDate), exitDate: iso(exitDate > e ? e : exitDate),
      entry, exit, qty, pnl, ret: +(((exit - entry) / entry) * 100).toFixed(2),
      target: +(entry * (1 + c.target / 100)).toFixed(2), stop: +(entry * (1 - c.stop / 100)).toFixed(2),
      outcome, holdDays: hold,
      rulesAtEntry: sg.rules.map(x => x.name),
    })
  }
  return trades
}

export interface Stats {
  total: number; wins: number; losses: number; be: number; winRate: number; lossRate: number
  targetHits: number; stopHits: number; timeExits: number; targetRate: number; stopRate: number
  net: number; avgWin: number; avgLoss: number; maxDD: number; rr: number
  maxWinStreak: number; maxLossStreak: number; avgTargetDays: number; profitFactor: number
}
export function computeStats(t: Trade[]): Stats {
  const wins = t.filter(x => x.pnl > 0), losses = t.filter(x => x.pnl < 0)
  const tg = t.filter(x => x.outcome === 'Target Hit'), sl = t.filter(x => x.outcome === 'Stop Loss')
  const net = t.reduce((a, x) => a + x.pnl, 0)
  const avgWin = wins.length ? wins.reduce((a, x) => a + x.pnl, 0) / wins.length : 0
  const avgLoss = losses.length ? Math.abs(losses.reduce((a, x) => a + x.pnl, 0) / losses.length) : 0
  let eq = 0, peak = 0, dd = 0, ws = 0, ls = 0, mw = 0, ml = 0
  for (const x of [...t].sort((a, b) => a.exitDate.localeCompare(b.exitDate))) {
    eq += x.pnl; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq)
    if (x.pnl > 0) { ws++; ls = 0 } else { ls++; ws = 0 }
    mw = Math.max(mw, ws); ml = Math.max(ml, ls)
  }
  const n = t.length || 1
  const grossLoss = losses.reduce((a, x) => a + Math.abs(x.pnl), 0)
  return {
    total: t.length, wins: wins.length, losses: losses.length, be: t.length - wins.length - losses.length,
    winRate: (wins.length / n) * 100, lossRate: (losses.length / n) * 100,
    targetHits: tg.length, stopHits: sl.length, timeExits: t.length - tg.length - sl.length,
    targetRate: (tg.length / n) * 100, stopRate: (sl.length / n) * 100,
    net, avgWin, avgLoss, maxDD: dd, rr: avgLoss ? avgWin / avgLoss : 0,
    maxWinStreak: mw, maxLossStreak: ml,
    avgTargetDays: tg.length ? tg.reduce((a, x) => a + x.holdDays, 0) / tg.length : 0,
    profitFactor: grossLoss ? wins.reduce((a, x) => a + x.pnl, 0) / grossLoss : 0,
  }
}

export type Bucket = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly'
const bucketKey = (d: string, b: Bucket) => {
  const dt = new Date(d)
  if (b === 'Daily') return d
  if (b === 'Monthly') return d.slice(0, 7)
  if (b === 'Yearly') return d.slice(0, 4)
  const day = dt.getUTCDay() || 7
  return iso(addDays(dt, 1 - day))
}
export function equitySeries(t: Trade[], capital: number, b: Bucket) {
  const sorted = [...t].sort((a, c) => a.exitDate.localeCompare(c.exitDate))
  const map = new Map<string, { pnl: number; count: number; wins: number }>()
  for (const x of sorted) {
    const k = bucketKey(x.exitDate, b)
    const m = map.get(k) ?? { pnl: 0, count: 0, wins: 0 }
    m.pnl += x.pnl; m.count++; if (x.pnl > 0) m.wins++
    map.set(k, m)
  }
  let eq = capital, peak = capital
  return [...map.entries()].sort().map(([k, m]) => {
    eq += m.pnl; peak = Math.max(peak, eq)
    return { key: k, pnl: Math.round(m.pnl), equity: Math.round(eq), drawdown: -Math.round(((peak - eq) / peak) * 1000) / 10, count: m.count, wins: m.wins, losses: m.count - m.wins }
  })
}
export function monthlyReturns(t: Trade[], capital: number) {
  const map = new Map<string, number>()
  for (const x of t) { const k = x.exitDate.slice(0, 7); map.set(k, (map.get(k) ?? 0) + x.pnl) }
  return [...map.entries()].sort().map(([k, v]) => ({ month: k, ret: +((v / capital) * 100).toFixed(2) }))
}

// -------- Overview performance series --------
export function overviewSeries(months: number) {
  const r = rng(77 + months)
  const days = Math.round(months * 30.4)
  const step = days > 200 ? 7 : days > 80 ? 3 : 1
  let cum = 0
  const out: { date: string; cumulative: number; daily: number }[] = []
  for (let i = days; i >= 0; i -= step) {
    const d = Math.round((r() - 0.42) * 14000 * step ** 0.6)
    cum += d
    out.push({ date: iso(addDays(new Date('2026-10-31'), -i)), cumulative: cum, daily: d })
  }
  return out
}

export const pdfActivity = [
  { name: 'quality-value-playbook.pdf', when: '2 hours ago', meta: '12 pages · 5 rules' },
  { name: 'momentum-rules-v3.pdf', when: '3 days ago', meta: '9 pages · 4 rules' },
  { name: 'garp-handbook.pdf', when: '1 week ago', meta: '21 pages · 4 rules' },
]
export const reportsMock = [
  { id: 'rp1', kind: 'Stock Analysis Report', stock: 'INFY', strategy: 's1', period: '2024–2025', date: '2026-10-29', metrics: [['Compliance', '80%'], ['Rules passed', '4 / 5'], ['Result', 'Pass']] },
  { id: 'rp2', kind: 'Strategy Performance Report', stock: 'Multiple', strategy: 's1', period: '2023–2026', date: '2026-10-27', metrics: [['Win rate', '64.2%'], ['Trades', '148'], ['Net P/L', '₹2.85 L']] },
  { id: 'rp3', kind: 'Historical Backtesting Report', stock: 'RELIANCE', strategy: 's2', period: '2024–2025', date: '2026-10-24', metrics: [['Win rate', '54.1%'], ['Max DD', '₹38.2K'], ['R/R', '1.6']] },
  { id: 'rp4', kind: 'Individual Trade Report', stock: 'HDFCBANK', strategy: 's4', period: 'Mar 2025', date: '2026-10-21', metrics: [['Return', '+6.0%'], ['Outcome', 'Target'], ['Hold', '11 days']] },
  { id: 'rp5', kind: 'Strategy Comparison Report', stock: 'TCS', strategy: 's1', period: '2022–2025', date: '2026-10-17', metrics: [['Strategies', '3'], ['Best win rate', '64.2%'], ['Lowest DD', '₹21.4K']] },
  { id: 'rp6', kind: 'Stock Analysis Report', stock: 'SBIN', strategy: 's3', period: 'Last 1 Year', date: '2026-10-09', metrics: [['Compliance', '67%'], ['Rules passed', '2 / 3'], ['Review', '1 manual']] },
]
export const notificationsMock = [
  { id: 'n1', title: 'Rule extraction complete', body: 'quality-value-playbook.pdf — 5 rules found (demo).', time: '2h', unread: true },
  { id: 'n2', title: 'Demo backtest finished', body: 'Momentum Breakout on RELIANCE (simulated).', time: '1d', unread: true },
  { id: 'n3', title: 'Report ready', body: 'Strategy Comparison Report is ready to view.', time: '3d', unread: false },
]

