-- One official session per open QUANTANAMO lot. Missing sessions are absent.
-- Day change, distance, and P/L are null when the inputs are not stored.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

create table if not exists public.lot_daily_marks (
  lot_id uuid not null references public.position_episodes (id) on delete cascade,
  symbol text not null,
  session_date date not null,
  open numeric,
  high numeric,
  low numeric,
  close numeric not null,
  prev_close numeric,
  day_change_pct numeric,
  distance_to_stop_pct numeric,
  unrealized_pnl numeric,
  risk_to_stop numeric,
  quantity numeric,
  ratchet_stage text not null,
  line_price numeric,
  source text not null,
  fetched_at timestamptz not null default pg_catalog.now(),
  primary key (lot_id, session_date),
  constraint lot_daily_marks_close_check check (close > 0),
  constraint lot_daily_marks_open_check check (open is null or open > 0),
  constraint lot_daily_marks_high_check check (high is null or high > 0),
  constraint lot_daily_marks_low_check check (low is null or low > 0),
  constraint lot_daily_marks_prev_check check (prev_close is null or prev_close > 0),
  constraint lot_daily_marks_line_check check (line_price is null or line_price > 0),
  constraint lot_daily_marks_qty_check check (quantity is null or quantity > 0),
  constraint lot_daily_marks_stage_check check (ratchet_stage in ('none', 'cost', 'trail', 'half_sold')),
  constraint lot_daily_marks_source_check check (source = 'yahoo_chart'),
  constraint lot_daily_marks_ohlc_check check (
    (high is null or low is null or high >= low)
    and (high is null or high >= close)
    and (low is null or low <= close)
  )
);

comment on table public.lot_daily_marks is
  'Official Yahoo session for a QUANTANAMO lot while it was open. A missing close is no row. Nothing is interpolated. ratchet_stage none/cost/trail/half_sold is the shadow ratchet in force that session (0/1/2/3), judged before that close raises the line. day_change_pct and distance_to_stop_pct are percent points. unrealized_pnl and risk_to_stop are null when size or the line is not known.';

comment on column public.lot_daily_marks.day_change_pct is
  'Percent points versus the previous official close. Null when that close is not in the chart. 1.5 means +1.5%.';

comment on column public.lot_daily_marks.distance_to_stop_pct is
  'Percent points of (close - line_price) / close. Null when the line is null. Negative means through the line.';

alter table public.lot_daily_marks enable row level security;

revoke all on table public.lot_daily_marks
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;

grant select on table public.lot_daily_marks to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.lot_daily_marks to quantanamo_worker, service_role;

create index if not exists lot_daily_marks_session_idx
  on public.lot_daily_marks (session_date desc, lot_id);

drop policy if exists quantanamo_worker_select on public.lot_daily_marks;
create policy quantanamo_worker_select on public.lot_daily_marks
  for select to quantanamo_worker using (true);

drop policy if exists quantanamo_worker_insert on public.lot_daily_marks;
create policy quantanamo_worker_insert on public.lot_daily_marks
  for insert to quantanamo_worker
  with check (source = 'yahoo_chart' and close > 0 and ratchet_stage in ('none', 'cost', 'trail', 'half_sold'));

drop policy if exists quantanamo_worker_update on public.lot_daily_marks;
create policy quantanamo_worker_update on public.lot_daily_marks
  for update to quantanamo_worker
  using (true)
  with check (source = 'yahoo_chart' and close > 0 and ratchet_stage in ('none', 'cost', 'trail', 'half_sold'));

drop policy if exists ledger_operator_select on public.lot_daily_marks;
create policy ledger_operator_select on public.lot_daily_marks
  for select to authenticated
  using ((select public.is_ledger_operator()));

create or replace function public.steward_lot_mark_inputs(p jsonb)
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
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'lot_id', pe.id,
      'symbol', pe.symbol,
      'status', pe.status,
      'quantity', pe.quantity,
      'average_cost', pe.average_cost,
      'opened_at', pe.opened_at,
      'closed_at', pe.closed_at,
      'invalidation_price', pe.invalidation_price,
      'earnings_report_date', em.report_date,
      'earnings_reported', em.reported,
      'fills', coalesce((
        select jsonb_agg(jsonb_build_object(
          'side', i.side,
          'quantity', f.quantity,
          'price', f.price,
          'executed_at', f.executed_at
        ) order by f.executed_at, f.id)
        from public.broker_fills f
        join public.trade_intents i on i.id = f.trade_intent_id
        where i.position_episode_id = pe.id
      ), '[]'::jsonb)
    ) order by pe.opened_at, pe.id)
    from public.position_episodes pe
    left join public.equity_implied_moves em on em.lot_id = pe.id
    where pe.status in ('open', 'closing', 'closed')
      and pe.opened_at is not null
  ), '[]'::jsonb);
end;
$$;

comment on function public.steward_lot_mark_inputs(jsonb) is
  'Open and closed QUANTANAMO lots, their fills, the stored line, and the earnings row when one exists. Read-only. Does not invent a price.';

revoke all on function public.steward_lot_mark_inputs(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_lot_mark_inputs(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.upsert_lot_daily_marks(p jsonb)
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
    raise exception 'refusal:lot_marks: rows must be an array' using errcode = '22023';
  end if;

  with incoming as (
    select
      btrim(r.lot_id) as lot_id,
      upper(btrim(r.symbol)) as symbol,
      btrim(r.session_date) as session_date,
      nullif(btrim(r.open), '') as open,
      nullif(btrim(r.high), '') as high,
      nullif(btrim(r.low), '') as low,
      btrim(r.close) as close,
      nullif(btrim(r.prev_close), '') as prev_close,
      nullif(btrim(r.day_change_pct), '') as day_change_pct,
      nullif(btrim(r.distance_to_stop_pct), '') as distance_to_stop_pct,
      nullif(btrim(r.unrealized_pnl), '') as unrealized_pnl,
      nullif(btrim(r.risk_to_stop), '') as risk_to_stop,
      nullif(btrim(r.quantity), '') as quantity,
      btrim(r.ratchet_stage) as ratchet_stage,
      nullif(btrim(r.line_price), '') as line_price
    from jsonb_to_recordset(p->'rows') as r(
      lot_id text, symbol text, session_date text, open text, high text, low text, close text,
      prev_close text, day_change_pct text, distance_to_stop_pct text, unrealized_pnl text,
      risk_to_stop text, quantity text, ratchet_stage text, line_price text
    )
  ),
  clean as (
    select distinct on (lot_id::uuid, session_date::date)
      lot_id::uuid as lot_id,
      symbol,
      session_date::date as session_date,
      open::numeric as open,
      high::numeric as high,
      low::numeric as low,
      close::numeric as close,
      prev_close::numeric as prev_close,
      day_change_pct::numeric as day_change_pct,
      distance_to_stop_pct::numeric as distance_to_stop_pct,
      unrealized_pnl::numeric as unrealized_pnl,
      risk_to_stop::numeric as risk_to_stop,
      quantity::numeric as quantity,
      ratchet_stage,
      line_price::numeric as line_price
    from incoming
    where lot_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      and symbol ~ '^[A-Z][A-Z0-9.]{0,9}$'
      and session_date ~ '^\d{4}-\d{2}-\d{2}$'
      and close ~ '^[0-9]+(\.[0-9]+)?$'
      and close::numeric > 0
      and ratchet_stage in ('none', 'cost', 'trail', 'half_sold')
      and (open is null or open ~ '^[0-9]+(\.[0-9]+)?$')
      and (high is null or high ~ '^[0-9]+(\.[0-9]+)?$')
      and (low is null or low ~ '^[0-9]+(\.[0-9]+)?$')
      and (prev_close is null or prev_close ~ '^[0-9]+(\.[0-9]+)?$')
      and (line_price is null or line_price ~ '^[0-9]+(\.[0-9]+)?$')
      and (quantity is null or quantity ~ '^[0-9]+(\.[0-9]+)?$')
      and (day_change_pct is null or day_change_pct ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (distance_to_stop_pct is null or distance_to_stop_pct ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (unrealized_pnl is null or unrealized_pnl ~ '^-?[0-9]+(\.[0-9]+)?$')
      and (risk_to_stop is null or risk_to_stop ~ '^-?[0-9]+(\.[0-9]+)?$')
    order by lot_id::uuid, session_date::date
  ),
  upserted as (
    insert into public.lot_daily_marks as m (
      lot_id, symbol, session_date, open, high, low, close, prev_close,
      day_change_pct, distance_to_stop_pct, unrealized_pnl, risk_to_stop, quantity,
      ratchet_stage, line_price, source, fetched_at
    )
    select
      c.lot_id, pe.symbol, c.session_date, c.open, c.high, c.low, c.close, c.prev_close,
      c.day_change_pct, c.distance_to_stop_pct, c.unrealized_pnl, c.risk_to_stop, c.quantity,
      c.ratchet_stage, c.line_price, 'yahoo_chart', pg_catalog.now()
    from clean c
    join public.position_episodes pe on pe.id = c.lot_id and pe.symbol = c.symbol
    where pe.status in ('open', 'closing', 'closed')
      and pe.opened_at is not null
      and c.session_date >= (pe.opened_at at time zone 'America/New_York')::date
      and (pe.closed_at is null or c.session_date <= (pe.closed_at at time zone 'America/New_York')::date)
      and (c.open is null or c.open > 0)
      and (c.high is null or c.high > 0)
      and (c.low is null or c.low > 0)
      and (c.prev_close is null or c.prev_close > 0)
      and (c.line_price is null or c.line_price > 0)
      and (c.quantity is null or c.quantity > 0)
      and (c.high is null or c.low is null or c.high >= c.low)
      and (c.high is null or c.high >= c.close)
      and (c.low is null or c.low <= c.close)
    on conflict (lot_id, session_date) do update
      set open = excluded.open,
          high = excluded.high,
          low = excluded.low,
          close = excluded.close,
          prev_close = excluded.prev_close,
          day_change_pct = excluded.day_change_pct,
          distance_to_stop_pct = excluded.distance_to_stop_pct,
          unrealized_pnl = excluded.unrealized_pnl,
          risk_to_stop = excluded.risk_to_stop,
          quantity = excluded.quantity,
          ratchet_stage = excluded.ratchet_stage,
          line_price = excluded.line_price,
          source = excluded.source,
          fetched_at = excluded.fetched_at
      where m.close is distinct from excluded.close
         or m.open is distinct from excluded.open
         or m.high is distinct from excluded.high
         or m.low is distinct from excluded.low
         or m.prev_close is distinct from excluded.prev_close
         or m.day_change_pct is distinct from excluded.day_change_pct
         or m.distance_to_stop_pct is distinct from excluded.distance_to_stop_pct
         or m.unrealized_pnl is distinct from excluded.unrealized_pnl
         or m.risk_to_stop is distinct from excluded.risk_to_stop
         or m.quantity is distinct from excluded.quantity
         or m.ratchet_stage is distinct from excluded.ratchet_stage
         or m.line_price is distinct from excluded.line_price
    returning 1
  )
  select
    (select count(*)::integer from clean),
    (select count(*)::integer from upserted)
  into v_seen, v_written;

  return jsonb_build_object('seen', v_seen, 'written', v_written);
end;
$$;

comment on function public.upsert_lot_daily_marks(jsonb) is
  'Idempotent official session marks. Skips a row whose close is missing, whose symbol is not the lot, or whose date is outside the lot. Does not fill gaps and does not coerce a missing P/L to zero.';

revoke all on function public.upsert_lot_daily_marks(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_lot_daily_marks(jsonb)
  to quantanamo_worker, service_role;
