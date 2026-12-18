/**
 * Live integration check. Run AFTER filling .env.local and applying the migrations:
 *   npm run check:integrations
 * Uses real credentials: creates two temporary users, exercises RLS + storage isolation, calls OpenAI and Twelve Data
 * (a handful of API credits), then deletes everything it created.
 */
import { createClient } from '@supabase/supabase-js'
import { env, missingEnv } from '../server/env'
import { adminClient, anonClient, userClient } from '../server/lib/supabase'
import { extractRules } from '../server/services/openai'
import { probeCoverage, searchSymbols, timeSeries } from '../server/services/twelvedata'
import { ensureStock, getCandles } from '../server/services/marketData'
import { runBacktest } from '../server/engine/backtest'
import { normalizeRule, RuleSchema } from '../server/services/rules'

let pass = 0, fail = 0, skip = 0
const ok = (n: string, d = '') => { pass++; console.log(`  PASS  ${n}${d ? ' - ' + d : ''}`) }
const bad = (n: string, d: unknown) => { fail++; console.log(`  FAIL  ${n} - ${d instanceof Error ? d.message : d}`) }
const skipped = (n: string, why: string) => { skip++; console.log(`  SKIP  ${n} - ${why}`) }
async function step(n: string, f: () => Promise<string | void>) { try { const d = await f(); ok(n, d || '') } catch (e) { bad(n, e) } }

const e = env(), m = missingEnv(e)
console.log('\n== Configuration ==')
for (const [k, v] of Object.entries(m)) v.length ? skipped(k, `missing ${v.join(', ')}`) : ok(`${k} env present`)

const stamp = Date.now()
const users: { id: string; email: string; token: string }[] = []

if (!m.supabase.length) {
  console.log('\n== Supabase ==')
  const admin = adminClient()
  for (const t of ['profiles', 'strategies', 'extracted_rules', 'stocks', 'stock_prices', 'backtest_jobs', 'backtest_trades', 'backtest_results', 'rule_evaluations', 'analysis_reports'])
    await step(`table ${t} exists`, async () => { const { error } = await admin.from(t).select('*', { head: true, count: 'exact' }); if (error) throw error })
  await step('storage bucket strategy-pdfs is private', async () => { const { data, error } = await admin.storage.getBucket('strategy-pdfs'); if (error) throw error; if (data.public) throw new Error('bucket is PUBLIC'); return 'private' })
  for (const who of ['a', 'b']) await step(`create + sign in test user ${who}`, async () => {
    const email = `quantora-test-${who}-${stamp}@example.com`, password = `Tmp!${stamp}${who}Aa1`
    const c = await admin.auth.admin.createUser({ email, password, email_confirm: true }); if (c.error) throw c.error
    const s = await anonClient().auth.signInWithPassword({ email, password }); if (s.error || !s.data.session) throw s.error ?? new Error('no session')
    users.push({ id: c.data.user.id, email, token: s.data.session.access_token })
    const { data: p } = await admin.from('profiles').select('id').eq('id', c.data.user.id).maybeSingle(); if (!p) throw new Error('profile trigger did not create a profile row')
  })
  if (users.length === 2) {
    const [A, B] = users, a = userClient(A.token), b = userClient(B.token)
    let sid = ''
    await step('user A can insert a strategy (RLS with check)', async () => { const { data, error } = await a.from('strategies').insert({ user_id: A.id, name: 'RLS test' }).select().single(); if (error) throw error; sid = data.id })
    await step('user B cannot read user A strategy', async () => { const { data } = await b.from('strategies').select('id').eq('id', sid); if (data?.length) throw new Error('LEAK: B can read A') })
    await step('user B cannot insert a strategy for user A', async () => { const { error } = await b.from('strategies').insert({ user_id: A.id, name: 'x' }); if (!error) throw new Error('insert as another user succeeded') })
    await step('user B cannot attach rules to A strategy', async () => { const { error } = await b.from('extracted_rules').insert({ strategy_id: sid, user_id: B.id, rule_type: 'entry', metric: 'rsi', operator: '<', original_text: 'x' }); if (!error) throw new Error('cross-user rule insert succeeded') })
    await step('anon (no login) cannot read strategies', async () => { const { data } = await anonClient().from('strategies').select('id'); if (data?.length) throw new Error('anon can read') })
    await step('authenticated users cannot write shared stocks table', async () => { const { error } = await a.from('stocks').insert({ symbol: 'ZZZ', exchange: 'NSE' }); if (!error) throw new Error('client write to stocks allowed') })
    const path = `${A.id}/${sid}/test.pdf`
    await step('user A can upload + download own PDF', async () => { const u = await a.storage.from('strategy-pdfs').upload(path, Buffer.from('%PDF-1.4 test'), { contentType: 'application/pdf' }); if (u.error) throw u.error; const d = await a.storage.from('strategy-pdfs').download(path); if (d.error) throw d.error })
    await step('user B cannot download A\'s PDF', async () => { const d = await b.storage.from('strategy-pdfs').download(path); if (!d.error) throw new Error('LEAK: B downloaded A file') })
    await step('user B cannot upload into A\'s folder', async () => { const u = await b.storage.from('strategy-pdfs').upload(`${A.id}/${sid}/evil.pdf`, Buffer.from('%PDF-1.4'), { contentType: 'application/pdf' }); if (!u.error) throw new Error('cross-user upload allowed') })
    await step('non-PDF mime rejected by bucket', async () => { const u = await a.storage.from('strategy-pdfs').upload(`${A.id}/${sid}/x.txt`, Buffer.from('hi'), { contentType: 'text/plain' }); if (!u.error) throw new Error('text/plain accepted') })
  }
} else console.log('\n(Supabase checks skipped)')

if (!m.openai.length) {
  console.log('\n== OpenAI ==')
  await step(`rule extraction (${e.openaiModel})`, async () => { const r = await extractRules('[Page 1]\nBuy when the 14-day RSI is below 30.\nExit with a profit target of 8 percent.\nUse a stop-loss of 4 percent.'); if (!r.rules.length) throw new Error('no rules extracted'); r.rules.forEach(x => RuleSchema.parse(normalizeRule(x))); return `${r.rules.length} rules: ${r.rules.map(x => `${x.metric}${x.operator}${x.value}`).join(', ')}` })
}

if (!m.marketData.length) {
  console.log('\n== Twelve Data ==')
  await step('symbol search (RELIANCE)', async () => { const r = await searchSymbols('RELIANCE'); return `${r.length} hits; exchanges: ${[...new Set(r.map(x => x.exchange))].join(', ')}` })
  for (const [sym, ex] of [['RELIANCE', 'NSE'], ['TCS', 'BSE'], ['AAPL', 'NASDAQ']] as const) await step(`coverage ${ex}:${sym} (2022 daily history)`, async () => { const c = await probeCoverage(sym, ex); if (!c.available) throw new Error(c.note); return `${c.rows} rows from ${c.first}` })
  await step('time series custom range 2023-01-01..2023-06-30 (AAPL)', async () => { const r = await timeSeries('AAPL', 'NASDAQ', '2023-01-01', '2023-06-30'); if (!r.candles.length) throw new Error('empty'); return `${r.candles.length} bars, first ${r.candles[0].date}, dropped ${r.dropped}` })
  if (!m.supabase.length) {
    await step('stock validate + candle cache write/read (AAPL)', async () => { const s = await ensureStock('AAPL', 'NASDAQ'); const a = await getCandles(s, '2023-01-01', '2023-03-31'); const b = await getCandles(s, '2023-01-01', '2023-03-31'); if (!b.fromCache) throw new Error('second read was not served from cache'); return `${a.candles.length} bars, cached on 2nd call` })
    await step('end-to-end backtest on real candles (AAPL, close > SMA20)', async () => { const s = await ensureStock('AAPL', 'NASDAQ'); const set = await getCandles(s, '2022-06-01', '2023-12-31'); const r = runBacktest(set.candles, [normalizeRule(RuleSchema.parse({ rule_type: 'entry', metric: 'close', operator: '>', value: null, compare_metric: 'sma', compare_period: 20, original_text: 't', confidence: 1, ambiguous: false }))], { start: '2023-01-01', end: '2023-12-31', initialCapital: 100000, positionPct: 25, targetPct: 8, stopPct: 4, maxHoldDays: 20, commissionPct: 0.1, slippagePct: 0.05, ambiguousBar: 'stop' }); return `${r.metrics.totalTrades} trades, win rate ${r.metrics.winRate}%` })
  }
}

console.log('\n== Cleanup ==')
if (!m.supabase.length) {
  const admin = adminClient()
  for (const u of users) { await admin.storage.from('strategy-pdfs').remove([]); const { data } = await admin.storage.from('strategy-pdfs').list(u.id); for (const d of data ?? []) { const { data: files } = await admin.storage.from('strategy-pdfs').list(`${u.id}/${d.name}`); await admin.storage.from('strategy-pdfs').remove((files ?? []).map(f => `${u.id}/${d.name}/${f.name}`)) }; await admin.auth.admin.deleteUser(u.id) }
  ok(`removed ${users.length} temporary users and their data`)
}
console.log(`\nResult: ${pass} passed, ${fail} failed, ${skip} skipped`)
process.exit(fail ? 1 : 0)