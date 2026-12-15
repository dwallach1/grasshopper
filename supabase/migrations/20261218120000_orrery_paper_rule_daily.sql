-- Daily score of a paper rule from stored quantanamo_paper_signals prices.
-- paper_return is a fraction. Null when two stored prices do not exist.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

create table if not exists public.paper_rule_daily (
  rule_id text not null,
  session_date date not null,
  signals_n integer not null,
  paper_return numeric,
  cumulative_return numeric,
  holdout_flag boolean,
  source text not null,
  primary key (rule_id, session_date),
  constraint paper_rule_daily_n_check check (signals_n >= 0),
  constraint paper_rule_daily_source_check check (source = 'quantanamo_paper_signals')
);

comment on table public.paper_rule_daily is
  'One row per rule per session that has a stored paper signal. paper_return is the mean of completed (sell price / buy price - 1) using stored paper prices only. cumulative_return compounds those known returns. holdout_flag is null unless a signal meta says holdout. A missing price is null, not zero.';

alter table public.paper_rule_daily enable row level security;

revoke all on table public.paper_rule_daily
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select on table public.paper_rule_daily to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.paper_rule_daily to quantanamo_worker, service_role;

create index if not exists paper_rule_daily_session_idx
  on public.paper_rule_daily (session_date desc, rule_id);

drop policy if exists quantanamo_worker_select on public.paper_rule_daily;
create policy quantanamo_worker_select on public.paper_rule_daily
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.paper_rule_daily;
create policy quantanamo_worker_insert on public.paper_rule_daily
  for insert to quantanamo_worker with check (source = 'quantanamo_paper_signals');
drop policy if exists quantanamo_worker_update on public.paper_rule_daily;
create policy quantanamo_worker_update on public.paper_rule_daily
  for update to quantanamo_worker
  using (true)
  with check (source = 'quantanamo_paper_signals');
drop policy if exists ledger_operator_select on public.paper_rule_daily;
create policy ledger_operator_select on public.paper_rule_daily
  for select to authenticated using ((select public.is_ledger_operator()));

create or replace function public.upsert_paper_rule_daily(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_seen integer := 0;
  v_written integer := 0;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  if jsonb_typeof(p->'rows') <> 'array' then
    raise exception 'refusal:paper_rule: rows must be an array' using errcode = '22023';
  end if;

  with incoming as (
    select
      btrim(r.rule_id) as rule_id,
      btrim(r.session_date) as session_date,
      btrim(r.signals_n) as signals_n,
      nullif(btrim(r.paper_return), '') as paper_return,
      nullif(btrim(r.cumulative_return), '') as cumulative_return,
      nullif(btrim(r.holdout_flag), '') as holdout_flag
    from jsonb_to_recordset(p->'rows') as r(
      rule_id text, session_date text, signals_n text, paper_return text,
      cumulative_return text, holdout_flag text
    )
  ),
  clean as (
    select distinct on (rule_id, session_date::date)
      rule_id,
      session_date::date as session_date,
      signals_n::integer as signals_n,
      paper_return::numeric as paper_return,
      cumulative_return::numeric as cumulative_return,
      case lower(holdout_flag)
        when 'true' then true
        when 'false' then false
        else null
      end as holdout_flag
    from incoming
    where rule_id <> ''
      and session_date ~ '^\d{4}-\d{2}-\d{2}$'
      and signals_n ~ '^[0-9]+$'
      and (paper_return is null or paper_return ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (cumulative_return is null or cumulative_return ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (holdout_flag is null or lower(holdout_flag) in ('true', 'false'))
    order by rule_id, session_date::date
  ),
  upserted as (
    insert into public.paper_rule_daily as d (
      rule_id, session_date, signals_n, paper_return, cumulative_return, holdout_flag, source
    )
    select c.rule_id, c.session_date, c.signals_n, c.paper_return, c.cumulative_return, c.holdout_flag, 'quantanamo_paper_signals'
    from clean c
    on conflict (rule_id, session_date) do update
      set signals_n = excluded.signals_n,
          paper_return = excluded.paper_return,
          cumulative_return = excluded.cumulative_return,
          holdout_flag = excluded.holdout_flag,
          source = excluded.source
      where d.signals_n is distinct from excluded.signals_n
         or d.paper_return is distinct from excluded.paper_return
         or d.cumulative_return is distinct from excluded.cumulative_return
         or d.holdout_flag is distinct from excluded.holdout_flag
    returning 1
  )
  select
    (select count(*)::integer from clean),
    (select count(*)::integer from upserted)
  into v_seen, v_written;

  return jsonb_build_object('seen', v_seen, 'written', v_written);
end;
$$;

comment on function public.upsert_paper_rule_daily(jsonb) is
  'Idempotent paper-rule days. Does not turn a null return into zero.';

revoke all on function public.upsert_paper_rule_daily(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_paper_rule_daily(jsonb)
  to quantanamo_worker, service_role;

-- Read path used by paper_rule_daily.py. Adds meta so holdout_flag can be
-- copied when a signal already stored it. Still no grant to the other roles.
create or replace function public.steward_paper_signals(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_since date;
  v_rows jsonb;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  v_since := coalesce((p->>'since')::date, current_date - 60);
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'session_date', s.session_date,
    'rule_id', s.rule_id,
    'symbol', s.symbol,
    'action', s.action,
    'paper_price', s.paper_price,
    'price_source', s.price_source,
    'note', s.note,
    'meta', s.meta,
    'recorded_at', s.recorded_at
  ) order by s.session_date, s.rule_id, s.symbol), '[]'::jsonb)
    into v_rows
  from public.quantanamo_paper_signals s
  where s.session_date >= v_since
    and (nullif(btrim(coalesce(p->>'rule_id', '')), '') is null or s.rule_id = p->>'rule_id');
  return jsonb_build_object('ok', true, 'rows', v_rows);
end;
$$;

comment on function public.steward_paper_signals(jsonb) is
  'Read paper signals since a date, including meta. Does not place an order.';

revoke all on function public.steward_paper_signals(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_paper_signals(jsonb)
  to quantanamo_worker, service_role;
