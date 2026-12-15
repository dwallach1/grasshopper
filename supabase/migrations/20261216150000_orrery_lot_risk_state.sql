-- Current ratchet and line for a QUANTANAMO lot, plus one log row per change.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.
-- Stage names: none = 0, cost = 1, trail = 2, half_sold = 3.

create table if not exists public.lot_risk_state (
  lot_id uuid primary key references public.position_episodes (id) on delete cascade,
  symbol text not null,
  ratchet_stage text not null,
  line_price numeric,
  line_reason text,
  high_water_price numeric,
  risk_to_stop_usd numeric,
  is_earnings_hold boolean,
  seat_index smallint,
  changed_at timestamptz not null default pg_catalog.now(),
  source text not null,
  constraint lot_risk_state_stage_check check (ratchet_stage in ('none', 'cost', 'trail', 'half_sold')),
  constraint lot_risk_state_reason_check check (line_reason is null or line_reason in ('structural', 'cost', 'trail')),
  constraint lot_risk_state_line_check check (line_price is null or line_price > 0),
  constraint lot_risk_state_high_check check (high_water_price is null or high_water_price > 0),
  constraint lot_risk_state_seat_check check (seat_index is null or seat_index >= 0),
  constraint lot_risk_state_source_check check (source = 'yahoo_chart')
);

comment on table public.lot_risk_state is
  'Latest ratchet stage and line for a QUANTANAMO lot. is_earnings_hold is null when no earnings row is stored. seat_index stays null until a seat is stored. risk_to_stop_usd is null when size or the line is unknown. Never a guessed zero.';

create table if not exists public.lot_risk_state_log (
  lot_id uuid not null references public.position_episodes (id) on delete cascade,
  session_date date not null,
  symbol text not null,
  ratchet_stage text not null,
  line_price numeric,
  line_reason text,
  high_water_price numeric,
  source text not null,
  recorded_at timestamptz not null default pg_catalog.now(),
  primary key (lot_id, session_date),
  constraint lot_risk_state_log_stage_check check (ratchet_stage in ('none', 'cost', 'trail', 'half_sold')),
  constraint lot_risk_state_log_reason_check check (line_reason is null or line_reason in ('structural', 'cost', 'trail')),
  constraint lot_risk_state_log_line_check check (line_price is null or line_price > 0),
  constraint lot_risk_state_log_high_check check (high_water_price is null or high_water_price > 0),
  constraint lot_risk_state_log_source_check check (source = 'yahoo_chart')
);

comment on table public.lot_risk_state_log is
  'One row on each session the stage or the line changed. Sessions with no change are absent. The line that day is the line in force, not a filled path.';

alter table public.lot_risk_state enable row level security;
alter table public.lot_risk_state_log enable row level security;

revoke all on table public.lot_risk_state
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
revoke all on table public.lot_risk_state_log
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;

grant select on table public.lot_risk_state to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.lot_risk_state to quantanamo_worker, service_role;
grant select, insert, update on table public.lot_risk_state_log to quantanamo_worker, service_role;
grant select on table public.lot_risk_state_log to authenticated;

drop policy if exists quantanamo_worker_select on public.lot_risk_state;
create policy quantanamo_worker_select on public.lot_risk_state
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.lot_risk_state;
create policy quantanamo_worker_insert on public.lot_risk_state
  for insert to quantanamo_worker
  with check (source = 'yahoo_chart' and ratchet_stage in ('none', 'cost', 'trail', 'half_sold'));
drop policy if exists quantanamo_worker_update on public.lot_risk_state;
create policy quantanamo_worker_update on public.lot_risk_state
  for update to quantanamo_worker
  using (true)
  with check (source = 'yahoo_chart' and ratchet_stage in ('none', 'cost', 'trail', 'half_sold'));
drop policy if exists ledger_operator_select on public.lot_risk_state;
create policy ledger_operator_select on public.lot_risk_state
  for select to authenticated using ((select public.is_ledger_operator()));

drop policy if exists quantanamo_worker_select on public.lot_risk_state_log;
create policy quantanamo_worker_select on public.lot_risk_state_log
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.lot_risk_state_log;
create policy quantanamo_worker_insert on public.lot_risk_state_log
  for insert to quantanamo_worker
  with check (source = 'yahoo_chart' and ratchet_stage in ('none', 'cost', 'trail', 'half_sold'));
drop policy if exists quantanamo_worker_update on public.lot_risk_state_log;
create policy quantanamo_worker_update on public.lot_risk_state_log
  for update to quantanamo_worker
  using (true)
  with check (source = 'yahoo_chart' and ratchet_stage in ('none', 'cost', 'trail', 'half_sold'));
drop policy if exists ledger_operator_select on public.lot_risk_state_log;
create policy ledger_operator_select on public.lot_risk_state_log
  for select to authenticated using ((select public.is_ledger_operator()));

create or replace function public.upsert_lot_risk_state(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_state integer := 0;
  v_logged integer := 0;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  if jsonb_typeof(p->'state') <> 'object' then
    raise exception 'refusal:lot_risk: state must be an object' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'log') <> 'array' then
    raise exception 'refusal:lot_risk: log must be an array' using errcode = '22023';
  end if;

  with state_row as (
    select
      btrim(p->'state'->>'lot_id') as lot_id,
      upper(btrim(coalesce(p->'state'->>'symbol', ''))) as symbol,
      btrim(coalesce(p->'state'->>'ratchet_stage', '')) as ratchet_stage,
      nullif(btrim(coalesce(p->'state'->>'line_price', '')), '') as line_price,
      nullif(btrim(coalesce(p->'state'->>'line_reason', '')), '') as line_reason,
      nullif(btrim(coalesce(p->'state'->>'high_water_price', '')), '') as high_water_price,
      nullif(btrim(coalesce(p->'state'->>'risk_to_stop_usd', '')), '') as risk_to_stop_usd,
      nullif(btrim(coalesce(p->'state'->>'is_earnings_hold', '')), '') as is_earnings_hold
  ),
  clean as (
    select
      lot_id::uuid as lot_id,
      symbol,
      ratchet_stage,
      line_price::numeric as line_price,
      line_reason,
      high_water_price::numeric as high_water_price,
      risk_to_stop_usd::numeric as risk_to_stop_usd,
      case lower(is_earnings_hold)
        when 'true' then true
        when 'false' then false
        else null
      end as is_earnings_hold
    from state_row
    where lot_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      and symbol ~ '^[A-Z][A-Z0-9.]{0,9}$'
      and ratchet_stage in ('none', 'cost', 'trail', 'half_sold')
      and (line_price is null or line_price ~ '^[0-9]+(\.[0-9]+)?$')
      and (line_reason is null or line_reason in ('structural', 'cost', 'trail'))
      and (high_water_price is null or high_water_price ~ '^[0-9]+(\.[0-9]+)?$')
      and (risk_to_stop_usd is null or risk_to_stop_usd ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (is_earnings_hold is null or lower(is_earnings_hold) in ('true', 'false'))
  ),
  upserted as (
    insert into public.lot_risk_state as s (
      lot_id, symbol, ratchet_stage, line_price, line_reason, high_water_price,
      risk_to_stop_usd, is_earnings_hold, seat_index, changed_at, source
    )
    select
      c.lot_id, pe.symbol, c.ratchet_stage, c.line_price, c.line_reason, c.high_water_price,
      c.risk_to_stop_usd, c.is_earnings_hold, null, pg_catalog.now(), 'yahoo_chart'
    from clean c
    join public.position_episodes pe on pe.id = c.lot_id and pe.symbol = c.symbol
    on conflict (lot_id) do update
      set symbol = excluded.symbol,
          ratchet_stage = excluded.ratchet_stage,
          line_price = excluded.line_price,
          line_reason = excluded.line_reason,
          high_water_price = excluded.high_water_price,
          risk_to_stop_usd = excluded.risk_to_stop_usd,
          is_earnings_hold = excluded.is_earnings_hold,
          changed_at = excluded.changed_at,
          source = excluded.source
      where s.ratchet_stage is distinct from excluded.ratchet_stage
         or s.line_price is distinct from excluded.line_price
         or s.line_reason is distinct from excluded.line_reason
         or s.high_water_price is distinct from excluded.high_water_price
         or s.risk_to_stop_usd is distinct from excluded.risk_to_stop_usd
         or s.is_earnings_hold is distinct from excluded.is_earnings_hold
    returning 1
  )
  select count(*)::integer from upserted into v_state;

  with incoming as (
    select
      btrim(r.lot_id) as lot_id,
      upper(btrim(r.symbol)) as symbol,
      btrim(r.session_date) as session_date,
      btrim(r.ratchet_stage) as ratchet_stage,
      nullif(btrim(r.line_price), '') as line_price,
      nullif(btrim(r.line_reason), '') as line_reason,
      nullif(btrim(r.high_water_price), '') as high_water_price
    from jsonb_to_recordset(p->'log') as r(
      lot_id text, symbol text, session_date text, ratchet_stage text,
      line_price text, line_reason text, high_water_price text
    )
  ),
  clean as (
    select distinct on (lot_id::uuid, session_date::date)
      lot_id::uuid as lot_id,
      symbol,
      session_date::date as session_date,
      ratchet_stage,
      line_price::numeric as line_price,
      line_reason,
      high_water_price::numeric as high_water_price
    from incoming
    where lot_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      and symbol ~ '^[A-Z][A-Z0-9.]{0,9}$'
      and session_date ~ '^\d{4}-\d{2}-\d{2}$'
      and ratchet_stage in ('none', 'cost', 'trail', 'half_sold')
      and (line_price is null or line_price ~ '^[0-9]+(\.[0-9]+)?$')
      and (line_reason is null or line_reason in ('structural', 'cost', 'trail'))
      and (high_water_price is null or high_water_price ~ '^[0-9]+(\.[0-9]+)?$')
    order by lot_id::uuid, session_date::date
  ),
  logged as (
    insert into public.lot_risk_state_log as g (
      lot_id, session_date, symbol, ratchet_stage, line_price, line_reason, high_water_price, source
    )
    select c.lot_id, c.session_date, pe.symbol, c.ratchet_stage, c.line_price, c.line_reason, c.high_water_price, 'yahoo_chart'
    from clean c
    join public.position_episodes pe on pe.id = c.lot_id and pe.symbol = c.symbol
    on conflict (lot_id, session_date) do update
      set ratchet_stage = excluded.ratchet_stage,
          line_price = excluded.line_price,
          line_reason = excluded.line_reason,
          high_water_price = excluded.high_water_price,
          source = excluded.source,
          recorded_at = pg_catalog.now()
      where g.ratchet_stage is distinct from excluded.ratchet_stage
         or g.line_price is distinct from excluded.line_price
         or g.line_reason is distinct from excluded.line_reason
         or g.high_water_price is distinct from excluded.high_water_price
    returning 1
  )
  select count(*)::integer from logged into v_logged;

  return jsonb_build_object('state_written', v_state, 'log_written', v_logged);
end;
$$;

comment on function public.upsert_lot_risk_state(jsonb) is
  'Writes the current ratchet row and change-log sessions. seat_index is left null. A repeated unchanged log row is not rewritten. Does not invent a hold or a seat.';

revoke all on function public.upsert_lot_risk_state(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_lot_risk_state(jsonb)
  to quantanamo_worker, service_role;
