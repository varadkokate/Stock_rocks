create table public.paper_positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_id uuid not null references public.strategies(id) on delete cascade,
  stock_id uuid not null references public.stocks(id) on delete cascade,
  entry_date date not null,
  entry_price numeric(18,6) not null check (entry_price > 0),
  quantity integer not null check (quantity > 0),
  entry_fee numeric(18,6) not null default 0 check (entry_fee >= 0),
  target_pct numeric(8,4) check (target_pct is null or target_pct > 0),
  stop_pct numeric(8,4) check (stop_pct is null or stop_pct > 0),
  status text not null default 'open' check (status in ('open','closed')),
  last_price numeric(18,6) not null check (last_price > 0),
  last_evaluated_at timestamptz not null default now(),
  exit_price numeric(18,6) check (exit_price is null or exit_price > 0),
  exit_at timestamptz,
  exit_reason text,
  exit_fee numeric(18,6) check (exit_fee is null or exit_fee >= 0),
  pnl numeric(18,6),
  created_at timestamptz not null default now(),
  check ((status = 'open' and exit_price is null and exit_at is null) or (status = 'closed' and exit_price is not null and exit_at is not null))
);

create unique index paper_positions_one_open_idx
  on public.paper_positions(user_id, strategy_id, stock_id)
  where status = 'open';
create index paper_positions_user_recent_idx
  on public.paper_positions(user_id, created_at desc);

alter table public.paper_positions enable row level security;
revoke all on public.paper_positions from anon;
grant select, insert, update on public.paper_positions to authenticated;

create policy "Users can view their paper positions"
  on public.paper_positions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their paper positions"
  on public.paper_positions for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their paper positions"
  on public.paper_positions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
