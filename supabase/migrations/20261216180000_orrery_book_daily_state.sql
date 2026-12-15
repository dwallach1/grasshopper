-- One row per steward per session that has a stored snapshot.
-- Derived figures stay null when an input is missing. No filled sessions.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

create table if not exists public.book_daily_state (
  steward text not null,
  session_date date not null,
  nav numeric,
  cash numeric,
  deployed_pct numeric,
  open_risk numeric,
  hwm numeric,
  drawdown_pct numeric,
  open_lots jsonb,
  realized_pnl_day numeric,
  spy_close numeric,
  unit text not null,
  source text not null,
  as_of timestamptz not null,
  primary key (steward, session_date),
  constraint book_daily_state_steward_check check (steward in ('quantanamo', 'oddsborne', 'bandit')),
  constraint book_daily_state_nav_check check (nav is null or nav > 0),
  constraint book_daily_state_hwm_check check (hwm is null or hwm > 0),
  constraint book_daily_state_spy_check check (spy_close is null or spy_close > 0),
  constraint book_daily_state_drawdown_check check (drawdown_pct is null or drawdown_pct >= 0),
  constraint book_daily_state_unit_check check (unit in ('USD', 'SOL')),
  constraint book_daily_state_source_check check (source in ('account_snapshots', 'pm_pnl', 'meme_pnl')),
  constraint book_daily_state_lots_check check (open_lots is null or jsonb_typeof(open_lots) = 'array')
);

comment on table public.book_daily_state is
  'Last stored snapshot of a session. deployed_pct and drawdown_pct are percent points. open_risk is null unless every lot open that session has a stored risk. open_lots is null when no marks were stored. A day with no snapshot has no row.';

alter table public.book_daily_state enable row level security;

revoke all on table public.book_daily_state
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select on table public.book_daily_state to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.book_daily_state to quantanamo_worker, service_role;

create index if not exists book_daily_state_session_idx
  on public.book_daily_state (session_date desc, steward);

drop policy if exists quantanamo_worker_select on public.book_daily_state;
create policy quantanamo_worker_select on public.book_daily_state
  for select to quantanamo_worker using (steward = 'quantanamo');
drop policy if exists quantanamo_worker_insert on public.book_daily_state;
create policy quantanamo_worker_insert on public.book_daily_state
  for insert to quantanamo_worker with check (steward = 'quantanamo');
drop policy if exists quantanamo_worker_update on public.book_daily_state;
create policy quantanamo_worker_update on public.book_daily_state
  for update to quantanamo_worker
  using (steward = 'quantanamo')
  with check (steward = 'quantanamo');
drop policy if exists ledger_operator_select on public.book_daily_state;
create policy ledger_operator_select on public.book_daily_state
  for select to authenticated using ((select public.is_ledger_operator()));

create or replace function public.steward_book_daily_inputs(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'snapshots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'session_date', s.session_date,
        'snapshot_id', s.id,
        'observed_at', s.observed_at,
        'nav', s.total_value,
        'cash', s.cash,
        'equity_value', s.equity_value
      ) order by s.session_date)
      from (
        select distinct on ((observed_at at time zone 'America/New_York')::date)
          id,
          (observed_at at time zone 'America/New_York')::date as session_date,
          observed_at,
          total_value,
          cash,
          equity_value
        from public.account_snapshots
        where account_label ilike '%Agentic%'
        order by (observed_at at time zone 'America/New_York')::date, observed_at desc, id desc
      ) s
    ), '[]'::jsonb),
    'lots', coalesce((
      select jsonb_agg(jsonb_build_object(
        'lot_id', pe.id,
        'opened_at', pe.opened_at,
        'closed_at', pe.closed_at
      ) order by pe.opened_at, pe.id)
      from public.position_episodes pe
      where pe.status in ('open', 'closing', 'closed')
        and pe.opened_at is not null
    ), '[]'::jsonb),
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'session_date', m.session_date,
        'lot_id', m.lot_id,
        'symbol', m.symbol,
        'quantity', m.quantity,
        'close', m.close,
        'line_price', m.line_price,
        'ratchet_stage', m.ratchet_stage,
        'risk_to_stop', m.risk_to_stop
      ) order by m.session_date, m.lot_id)
      from public.lot_daily_marks m
    ), '[]'::jsonb),
    'spy', coalesce((
      select jsonb_agg(jsonb_build_object(
        'session_date', b.session_date,
        'close', b.close
      ) order by b.session_date)
      from public.benchmark_closes b
      where b.symbol = 'SPY'
    ), '[]'::jsonb),
    'outcomes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'closed_at', o.closed_at,
        'realized_pnl', o.realized_pnl,
        'unit', o.unit
      ) order by o.closed_at)
      from public.trade_outcomes o
      where o.steward = 'quantanamo'
        and o.unit = 'USD'
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.steward_book_daily_inputs(jsonb) is
  'Last Agentic snapshot of each New York date, lot windows, stored marks, SPY closes, and QUANTANAMO realized outcomes. The last snapshot is the latest observed_at, not an average. Read-only.';

revoke all on function public.steward_book_daily_inputs(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_book_daily_inputs(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.upsert_book_daily_state(p jsonb)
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
    raise exception 'refusal:book_daily: rows must be an array' using errcode = '22023';
  end if;

  with incoming as (
    select
      btrim(r.steward) as steward,
      btrim(r.session_date) as session_date,
      btrim(r.nav) as nav,
      nullif(btrim(r.cash), '') as cash,
      nullif(btrim(r.deployed_pct), '') as deployed_pct,
      nullif(btrim(r.open_risk), '') as open_risk,
      nullif(btrim(r.hwm), '') as hwm,
      nullif(btrim(r.drawdown_pct), '') as drawdown_pct,
      r.open_lots as open_lots,
      nullif(btrim(r.realized_pnl_day), '') as realized_pnl_day,
      nullif(btrim(r.spy_close), '') as spy_close,
      btrim(r.unit) as unit,
      btrim(r.source) as source,
      btrim(r.as_of) as as_of
    from jsonb_to_recordset(p->'rows') as r(
      steward text, session_date text, nav text, cash text, deployed_pct text, open_risk text,
      hwm text, drawdown_pct text, open_lots jsonb, realized_pnl_day text, spy_close text,
      unit text, source text, as_of text
    )
  ),
  clean as (
    select distinct on (steward, session_date::date)
      steward,
      session_date::date as session_date,
      nav::numeric as nav,
      cash::numeric as cash,
      deployed_pct::numeric as deployed_pct,
      open_risk::numeric as open_risk,
      hwm::numeric as hwm,
      drawdown_pct::numeric as drawdown_pct,
      case when jsonb_typeof(open_lots) = 'array' then open_lots else null end as open_lots,
      realized_pnl_day::numeric as realized_pnl_day,
      spy_close::numeric as spy_close,
      unit,
      source,
      as_of::timestamptz as as_of
    from incoming
    where steward = 'quantanamo'
      and session_date ~ '^\d{4}-\d{2}-\d{2}$'
      and nav ~ '^[0-9]+(\.[0-9]+)?$'
      and nav::numeric > 0
      and unit = 'USD'
      and source = 'account_snapshots'
      and as_of ~ '^\d{4}-\d{2}-\d{2}'
      and (cash is null or cash ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (deployed_pct is null or deployed_pct ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (open_risk is null or open_risk ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (hwm is null or hwm ~ '^[0-9]+(\.[0-9]+)?$')
      and (drawdown_pct is null or drawdown_pct ~ '^[0-9]+(\.[0-9]+)?$')
      and (realized_pnl_day is null or realized_pnl_day ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (spy_close is null or spy_close ~ '^[0-9]+(\.[0-9]+)?$')
    order by steward, session_date::date
  ),
  upserted as (
    insert into public.book_daily_state as b (
      steward, session_date, nav, cash, deployed_pct, open_risk, hwm, drawdown_pct,
      open_lots, realized_pnl_day, spy_close, unit, source, as_of
    )
    select
      c.steward, c.session_date, c.nav, c.cash, c.deployed_pct, c.open_risk, c.hwm, c.drawdown_pct,
      c.open_lots, c.realized_pnl_day, c.spy_close, c.unit, c.source, c.as_of
    from clean c
    where (c.hwm is null or c.hwm > 0)
      and (c.spy_close is null or c.spy_close > 0)
      and (c.drawdown_pct is null or c.drawdown_pct >= 0)
    on conflict (steward, session_date) do update
      set nav = excluded.nav,
          cash = excluded.cash,
          deployed_pct = excluded.deployed_pct,
          open_risk = excluded.open_risk,
          hwm = excluded.hwm,
          drawdown_pct = excluded.drawdown_pct,
          open_lots = excluded.open_lots,
          realized_pnl_day = excluded.realized_pnl_day,
          spy_close = excluded.spy_close,
          unit = excluded.unit,
          source = excluded.source,
          as_of = excluded.as_of
      where b.nav is distinct from excluded.nav
         or b.cash is distinct from excluded.cash
         or b.deployed_pct is distinct from excluded.deployed_pct
         or b.open_risk is distinct from excluded.open_risk
         or b.hwm is distinct from excluded.hwm
         or b.drawdown_pct is distinct from excluded.drawdown_pct
         or b.open_lots is distinct from excluded.open_lots
         or b.realized_pnl_day is distinct from excluded.realized_pnl_day
         or b.spy_close is distinct from excluded.spy_close
         or b.as_of is distinct from excluded.as_of
    returning 1
  )
  select
    (select count(*)::integer from clean),
    (select count(*)::integer from upserted)
  into v_seen, v_written;

  return jsonb_build_object('seen', v_seen, 'written', v_written);
end;
$$;

comment on function public.upsert_book_daily_state(jsonb) is
  'Idempotent QUANTANAMO session rows. A blank optional field stays null. Does not default a missing risk, letter number, or SPY close to zero.';

revoke all on function public.upsert_book_daily_state(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_book_daily_state(jsonb)
  to quantanamo_worker, service_role;
