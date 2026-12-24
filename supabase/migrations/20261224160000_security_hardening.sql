-- Quantora security hardening.
-- Adds and tightens only: no table, column or row is dropped. Safe to run more than once.
-- Deploy together with the matching API version: after this migration, rules can only be written through the functions below.

begin;

-- ---------- 1. baseline: production already has this table, the repository did not ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('stock_analysis','strategy_performance','backtest','trade','strategy_comparison')),
  title text not null,
  strategy_id uuid references public.strategies(id) on delete set null,
  stock_id uuid references public.stocks(id) on delete set null,
  analysis_report_id uuid references public.analysis_reports(id) on delete set null,
  backtest_job_id uuid references public.backtest_jobs(id) on delete set null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists reports_user_idx on public.reports(user_id, created_at desc);
alter table public.reports enable row level security;

-- ---------- 2. per-user settings ----------
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark','light')),
  density text not null default 'Comfortable' check (density in ('Comfortable','Compact')),
  currency text not null default 'INR (₹)' check (currency in ('INR (₹)','USD ($)')),
  animations boolean not null default true,
  exchange text not null default 'NSE' check (exchange in ('NSE','BSE')),
  timeframe text not null default 'Daily' check (timeframe in ('Daily','Weekly','Monthly','Quarterly')),
  target_pct numeric(6,2) not null default 8 check (target_pct > 0 and target_pct <= 1000),
  stop_pct numeric(5,2) not null default 4 check (stop_pct > 0 and stop_pct < 100),
  chart_type text not null default 'Area' check (chart_type in ('Area','Line')),
  show_grid boolean not null default true,
  show_volume boolean not null default false,
  notify_reports boolean not null default true,
  notify_backtests boolean not null default true,
  notify_extraction boolean not null default true,
  notify_email boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop trigger if exists user_settings_updated on public.user_settings;
create trigger user_settings_updated before update on public.user_settings for each row execute function public.set_updated_at();
drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own" on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "settings_insert_own" on public.user_settings;
create policy "settings_insert_own" on public.user_settings for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own" on public.user_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- 3. where a rule came from ----------
alter table public.extracted_rules add column if not exists source text not null default 'pdf';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'extracted_rules_source_check') then
    alter table public.extracted_rules add constraint extracted_rules_source_check check (source in ('pdf','manual'));
  end if;
end $$;
update public.extracted_rules set source = 'manual' where source = 'pdf' and original_text = 'Added manually' and source_page is null;

-- ---------- 4. policies: same meaning, evaluated once per query; ownership of linked rows added ----------
alter policy "profiles_select_own" on public.profiles using (id = (select auth.uid()));
alter policy "profiles_update_own" on public.profiles using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter policy "strategies_all_own" on public.strategies using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "rules_all_own" on public.extracted_rules using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = (select auth.uid())));
alter policy "jobs_all_own" on public.backtest_jobs using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = (select auth.uid())));
alter policy "trades_all_own" on public.backtest_trades using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.backtest_jobs j where j.id = job_id and j.user_id = (select auth.uid())));
alter policy "results_all_own" on public.backtest_results using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.backtest_jobs j where j.id = job_id and j.user_id = (select auth.uid())));
alter policy "reports_all_own" on public.analysis_reports using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = (select auth.uid())));
alter policy "evals_all_own" on public.rule_evaluations using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.analysis_reports r where r.id = report_id and r.user_id = (select auth.uid())));

alter policy "Users can create their paper positions" on public.paper_positions
  with check (user_id = (select auth.uid()) and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = (select auth.uid())));
alter policy "Users can update their paper positions" on public.paper_positions using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = (select auth.uid())));

drop policy if exists "reports_own_select" on public.reports;
create policy "reports_own_select" on public.reports for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "reports_own_insert" on public.reports;
create policy "reports_own_insert" on public.reports for insert to authenticated with check (
  user_id = (select auth.uid())
  and (strategy_id is null or exists (select 1 from public.strategies s where s.id = strategy_id and s.user_id = (select auth.uid())))
  and (analysis_report_id is null or exists (select 1 from public.analysis_reports a where a.id = analysis_report_id and a.user_id = (select auth.uid())))
  and (backtest_job_id is null or exists (select 1 from public.backtest_jobs j where j.id = backtest_job_id and j.user_id = (select auth.uid()))));
drop policy if exists "reports_own_delete" on public.reports;
create policy "reports_own_delete" on public.reports for delete to authenticated using (user_id = (select auth.uid()));

-- PDFs: a file can only be added to a strategy the user owns, and an uploaded file can never be replaced.
drop policy if exists "pdf_insert_own" on storage.objects;
create policy "pdf_insert_own" on storage.objects for insert to authenticated with check (
  bucket_id = 'strategy-pdfs'
  and (storage.foldername(objects.name))[1] = (select auth.uid())::text
  and exists (select 1 from public.strategies s where s.id::text = (storage.foldername(objects.name))[2] and s.user_id = (select auth.uid())));
drop policy if exists "pdf_update_own" on storage.objects;

-- ---------- 5. rule and strategy changes go through functions ----------
-- Signed-in users can read their rules and edit a strategy's name, description and category. Everything that decides
-- whether a strategy may run (status, rules, quoted text, file path) is written only by the functions below.

/* Saves the whole edited rule list in one transaction. Quoted PDF text and page numbers of existing rules are never changed. */
create or replace function public.save_strategy_rules(p_strategy uuid, p_rules jsonb, p_confirm boolean)
returns setof public.extracted_rules language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_rule jsonb;
  v_pos integer := 0;
  v_keep uuid[];
begin
  if v_user is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select status into v_status from public.strategies where id = p_strategy and user_id = v_user for update;
  if not found then raise exception 'strategy not found' using errcode = 'P0002'; end if;
  if v_status = 'extracting' then raise exception 'strategy is being read' using errcode = '55006'; end if;
  if jsonb_typeof(p_rules) is distinct from 'array' or jsonb_array_length(p_rules) > 60 then raise exception 'invalid rule list' using errcode = '22023'; end if;

  select coalesce(array_agg((x->>'id')::uuid), '{}') into v_keep from jsonb_array_elements(p_rules) x where x->>'id' is not null;
  delete from public.extracted_rules where strategy_id = p_strategy and id <> all (v_keep);

  for v_rule in select * from jsonb_array_elements(p_rules) loop
    update public.extracted_rules set
      position = v_pos, rule_type = v_rule->>'rule_type', metric = v_rule->>'metric', period = (v_rule->>'period')::integer, operator = v_rule->>'operator',
      value = (v_rule->>'value')::numeric, value_unit = v_rule->>'value_unit', compare_metric = v_rule->>'compare_metric', compare_period = (v_rule->>'compare_period')::integer,
      confidence = (v_rule->>'confidence')::numeric, ambiguous = coalesce((v_rule->>'ambiguous')::boolean, false), ambiguity_note = v_rule->>'ambiguity_note',
      user_acknowledged = coalesce((v_rule->>'user_acknowledged')::boolean, false), confirmed = false
    where id = (v_rule->>'id')::uuid and strategy_id = p_strategy;
    if not found then
      insert into public.extracted_rules (strategy_id, user_id, position, rule_type, metric, period, operator, value, value_unit, compare_metric, compare_period,
                                          original_text, source_page, confidence, ambiguous, ambiguity_note, user_acknowledged, source)
      values (p_strategy, v_user, v_pos, v_rule->>'rule_type', v_rule->>'metric', (v_rule->>'period')::integer, v_rule->>'operator', (v_rule->>'value')::numeric, v_rule->>'value_unit',
              v_rule->>'compare_metric', (v_rule->>'compare_period')::integer, left(coalesce(v_rule->>'original_text', 'Added manually'), 1500), null, (v_rule->>'confidence')::numeric,
              coalesce((v_rule->>'ambiguous')::boolean, false), v_rule->>'ambiguity_note', coalesce((v_rule->>'user_acknowledged')::boolean, false), 'manual');
    end if;
    v_pos := v_pos + 1;
  end loop;

  if p_confirm then
    if exists (select 1 from public.extracted_rules r where r.strategy_id = p_strategy
               and (r.metric = 'unsupported' or (r.ambiguous and not r.user_acknowledged) or (r.value is null and r.compare_metric is null)))
       or not exists (select 1 from public.extracted_rules r where r.strategy_id = p_strategy and r.rule_type in ('entry','filter')) then
      raise exception 'rules need review' using errcode = '23514';
    end if;
    update public.extracted_rules set confirmed = true where strategy_id = p_strategy;
  end if;
  update public.strategies set status = case when p_confirm then 'confirmed' else 'needs_review' end, extraction_error = null where id = p_strategy;
  return query select * from public.extracted_rules where strategy_id = p_strategy order by position;
end $$;

/* Links an uploaded PDF to its strategy, once. */
create or replace function public.attach_strategy_pdf(p_strategy uuid, p_path text)
returns setof public.strategies language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_path not like v_user::text || '/' || p_strategy::text || '/%' or p_path like '%..%' then raise exception 'invalid path' using errcode = '22023'; end if;
  return query update public.strategies set pdf_path = p_path where id = p_strategy and user_id = v_user and pdf_path is null returning *;
  if not found then raise exception 'strategy not found' using errcode = 'P0002'; end if;
end $$;

/* Copies a strategy with its rules in one transaction. The copy points at the same PDF. */
create or replace function public.duplicate_strategy(p_strategy uuid)
returns setof public.strategies language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_new uuid;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '28000'; end if;
  insert into public.strategies (user_id, name, description, category, pdf_path, pdf_filename, pdf_size_bytes, page_count, status, extraction_error, extraction_model)
    select user_id, left(name || ' (copy)', 160), description, category, pdf_path, pdf_filename, pdf_size_bytes, page_count,
           case when status = 'extracting' then 'uploaded' else status end, extraction_error, extraction_model
    from public.strategies where id = p_strategy and user_id = v_user returning id into v_new;
  if v_new is null then raise exception 'strategy not found' using errcode = 'P0002'; end if;
  insert into public.extracted_rules (strategy_id, user_id, position, rule_type, metric, period, operator, value, value_unit, compare_metric, compare_period, original_text, source_page,
                                      confidence, ambiguous, ambiguity_note, user_acknowledged, confirmed, source)
    select v_new, user_id, position, rule_type, metric, period, operator, value, value_unit, compare_metric, compare_period, original_text, source_page,
           confidence, ambiguous, ambiguity_note, user_acknowledged, confirmed, source
    from public.extracted_rules where strategy_id = p_strategy;
  return query select * from public.strategies where id = v_new;
end $$;

/* Server only. Claims a strategy for reading, so the same document is never read twice at once. A claim expires after 10 minutes. */
create or replace function public.begin_extraction(p_user uuid, p_strategy uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.strategies set status = 'extracting', extraction_error = null
  where id = p_strategy and user_id = p_user and pdf_path is not null and (status <> 'extracting' or updated_at < now() - interval '10 minutes');
  return found;
end $$;

/* Server only. Replaces the extracted rules in one transaction: either all new rules are stored or the old ones stay. */
create or replace function public.finish_extraction(p_user uuid, p_strategy uuid, p_rules jsonb, p_page_count integer, p_model text)
returns setof public.extracted_rules language plpgsql set search_path = '' as $$
begin
  perform 1 from public.strategies where id = p_strategy and user_id = p_user for update;
  if not found then raise exception 'strategy not found' using errcode = 'P0002'; end if;
  delete from public.extracted_rules where strategy_id = p_strategy;
  insert into public.extracted_rules (strategy_id, user_id, position, rule_type, metric, period, operator, value, value_unit, compare_metric, compare_period, original_text, source_page,
                                      confidence, ambiguous, ambiguity_note, source)
    select p_strategy, p_user, (t.n - 1)::integer, r->>'rule_type', r->>'metric', (r->>'period')::integer, r->>'operator', (r->>'value')::numeric, r->>'value_unit', r->>'compare_metric',
           (r->>'compare_period')::integer, r->>'original_text', (r->>'source_page')::integer, (r->>'confidence')::numeric, coalesce((r->>'ambiguous')::boolean, false), r->>'ambiguity_note', 'pdf'
    from jsonb_array_elements(p_rules) with ordinality as t(r, n);
  update public.strategies set status = 'needs_review', page_count = p_page_count, extraction_model = p_model, extraction_error = null where id = p_strategy;
  return query select * from public.extracted_rules where strategy_id = p_strategy order by position;
end $$;

/* Server only. Records a failed read. Earlier rules are kept but need to be confirmed again. */
create or replace function public.fail_extraction(p_user uuid, p_strategy uuid, p_message text)
returns void language sql set search_path = '' as $$
  update public.strategies s set extraction_error = left(p_message, 500),
    status = case when exists (select 1 from public.extracted_rules r where r.strategy_id = s.id) then 'needs_review' else 'failed' end
  where s.id = p_strategy and s.user_id = p_user and s.status = 'extracting';
$$;

revoke execute on function public.save_strategy_rules(uuid, jsonb, boolean), public.attach_strategy_pdf(uuid, text), public.duplicate_strategy(uuid) from public, anon;
grant execute on function public.save_strategy_rules(uuid, jsonb, boolean), public.attach_strategy_pdf(uuid, text), public.duplicate_strategy(uuid) to authenticated;
revoke execute on function public.begin_extraction(uuid, uuid), public.finish_extraction(uuid, uuid, jsonb, integer, text), public.fail_extraction(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.begin_extraction(uuid, uuid), public.finish_extraction(uuid, uuid, jsonb, integer, text), public.fail_extraction(uuid, uuid, text) to service_role;

-- ---------- 6. table privileges: only what the app uses ----------
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke insert, update, delete on public.stocks, public.stock_prices from authenticated;
revoke insert, update, delete on public.extracted_rules from authenticated;
revoke insert, update on public.strategies from authenticated;
grant insert (user_id, name, description, category, pdf_filename, pdf_size_bytes) on public.strategies to authenticated;
grant update (name, description, category) on public.strategies to authenticated;
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, role) on public.profiles to authenticated;
revoke delete on public.paper_positions, public.user_settings from authenticated;
grant select, insert, update on public.user_settings to authenticated;
revoke update on public.reports from authenticated;
grant select, insert, delete on public.reports to authenticated;
grant all on public.reports, public.user_settings to service_role;
comment on column public.profiles.role is 'Job title typed by the user. Never use it to decide what someone may access.';

-- ---------- 7. accounts ----------
insert into public.profiles (id, email, full_name)
  select u.id, u.email, coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)) from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id)
  on conflict (id) do nothing;

create or replace function public.sync_profile_email() returns trigger language plpgsql security definer set search_path = '' as $$
begin update public.profiles set email = new.email where id = new.id; return new; end $$;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users for each row when (old.email is distinct from new.email) execute function public.sync_profile_email();

create or replace function public.limit_strategies() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.strategies where user_id = new.user_id) >= 200 then raise exception 'strategy limit reached' using errcode = '54000'; end if;
  return new;
end $$;
drop trigger if exists strategies_limit on public.strategies;
create trigger strategies_limit before insert on public.strategies for each row execute function public.limit_strategies();

alter function public.set_updated_at() set search_path = '';
revoke execute on function public.handle_new_user(), public.sync_profile_email(), public.limit_strategies(), public.set_updated_at() from public, anon, authenticated;

-- ---------- 8. indexes for foreign keys ----------
create index if not exists analysis_reports_stock_idx on public.analysis_reports(stock_id);
create index if not exists backtest_jobs_stock_idx on public.backtest_jobs(stock_id);
create index if not exists paper_positions_stock_idx on public.paper_positions(stock_id);
create index if not exists paper_positions_strategy_idx on public.paper_positions(strategy_id);
create index if not exists rule_evaluations_rule_idx on public.rule_evaluations(rule_id);
create index if not exists reports_strategy_idx on public.reports(strategy_id);
create index if not exists reports_stock_idx on public.reports(stock_id);
create index if not exists reports_analysis_idx on public.reports(analysis_report_id);
create index if not exists reports_backtest_idx on public.reports(backtest_job_id);
create index if not exists strategies_pdf_path_idx on public.strategies(pdf_path) where pdf_path is not null;

commit;
