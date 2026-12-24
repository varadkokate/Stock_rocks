import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ME = '11111111-1111-4111-8111-111111111111', ID = '22222222-2222-4222-8222-222222222222'
const state: { user: () => any; db: any; admin: any } = { user: () => null, db: {}, admin: {} }
vi.mock('../server/lib/supabase', () => ({
  anonClient: () => ({ auth: { getUser: async (t: string) => state.user.length ? (state.user as any)(t) : state.user() } }), userClient: () => state.db, adminClient: () => state.admin,
}))
const { createApp } = await import('../server/app')
const { loadEnv, productionProblems, resetEnvCache } = await import('../server/env')
const { redact } = await import('../server/lib/log')
const { extractRulesWithPython, pythonStatus, setPythonFetcher } = await import('../server/services/pythonExtractor')

const signedIn = () => ({ data: { user: { id: ME } }, error: null })
/** A query builder that ends in `result`, and records what was called. */
const chain = (result: any, seen: any[] = []) => { const q: any = new Proxy(() => q, { get: (_t, k) => k === 'then' ? (r: any) => Promise.resolve(result).then(r) : (...a: any[]) => (seen.push([k, ...a]), q), apply: () => q }); return q }
let server: Server, base: string
const start = () => { resetEnvCache(); server = createApp().listen(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/` }
const call = async (path: string, init: RequestInit = {}, token = 'good') => { const r = await fetch(base + path, { ...init, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...init.headers } }); return { status: r.status, headers: r.headers, body: await r.json() as any } }
beforeEach(() => { process.env.CATALYST_CORE_TOKEN = 't'.repeat(40); delete process.env.TRUST_PROXY; state.user = signedIn; state.db = {}; state.admin = {}; start() })
afterEach(() => { server.close(); setPythonFetcher((...a) => fetch(...a)) })

const ROUTES: [string, string][] = [['GET', 'strategies'], ['POST', 'strategies'], ['GET', `strategies/${ID}`], ['PATCH', `strategies/${ID}`], ['DELETE', `strategies/${ID}`], ['POST', `strategies/${ID}/duplicate`], ['POST', `strategies/${ID}/extract`], ['PUT', `strategies/${ID}/rules`],
  ['POST', 'analysis'], ['GET', 'analysis'], ['GET', `analysis/${ID}`], ['POST', 'backtests'], ['GET', 'backtests'], ['GET', `backtests/${ID}`], ['POST', 'paper-trading/run'], ['GET', 'paper-trading'], ['GET', 'stocks/search?q=a'], ['GET', 'stocks/NSE/INFY/prices'], ['GET', 'stocks/NSE/INFY/quote'], ['GET', 'health/market'], ['GET', 'health/services']]

describe('sign-in', () => {
  it('is required on every endpoint except the bare health check', async () => {
    for (const [method, path] of ROUTES) expect((await call(path, { method }, '')).status, `${method} ${path}`).toBe(401)
    expect((await call('health', {}, '')).body).toEqual({ ok: true })
  })
  it('refuses expired, forged and oversized tokens', async () => {
    state.user = () => ({ data: { user: null }, error: { status: 403, name: 'AuthApiError', message: 'token is expired' } })
    expect(await call('strategies')).toMatchObject({ status: 401, body: { error: { code: 'SESSION_EXPIRED' } } })
    state.user = signedIn; expect((await call('strategies', {}, 'x'.repeat(9000))).status).toBe(401)
  })
  it('an outage of the login service is not reported as an expired session', async () => {
    for (const status of [0, 500, 429]) { state.user = () => ({ data: { user: null }, error: { status, name: 'AuthRetryableFetchError' } }); expect(await call('strategies')).toMatchObject({ status: 503, body: { error: { code: 'AUTH_UNAVAILABLE' } } }) }
  })
})

describe('requests', () => {
  it('bad input gets a 4xx with a code, never a 500', async () => {
    expect(await call('analysis', { method: 'POST', body: '{bad' })).toMatchObject({ status: 400, body: { error: { code: 'MALFORMED_JSON' } } })
    expect(await call('analysis', { method: 'POST', body: JSON.stringify({ a: 'x'.repeat(400_000) }) })).toMatchObject({ status: 413, body: { error: { code: 'BODY_TOO_LARGE' } } })
    for (const id of ['1', '..%2f..', `${ID}'--`]) expect(await call(`strategies/${id}`), id).toMatchObject({ status: 400, body: { error: { code: 'BAD_ID' } } })
    expect((await call('backtests', { method: 'POST', body: JSON.stringify({ strategyId: ID, symbol: 'A;DROP', exchange: 'NSE', start: 'x', end: 'y' }) })).status).toBe(400)
  })
  it('database details stay in the server log', async () => {
    state.db = { from: () => chain({ data: null, error: { code: '42P01', message: 'relation "public.strategies" does not exist' } }) }
    const r = await call('strategies')
    expect(r).toMatchObject({ status: 500, body: { error: { code: 'DB_ERROR' } } }); expect(JSON.stringify(r.body)).not.toMatch(/relation|public\./); expect(r.body.error.requestId).toBe(r.headers.get('x-request-id'))
    state.db = { from: () => { throw new Error('at /srv/app/secret.ts:12') } }
    const crash = await call('strategies'); expect(crash.status).toBe(500); expect(JSON.stringify(crash.body)).not.toContain('/srv')
  })
  it('extra fields cannot be written to a strategy', async () => {
    const seen: any[] = []; state.db = { from: () => chain({ data: { id: ID }, error: null }, seen) }
    await call(`strategies/${ID}`, { method: 'PATCH', body: JSON.stringify({ name: 'New', user_id: 'someone', status: 'confirmed', pdf_path: 'x' }) })
    expect(seen.find(s => s[0] === 'update')[1]).toEqual({ name: 'New' })
  })
  it('sends protective headers and only answers the configured site', async () => {
    const r = await call('health', { headers: { Origin: 'https://evil.example' } }, '')
    expect(r.headers.get('content-security-policy')).toBe("default-src 'none';frame-ancestors 'none'"); expect(r.headers.get('x-content-type-options')).toBe('nosniff'); expect(r.headers.get('cache-control')).toBe('no-store'); expect(r.headers.get('access-control-allow-origin')).toBeNull(); expect(r.headers.get('x-powered-by')).toBeNull()
  })
})

describe('limits', () => {
  it('one busy visitor does not lock out others behind the same hosting proxy', async () => {
    server.close(); process.env.TRUST_PROXY = '1'; start()
    const from = (ip: string) => call('health', { headers: { 'X-Forwarded-For': ip } }, '').then(r => r.status)
    const busy = []; for (let i = 0; i < 301; i++) busy.push(await from('203.0.113.7'))
    expect(busy.at(-1)).toBe(429); expect(await from('203.0.113.8')).toBe(200)
  })
  it('without a trusted proxy, a made-up address does not help', async () => {
    let last = 0; for (let i = 0; i < 301; i++) last = (await call('health', { headers: { 'X-Forwarded-For': `10.0.${i % 250}.1` } }, '')).status
    expect(last).toBe(429)
  })
  it('market-data requests are limited per user', async () => {
    state.user = ((t: string) => ({ data: { user: { id: t } }, error: null })) as never
    const go = (t: string) => call('analysis', { method: 'POST', body: '{}' }, t).then(r => r.status)
    const mine = []; for (let i = 0; i < 13; i++) mine.push(await go('user-a'))
    expect(mine.slice(0, 12).every(s => s === 400)).toBe(true); expect(mine[12]).toBe(429); expect(await go('user-b')).toBe(400)
  })
})

describe('PDF upload', () => {
  const send = (bytes: string | Uint8Array, extra: Record<string, string> = {}) => { const f = new FormData(); f.append('name', 'Test'); for (const [k, v] of Object.entries(extra)) f.append(k, v); f.append('file', new Blob([bytes as string]), '../../evil.pdf'); return call('strategies', { method: 'POST', body: f }) }
  it('refuses files that are not PDFs, are too large or come with unexpected parts', async () => {
    expect((await send('MZ executable')).body.error.code).toBe('NOT_A_PDF')
    expect(await send(new Uint8Array(10 * 1024 * 1024 + 1))).toMatchObject({ status: 413, body: { error: { code: 'FILE_TOO_LARGE' } } })
    expect((await send('%PDF-', Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`x${i}`, 'y'])))).status).toBe(400)
  })
  it('stores under the user\'s own folder with a safe name, and cleans up when a step fails', async () => {
    const seen: any[] = [], removed: string[] = []; let uploaded = ''
    state.db = { from: () => chain({ data: { id: ID }, error: null }, seen), rpc: async () => ({ data: null, error: { code: 'XX000', message: 'boom' } }), storage: { from: () => ({ upload: async (p: string) => { uploaded = p; return { error: null } }, remove: async (p: string[]) => { removed.push(...p); return { error: null } } }) } }
    expect((await send('%PDF-1.7')).status).toBe(500)
    expect(uploaded).toMatch(new RegExp(`^${ME}/${ID}/[A-Za-z0-9._-]+\\.pdf$`)); expect(uploaded).not.toContain('..'); expect(removed).toEqual([uploaded]); expect(seen.some(s => s[0] === 'delete')).toBe(true)
  })
  it('will not read another user\'s document or the same one twice at once', async () => {
    const admin = vi.fn(async () => ({ data: false, error: null })); state.admin = { rpc: admin }
    state.db = { from: () => chain({ data: null, error: null }) }
    expect((await call(`strategies/${ID}/extract`, { method: 'POST' })).status).toBe(404); expect(admin).not.toHaveBeenCalled()
    state.db = { from: () => chain({ data: { id: ID, pdf_path: 'p' }, error: null }) }
    expect(await call(`strategies/${ID}/extract`, { method: 'POST' })).toMatchObject({ status: 409, body: { error: { code: 'EXTRACTION_RUNNING' } } })
  })
})

describe('PDF reader connection', () => {
  const reply = (body: unknown, status = 200) => setPythonFetcher((async () => Response.json(body, { status })) as never)
  const rule = { action: 'BUY', metric: 'rsi', operator: '<', value: 30, period: 14, original_text: 'Buy when RSI is below 30.', source_page: 1, confidence: 0.85, ambiguous: false }
  it('passes on document problems, hides internal ones', async () => {
    reply({ detail: { code: 'PDF_ENCRYPTED', message: 'This PDF is password-protected.' } }, 422)
    await expect(extractRulesWithPython(Buffer.from('x'))).rejects.toMatchObject({ status: 422, code: 'PDF_ENCRYPTED', message: 'This PDF is password-protected.' })
    reply({ detail: 'Traceback /srv/x.py' }, 500)
    await expect(extractRulesWithPython(Buffer.from('x'))).rejects.toMatchObject({ code: 'PDF_READER_UNAVAILABLE', message: expect.not.stringContaining('/srv') })
  })
  it('service down, slow or misconfigured gives a clear, recoverable message', async () => {
    setPythonFetcher((async () => { throw new TypeError('ECONNREFUSED 10.0.0.5') }) as never)
    await expect(extractRulesWithPython(Buffer.from('x'))).rejects.toMatchObject({ status: 503, message: expect.stringContaining('Your file is saved') }); expect(await pythonStatus()).toEqual({ status: 'unreachable' })
    setPythonFetcher((async () => { throw new DOMException('x', 'TimeoutError') }) as never); await expect(extractRulesWithPython(Buffer.from('x'))).rejects.toMatchObject({ status: 504 })
    reply({}, 401); expect(await pythonStatus()).toEqual({ status: 'token_rejected' })
  })
  it('discards invalid candidates and says so; nothing arrives confirmed', async () => {
    reply({ rules: [rule, { ...rule, metric: 'shell' }, { ...rule, operator: 'rm -rf' }, { ...rule, period: -5 }, { ...rule, user_acknowledged: true, confirmed: true, verified: true }], warnings: [], model: 'm', page_count: 1 })
    const r = await extractRulesWithPython(Buffer.from('x'))
    expect(r.rules).toHaveLength(2); expect(r.warnings.at(-1)).toMatch(/3 candidate/); expect(r.rules.every(x => x.user_acknowledged === false && !('confirmed' in x))).toBe(true)
    reply({ rules: 'nope' }); await expect(extractRulesWithPython(Buffer.from('x'))).rejects.toMatchObject({ code: 'PDF_READER_BAD_REPLY' })
  })
})

describe('configuration', () => {
  const good = { NODE_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'pub', SUPABASE_SERVICE_ROLE_KEY: 'srv', STOCK_API_KEY: 'k', CATALYST_CORE_TOKEN: 'q'.repeat(40), CATALYST_CORE_URL: 'https://core.example.org', NEXT_PUBLIC_APP_URL: 'https://app.example.org', TRUST_PROXY: '1' } as never as NodeJS.ProcessEnv
  it('names the wrong setting without printing its value', () => {
    for (const [k, v] of [['CATALYST_CORE_TOKEN', 'hunter2'], ['CATALYST_CORE_URL', 'http://core.example.org']]) { let m = ''; try { loadEnv({ ...good, [k]: v }) } catch (e) { m = (e as Error).message } expect(m).toContain(k); expect(m).not.toContain(v) }
  })
  it('refuses an incomplete production setup', () => {
    expect(productionProblems(loadEnv(good))).toEqual([])
    expect(productionProblems(loadEnv({ NODE_ENV: 'production' } as never)).length).toBeGreaterThan(6)
    expect(productionProblems(loadEnv({ ...good, SUPABASE_SERVICE_ROLE_KEY: 'pub' }))[0]).toMatch(/public key/)
  })
  it('logs never contain credentials', () => {
    const out = JSON.stringify(redact({ token: 'abc', nested: { Authorization: 'Bearer xyz' }, url: 'https://x/y?apikey=SECRET&z=1', message: 'eyJhbGciOiJIUzI1.eyJzdWIi.sig sb_secret_abc', user_email: 'a@b.c' }))
    expect(out).not.toMatch(/abc|xyz|SECRET|eyJ|a@b\.c/)
  })
})
