-- Paper signals for the phase-3 forward tracker. Measurement only.
-- No order is placed. A missing close is stored as null.
-- security invoker. search_path is empty.

create table if not exists public.quantanamo_paper_signals (
  id bigint generated always as identity primary key,
  session_date date not null,
  rule_id text not null,
  symbol text not null,
  action text not null,
  paper_price numeric,
  price_source text,
  note text,
  meta jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now(),
  constraint quantanamo_paper_signals_action_check check (action in ('buy', 'sell', 'flat')),
  constraint quantanamo_paper_signals_price_check check (paper_price is null or paper_price > 0),
  constraint quantanamo_paper_signals_row_check check (
    (action = 'flat' and symbol = 'FLAT' and paper_price is null)
    or (
      action in ('buy', 'sell')
      and symbol <> 'PLTR'
      and symbol <> 'FLAT'
      and symbol ~ '^[A-Z][A-Z0-9.]{0,9}$'
    )
  ),
  constraint quantanamo_paper_signals_one unique (session_date, rule_id, symbol, action)
);

comment on table public.quantanamo_paper_signals is
  'Paper buys, sells, and flat days for locked phase-3 rules. Not a live order. PLTR cannot be a buy or a sell.';

alter table public.quantanamo_paper_signals enable row level security;

revoke all on table public.quantanamo_paper_signals
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select, insert on table public.quantanamo_paper_signals to quantanamo_worker, service_role;

-- quantanamo_worker does not bypass RLS. The functions are security invoker,
-- so the worker needs these two policies or every insert and read fails.
-- No update or delete policy. No policy for any other role.
drop policy if exists quantanamo_worker_select on public.quantanamo_paper_signals;
create policy quantanamo_worker_select on public.quantanamo_paper_signals
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.quantanamo_paper_signals;
create policy quantanamo_worker_insert on public.quantanamo_paper_signals
  for insert to quantanamo_worker with check (true);

revoke all on sequence public.quantanamo_paper_signals_id_seq
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant usage, select on sequence public.quantanamo_paper_signals_id_seq
  to quantanamo_worker, service_role;

create or replace function public.steward_record_paper_signal(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_day date;
  v_rule text;
  v_symbol text;
  v_action text;
  v_price numeric;
  v_id bigint;
  v_new boolean := false;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  v_day := (p->>'session_date')::date;
  v_rule := btrim(coalesce(p->>'rule_id', ''));
  v_action := btrim(coalesce(p->>'action', ''));
  v_symbol := upper(btrim(coalesce(p->>'symbol', '')));
  if v_day is null or v_rule = '' or v_action not in ('buy', 'sell', 'flat') then
    raise exception 'refusal:paper: session_date, rule_id, and action are required' using errcode = '22023';
  end if;
  if v_symbol = 'PLTR' then
    raise exception 'refusal:paper: PLTR is not a paper signal' using errcode = '22023';
  end if;
  if p ? 'paper_price' and p->>'paper_price' is not null and btrim(p->>'paper_price') <> '' then
    v_price := (p->>'paper_price')::numeric;
    if v_price <= 0 then
      raise exception 'refusal:paper: price must be positive' using errcode = '22023';
    end if;
  end if;
  insert into public.quantanamo_paper_signals (
    session_date, rule_id, symbol, action, paper_price, price_source, note, meta
  ) values (
    v_day, v_rule, v_symbol, v_action, v_price,
    nullif(btrim(coalesce(p->>'price_source', '')), ''),
    nullif(btrim(coalesce(p->>'note', '')), ''),
    coalesce(p->'meta', '{}'::jsonb)
  )
  on conflict (session_date, rule_id, symbol, action) do nothing
  returning id into v_id;
  v_new := v_id is not null;
  if v_id is null then
    select id into v_id
    from public.quantanamo_paper_signals
    where session_date = v_day and rule_id = v_rule and symbol = v_symbol and action = v_action;
  end if;
  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'replayed', not v_new,
    'session_date', v_day,
    'rule_id', v_rule,
    'symbol', v_symbol,
    'action', v_action
  );
end;
$$;

comment on function public.steward_record_paper_signal(jsonb) is
  'Insert one paper signal. A second write of the same day, rule, symbol, and action changes nothing. Does not place an order. Refuses PLTR.';

revoke all on function public.steward_record_paper_signal(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_record_paper_signal(jsonb)
  to quantanamo_worker, service_role;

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
  'Read paper signals since a date. Does not place an order.';

revoke all on function public.steward_paper_signals(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_paper_signals(jsonb)
  to quantanamo_worker, service_role;
