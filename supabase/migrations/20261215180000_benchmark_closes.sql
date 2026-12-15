-- Official benchmark closes. One row per symbol and session. No filled gaps.
-- The public phone reads this through the desk bundle (service role), not as
-- desk_public_reader. That role is not granted here.
-- security invoker. search_path is empty.

create table if not exists public.benchmark_closes (
  symbol text not null,
  session_date date not null,
  close numeric not null,
  source text not null,
  fetched_at timestamptz not null default pg_catalog.now(),
  primary key (symbol, session_date),
  constraint benchmark_closes_symbol_check check (symbol = 'SPY'),
  constraint benchmark_closes_close_check check (close > 0),
  constraint benchmark_closes_source_check check (source = 'yahoo_chart')
);

comment on table public.benchmark_closes is
  'Official daily closes for a benchmark. SPY only. Missing sessions are absent, never interpolated.';

alter table public.benchmark_closes enable row level security;

revoke all on table public.benchmark_closes
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;

grant select on table public.benchmark_closes to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.benchmark_closes to quantanamo_worker, service_role;

drop policy if exists quantanamo_worker_select on public.benchmark_closes;
create policy quantanamo_worker_select on public.benchmark_closes
  for select to quantanamo_worker using (true);

drop policy if exists quantanamo_worker_insert on public.benchmark_closes;
create policy quantanamo_worker_insert on public.benchmark_closes
  for insert to quantanamo_worker
  with check (symbol = 'SPY' and source = 'yahoo_chart' and close > 0);

drop policy if exists quantanamo_worker_update on public.benchmark_closes;
create policy quantanamo_worker_update on public.benchmark_closes
  for update to quantanamo_worker
  using (symbol = 'SPY')
  with check (symbol = 'SPY' and source = 'yahoo_chart' and close > 0);

drop policy if exists ledger_operator_select on public.benchmark_closes;
create policy ledger_operator_select on public.benchmark_closes
  for select to authenticated
  using ((select public.is_ledger_operator()) and symbol = 'SPY');

create or replace function public.upsert_benchmark_closes(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_symbol text;
  v_source text;
  v_seen integer := 0;
  v_written integer := 0;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;

  v_symbol := upper(btrim(coalesce(p->>'symbol', '')));
  v_source := btrim(coalesce(p->>'source', ''));
  if v_symbol <> 'SPY' then
    raise exception 'refusal:benchmark: symbol must be SPY' using errcode = '22023';
  end if;
  if v_source <> 'yahoo_chart' then
    raise exception 'refusal:benchmark: source must be yahoo_chart' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'rows') <> 'array' then
    raise exception 'refusal:benchmark: rows must be an array' using errcode = '22023';
  end if;

  with incoming as (
    select btrim(r.session_date) as session_date, btrim(r.close) as close
    from jsonb_to_recordset(p->'rows') as r(session_date text, close text)
  ),
  clean as (
    select distinct on (session_date::date)
      session_date::date as session_date,
      close::numeric as close
    from incoming
    where session_date ~ '^\d{4}-\d{2}-\d{2}$'
      and close ~ '^[0-9]+(\.[0-9]+)?$'
      and close::numeric > 0
    order by session_date::date, close::numeric
  ),
  upserted as (
    insert into public.benchmark_closes as b (symbol, session_date, close, source, fetched_at)
    select v_symbol, c.session_date, c.close, v_source, pg_catalog.now()
    from clean c
    on conflict (symbol, session_date) do update
      set close = excluded.close,
          source = excluded.source,
          fetched_at = excluded.fetched_at
      where b.close is distinct from excluded.close
         or b.source is distinct from excluded.source
    returning 1
  )
  select
    (select count(*)::integer from clean),
    (select count(*)::integer from upserted)
  into v_seen, v_written;

  return jsonb_build_object('symbol', v_symbol, 'seen', v_seen, 'written', v_written);
end;
$$;

comment on function public.upsert_benchmark_closes(jsonb) is
  'Idempotent SPY official closes from Yahoo. Skips non-positive or undated rows. Does not fill gaps.';

revoke all on function public.upsert_benchmark_closes(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_benchmark_closes(jsonb)
  to quantanamo_worker, service_role;
