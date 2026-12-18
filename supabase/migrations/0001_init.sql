-- Quantora schema. Run in the Supabase SQL editor (or `supabase db push`).
create extension if not exists pgcrypto;

-- ---------- helpers ----------
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text,
  default_exchange text not null default 'NSE',
  default_target_pct numeric(6,2) not null default 8 check (default_target_pct > 0),
  default_stop_pct numeric(6,2) not null default 4 check (default_stop_pct > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name) values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- strategies ----------
create table public.strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  description text not null default '',
  category text not null default 'Hybrid' check (category in ('Value','Growth','Quality','Technical','Hybrid')),
  pdf_path text,                      -- storage object path: <user_id>/<strategy_id>/<file>
  pdf_filename text,
  pdf_size_bytes integer check (pdf_size_bytes is null or pdf_size_bytes >= 0),
  page_count integer,
  status text not null default 'uploaded' check (status in ('uploaded','extracting','needs_review','confirmed','failed')),
  extraction_error text,
  extraction_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index strategies_user_idx on public.strategies(user_id, updated_at desc);
create trigger strategies_updated before update on public.strategies for each row execute function public.set_updated_at();

-- ---------- extracted_rules ----------
create table public.extracted_rules (
  id uuid primary key default gen_random_uuid(),
  strategy_id uuid not null references public.strategies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position integer not null default 0,
  rule_type text not null check (rule_type in ('entry','exit','filter','target','stop_loss')),
  metric text not null,
  period integer check (period is null or period between 1 and 1000),
  operator text not null check (operator in ('<','<=','>','>=','==')),
  value numeric,
  value_unit text,
  compare_metric text,
  compare_period integer,
  original_text text not null,        -- verbatim text from the PDF, never edited
  source_page integer,
  confidence numeric(3,2) check (confidence between 0 and 1),
  ambiguous boolean not null default false,
  ambiguity_note text,
  user_acknowledged boolean not null default false,
  confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index extracted_rules_strategy_idx on public.extracted_rules(strategy_id, position);
create index extracted_rules_user_idx on public.extracted_rules(user_id);
create trigger extracted_rules_updated before update on public.extracted_rules for each row execute function public.set_updated_at();

-- ---------- stocks (shared reference data, written by service role) ----------
create table public.stocks (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  exchange text not null,
  name text,
  currency text,
  country text,
  instrument_type text,
  mic_code text,
  source text not null default 'twelvedata',
  verified_at timestamptz not null default now(),
  unique (symbol, exchange)
);
create index stocks_symbol_idx on public.stocks(symbol);

-- ---------- stock_prices (shared OHLCV cache, written by service role) ----------
create table public.stock_prices (
  stock_id uuid not null references public.stocks(id) on delete cascade,
  interval text not null default '1day',
  trade_date date not null,
  open numeric(18,4) not null,
  high numeric(18,4) not null,
  low numeric(18,4) not null,
  close numeric(18,4) not null,
  volume bigint,
  source text not null default 'twelvedata',
  fetched_at timestamptz not null default now(),
  primary key (stock_id, interval, trade_date),
  check (high >= low)
);
create index stock_prices_date_idx on public.stock_prices(stock_id, trade_date desc);

-- ---------- backtests ----------
create table public.backtest_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_id uuid not null references public.strategies(id) on delete cascade,
  stock_id uuid not null references public.stocks(id),
  start_date date not null,
  end_date date not null,
  params jsonb not null,
  status text not null default 'running' check (status in ('running','completed','failed')),
  error text,
  data_source text,
  data_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (end_date >= start_date)
);
create index backtest_jobs_user_idx on public.backtest_jobs(user_id, created_at desc);
create index backtest_jobs_strategy_idx on public.backtest_jobs(strategy_id);

create table public.backtest_trades (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.backtest_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  trade_no integer not null,
  entry_date date not null,
  exit_date date not null,
  entry_price numeric(18,4) not null,
  exit_price numeric(18,4) not null,
  target_price numeric(18,4),
  stop_price numeric(18,4),
  quantity integer not null check (quantity > 0),
  fees numeric(18,4) not null default 0,
  pnl numeric(18,4) not null,
  return_pct numeric(10,4) not null,
  outcome text not null check (outcome in ('Target Hit','Stop Loss','Time Exit','Signal Exit','End of Data')),
  hold_days integer not null,
  unique (job_id, trade_no)
);
create index backtest_trades_job_idx on public.backtest_trades(job_id, entry_date);
create index backtest_trades_user_idx on public.backtest_trades(user_id);

create table public.backtest_results (
  job_id uuid primary key references public.backtest_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  total_trades integer not null,
  winning_trades integer not null,
  losing_trades integer not null,
  win_rate numeric(7,4) not null,
  loss_rate numeric(7,4) not null,
  target_hit_rate numeric(7,4) not null,
  stop_hit_rate numeric(7,4) not null,
  net_pnl numeric(18,4) not null,
  avg_profit numeric(18,4) not null,
  avg_loss numeric(18,4) not null,
  max_drawdown numeric(18,4) not null,
  max_drawdown_pct numeric(8,4) not null,
  risk_reward numeric(10,4) not null,
  metrics jsonb not null,             -- full metrics + equity curve + warnings
  created_at timestamptz not null default now()
);
create index backtest_results_user_idx on public.backtest_results(user_id);

-- ---------- analysis ----------
create table public.analysis_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_id uuid not null references public.strategies(id) on delete cascade,
  stock_id uuid not null references public.stocks(id),
  start_date date not null,
  end_date date not null,
  rules_passed integer not null default 0,
  rules_failed integer not null default 0,
  rules_insufficient integer not null default 0,
  summary jsonb not null default '{}'::jsonb,
  narrative text,
  data_source text,
  data_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index analysis_reports_user_idx on public.analysis_reports(user_id, created_at desc);
create index analysis_reports_strategy_idx on public.analysis_reports(strategy_id);

create table public.rule_evaluations (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.analysis_reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_id uuid references public.extracted_rules(id) on delete set null,
  original_text text not null,
  metric text not null,
  operator text not null,
  required_value numeric,
  actual_value numeric,
  result text not null check (result in ('PASS','FAIL','INSUFFICIENT_DATA')),
  calculation text not null,
  explanation text not null,
  explanation_source text not null default 'deterministic' check (explanation_source in ('deterministic','ai')),
  data_source text,
  data_timestamp timestamptz,
  created_at timestamptz not null default now()
);
create index rule_evaluations_report_idx on public.rule_evaluations(report_id);
create index rule_evaluations_user_idx on public.rule_evaluations(user_id);

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.strategies enable row level security;
alter table public.extracted_rules enable row level security;
alter table public.stocks enable row level security;
alter table public.stock_prices enable row level security;
alter table public.backtest_jobs enable row level security;
alter table public.backtest_trades enable row level security;
alter table public.backtest_results enable row level security;
alter table public.analysis_reports enable row level security;
alter table public.rule_evaluations enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "strategies_all_own" on public.strategies for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "rules_all_own" on public.extracted_rules for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = auth.uid()));

-- shared market data: authenticated users may read; only the service role (bypasses RLS) may write
create policy "stocks_read" on public.stocks for select to authenticated using (true);
create policy "stock_prices_read" on public.stock_prices for select to authenticated using (true);

create policy "jobs_all_own" on public.backtest_jobs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = auth.uid()));
create policy "trades_all_own" on public.backtest_trades for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.backtest_jobs j where j.id = job_id and j.user_id = auth.uid()));
create policy "results_all_own" on public.backtest_results for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.backtest_jobs j where j.id = job_id and j.user_id = auth.uid()));

create policy "reports_all_own" on public.analysis_reports for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = auth.uid()));
create policy "evals_all_own" on public.rule_evaluations for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.analysis_reports r where r.id = report_id and r.user_id = auth.uid()));

-- anon role gets nothing
revoke all on all tables in schema public from anon;
