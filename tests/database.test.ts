/** Runs the real migrations in an in-memory Postgres and checks, as two different signed-in users, what each may do. */
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { beforeAll, describe, expect, it } from 'vitest'

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
let db: PGlite, sid: string, stock: string

const supabaseLike = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n,'/'))[1:array_length(string_to_array(n,'/'),1)-1] $$;
grant usage on schema public, auth, storage to anon, authenticated, service_role; grant all on storage.objects to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`

async function as<T = any>(user: string | 'service', q: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.uid', '${user === 'service' ? '' : user}', false); set role ${user === 'service' ? 'service_role' : 'authenticated'}`)
  try { return (await db.query<T>(q, params)).rows } finally { await db.exec('reset role') }
}
const rule = (o = {}) => ({ rule_type: 'entry', metric: 'rsi', period: 14, operator: '<', value: 30, original_text: 'Buy when RSI is below 30.', source_page: 1, confidence: 0.9, ambiguous: false, ...o })
const save = (user: string, rules: object[], confirm = false, id = sid) => as(user, 'select * from save_strategy_rules($1, $2::jsonb, $3)', [id, JSON.stringify(rules), confirm])

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(supabaseLike)
  for (const f of ['0001_init.sql', '0002_storage.sql', '20261222192757_paper_trading.sql']) await db.exec(sql(f))
  // like production: a reports table that no migration created, a user without a profile, and an existing confirmed strategy
  await db.exec(`create table public.reports(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, kind text not null, title text not null,
    strategy_id uuid references public.strategies(id) on delete set null, stock_id uuid references public.stocks(id) on delete set null, analysis_report_id uuid references public.analysis_reports(id) on delete set null,
    backtest_job_id uuid references public.backtest_jobs(id) on delete set null, payload jsonb not null, created_at timestamptz not null default now()); alter table public.reports enable row level security;
    insert into auth.users(id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com'); delete from public.profiles where id = '${B}';
    insert into public.stocks(symbol, exchange) values ('INFY', 'NSE');
    insert into public.strategies(user_id, name, status, pdf_path) values ('${A}', 'Existing', 'confirmed', '${A}/x/old.pdf');
    insert into public.extracted_rules(strategy_id, user_id, rule_type, metric, operator, value, original_text, confirmed) select id, user_id, 'entry', 'rsi', '<', 30, 'Buy when RSI is below 30.', true from public.strategies;`)
  await db.exec(sql('20261224160000_security_hardening.sql'))
  await db.exec(sql('20261224160000_security_hardening.sql')) // running it twice must be harmless
  sid = (await as<{ id: string }>(A, `insert into strategies(user_id, name) values ($1, 'Mine') returning id`, [A]))[0].id
  stock = (await as<{ id: string }>(A, 'select id from stocks'))[0].id
}, 60_000)

describe('migration', () => {
  it('keeps existing strategies, rules and confirmations', async () => {
    expect(await as(A, `select s.status, r.confirmed, r.source, r.original_text from strategies s join extracted_rules r on r.strategy_id = s.id where s.name = 'Existing'`))
      .toEqual([{ status: 'confirmed', confirmed: true, source: 'pdf', original_text: 'Buy when RSI is below 30.' }])
  })
  it('creates the missing profile', async () => { expect((await as(B, 'select email from profiles'))).toEqual([{ email: 'b@example.com' }]) })
  it('has row level security on every table', async () => {
    expect((await db.query(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity`)).rows).toEqual([])
  })
})

describe('one user cannot reach another user\'s data', () => {
  it('reads nothing', async () => {
    for (const t of ['strategies', 'extracted_rules', 'reports', 'paper_positions', 'user_settings', 'backtest_jobs', 'analysis_reports']) expect(await as(B, `select * from ${t}`), t).toEqual([])
    expect(await as(B, 'select id from profiles')).toEqual([{ id: B }])
  })
  it('changes and deletes nothing', async () => {
    expect(await as(B, `update strategies set name = 'x' where id = $1 returning id`, [sid])).toEqual([])
    expect(await as(B, 'delete from strategies where id = $1 returning id', [sid])).toEqual([])
    await expect(save(B, [rule()])).rejects.toThrow(/not found/)
    await expect(as(B, 'select * from duplicate_strategy($1)', [sid])).rejects.toThrow(/not found/)
    await expect(as(B, 'select * from attach_strategy_pdf($1, $2)', [sid, `${B}/${sid}/a.pdf`])).rejects.toThrow(/not found/)
  })
  it('cannot plant rows for someone else', async () => {
    await expect(as(B, `insert into strategies(user_id, name) values ($1, 'x')`, [A])).rejects.toThrow(/row-level security/)
    await expect(as(B, 'insert into paper_positions(user_id, strategy_id, stock_id, entry_date, entry_price, quantity, last_price) values ($1, $2, $3, now(), 1, 1, 1)', [B, sid, stock])).rejects.toThrow(/row-level security/)
    await expect(as(B, `insert into reports(user_id, kind, title, strategy_id, payload) values ($1, 'backtest', 'x', $2, '{}')`, [B, sid])).rejects.toThrow(/row-level security/)
    await expect(as(B, 'insert into user_settings(user_id) values ($1)', [A])).rejects.toThrow(/row-level security/)
  })
  it('cannot read, add, replace or delete PDFs outside its own strategies', async () => {
    await as(A, `insert into storage.objects(bucket_id, name) values ('strategy-pdfs', $1)`, [`${A}/${sid}/a.pdf`])
    expect(await as(B, 'select * from storage.objects')).toEqual([])
    expect(await as(B, 'delete from storage.objects returning id')).toEqual([])
    for (const path of [`${A}/${sid}/b.pdf`, `${B}/${sid}/b.pdf`, `${B}/anything/b.pdf`]) await expect(as(B, `insert into storage.objects(bucket_id, name) values ('strategy-pdfs', $1)`, [path]), path).rejects.toThrow(/row-level security/)
    expect(await as(A, `update storage.objects set name = $1 returning id`, [`${A}/${sid}/swapped.pdf`])).toEqual([])
  })
})

describe('the review step cannot be skipped', () => {
  it('blocks direct writes to status, rules, quoted text and file path', async () => {
    for (const q of [`update strategies set status = 'confirmed' where id = '${sid}'`, `update strategies set pdf_path = '${B}/x/y.pdf' where id = '${sid}'`, `insert into strategies(user_id, name, status) values ('${A}', 'x', 'confirmed')`,
      `update extracted_rules set original_text = 'forged', confirmed = true`, `delete from extracted_rules`, `insert into extracted_rules(strategy_id, user_id, rule_type, metric, operator, original_text) values ('${sid}', '${A}', 'entry', 'rsi', '<', 'x')`,
      `update stock_prices set close = 1`, `insert into stocks(symbol, exchange) values ('X', 'NSE')`, `truncate strategies cascade`, `update profiles set email = 'x@example.com'`])
      await expect(as(A, q), q).rejects.toThrow(/permission denied/)
    for (const q of [`select begin_extraction('${A}', '${sid}')`, `select finish_extraction('${A}', '${sid}', '[]', 1, 'x')`, `select fail_extraction('${A}', '${sid}', 'x')`]) await expect(as(A, q), q).rejects.toThrow(/permission denied/)
  })
  it('refuses to confirm unsupported, unreviewed, incomplete or empty rule lists, and keeps the saved rules', async () => {
    const [kept] = await save(A, [rule()])
    for (const bad of [[rule({ metric: 'unsupported', value: null })], [rule({ ambiguous: true })], [rule({ value: null })], [], [rule({ rule_type: 'exit' })]]) await expect(save(A, bad, true)).rejects.toThrow(/need review/)
    expect((await as(A, 'select id from extracted_rules where strategy_id = $1', [sid]))).toEqual([{ id: kept.id }])
  })
  it('keeps the quote and page from the PDF whatever the browser sends', async () => {
    await as('service', 'select begin_extraction($1, $2)', [A, sid]) // no PDF yet: nothing to claim
    await as(A, 'select * from attach_strategy_pdf($1, $2)', [sid, `${A}/${sid}/a.pdf`])
    expect((await as('service', 'select begin_extraction($1, $2) ok', [A, sid]))[0].ok).toBe(true)
    expect((await as('service', 'select begin_extraction($1, $2) ok', [A, sid]))[0].ok).toBe(false) // second reader is refused
    await expect(save(A, [rule()])).rejects.toThrow(/being read/)
    const [r] = await as('service', 'select * from finish_extraction($1, $2, $3::jsonb, 3, $4)', [A, sid, JSON.stringify([rule({ source_page: 2 })]), 'parser'])
    const saved = await save(A, [{ ...r, original_text: 'forged', source_page: 9, value: 35 }, rule({ rule_type: 'exit', original_text: 'Buy everything', source_page: 4, value: 70, operator: '>' })], true)
    expect(saved.map(x => [x.original_text, x.source_page, x.source, +x.value, x.confirmed])).toEqual([['Buy when RSI is below 30.', 2, 'pdf', 35, true], ['Buy everything', null, 'manual', 70, true]])
    expect((await as(A, 'select status, page_count from strategies where id = $1', [sid]))).toEqual([{ status: 'confirmed', page_count: 3 }])
  })
})

describe('no half-finished saves', () => {
  it('a failing save or read leaves the previous rules in place', async () => {
    const before = await as(A, 'select id, value from extracted_rules where strategy_id = $1 order by position', [sid])
    await expect(save(A, [rule(), rule({ operator: '!!' })])).rejects.toThrow()
    await expect(as('service', 'select * from finish_extraction($1, $2, $3::jsonb, 1, $4)', [A, sid, JSON.stringify([rule(), rule({ rule_type: 'nope' })]), 'p'])).rejects.toThrow()
    expect(await as(A, 'select id, value from extracted_rules where strategy_id = $1 order by position', [sid])).toEqual(before)
  })
  it('copies a strategy with all its rules', async () => {
    const [copy] = await as(A, 'select * from duplicate_strategy($1)', [sid])
    expect(copy).toMatchObject({ name: 'Mine (copy)', status: 'confirmed' })
    expect(await as(A, 'select count(*)::int n from extracted_rules where strategy_id = $1', [copy.id])).toEqual([{ n: 2 }])
  })
  it('deleting a strategy removes its rules and keeps other strategies', async () => {
    const [copy] = await as(A, 'select * from duplicate_strategy($1)', [sid])
    await as(A, 'delete from strategies where id = $1', [copy.id])
    expect(await as(A, 'select 1 from extracted_rules where strategy_id = $1', [copy.id])).toEqual([])
    expect(await as(A, 'select 1 x from extracted_rules where strategy_id = $1', [sid])).toHaveLength(2)
  })
  it('a failed read keeps earlier rules but asks for confirmation again', async () => {
    await as('service', 'select begin_extraction($1, $2)', [A, sid]); await as('service', 'select fail_extraction($1, $2, $3)', [A, sid, 'too long'])
    expect(await as(A, 'select status, extraction_error from strategies where id = $1', [sid])).toEqual([{ status: 'needs_review', extraction_error: 'too long' }])
  })
})

describe('settings', () => {
  it('are stored per user and survive a reload', async () => {
    await as(A, `insert into user_settings(user_id, theme, target_pct) values ($1, 'light', 12.5)`, [A]); await as(B, 'insert into user_settings(user_id) values ($1)', [B])
    expect((await as(A, 'select user_id, theme, target_pct::float t from user_settings'))).toEqual([{ user_id: A, theme: 'light', t: 12.5 }])
    expect(await as(B, `update user_settings set theme = 'light' where user_id = $1 returning user_id`, [A])).toEqual([])
  })
  it('reject invalid values', async () => {
    for (const [c, v] of [['theme', `'neon'`], ['target_pct', '0'], ['stop_pct', '100'], ['exchange', `'<script>'`], ['timeframe', `'Hourly'`]]) await expect(as(A, `update user_settings set ${c} = ${v}`), c).rejects.toThrow(/check constraint|overflow/)
  })
})

it('limits how many strategies one user can store', async () => {
  await db.exec(`insert into strategies(user_id, name) select '${B}', 'n' || g from generate_series(1, 200) g`)
  await expect(as(B, `insert into strategies(user_id, name) values ($1, 'one more')`, [B])).rejects.toThrow(/limit/)
})
