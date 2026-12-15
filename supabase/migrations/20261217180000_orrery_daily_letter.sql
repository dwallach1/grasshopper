-- One letter per steward per session. Numbers are copied from book_daily_state.
-- The caller cannot supply the numbers. A missing book row leaves numbers null.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

create table if not exists public.daily_letter (
  steward text not null,
  session_date date not null,
  body text not null,
  numbers jsonb,
  run_id text,
  published_at timestamptz,
  source text not null default 'routine',
  created_at timestamptz not null default pg_catalog.now(),
  search tsvector generated always as (to_tsvector('english', body)) stored,
  primary key (steward, session_date),
  constraint daily_letter_steward_check check (steward = 'quantanamo'),
  constraint daily_letter_body_check check (char_length(body) between 1 and 1600),
  constraint daily_letter_numbers_check check (numbers is null or jsonb_typeof(numbers) = 'object'),
  constraint daily_letter_source_check check (source = 'routine')
);

comment on table public.daily_letter is
  'End-of-day letter written by a routine. numbers is the book_daily_state row for that session, or null when that row is not stored. The body is the routine text, never a backfilled invention.';

create index if not exists daily_letter_search_idx on public.daily_letter using gin (search);

alter table public.daily_letter enable row level security;

revoke all on table public.daily_letter
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select on table public.daily_letter to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.daily_letter to quantanamo_worker, service_role;

drop policy if exists quantanamo_worker_select on public.daily_letter;
create policy quantanamo_worker_select on public.daily_letter
  for select to quantanamo_worker using (steward = 'quantanamo');
drop policy if exists quantanamo_worker_insert on public.daily_letter;
create policy quantanamo_worker_insert on public.daily_letter
  for insert to quantanamo_worker with check (steward = 'quantanamo' and source = 'routine');
drop policy if exists quantanamo_worker_update on public.daily_letter;
create policy quantanamo_worker_update on public.daily_letter
  for update to quantanamo_worker
  using (steward = 'quantanamo')
  with check (steward = 'quantanamo' and source = 'routine');
drop policy if exists ledger_operator_select on public.daily_letter;
create policy ledger_operator_select on public.daily_letter
  for select to authenticated using ((select public.is_ledger_operator()));

create or replace function public.append_daily_letter(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_day date;
  v_body text;
  v_numbers jsonb;
  v_run text;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  if coalesce(p->>'steward', 'quantanamo') <> 'quantanamo' then
    raise exception 'refusal:letter: steward must be quantanamo' using errcode = '22023';
  end if;
  begin
    v_day := (p->>'session_date')::date;
  exception when others then
    raise exception 'refusal:letter: session_date is required' using errcode = '22023';
  end;
  v_body := btrim(coalesce(p->>'body', ''));
  if char_length(v_body) < 1 or char_length(v_body) > 1600 then
    raise exception 'refusal:letter: body must be 1 to 1600 characters' using errcode = '22023';
  end if;
  v_run := nullif(btrim(coalesce(p->>'run_id', '')), '');
  select jsonb_build_object(
    'nav', b.nav,
    'cash', b.cash,
    'deployed_pct', b.deployed_pct,
    'open_risk', b.open_risk,
    'hwm', b.hwm,
    'drawdown_pct', b.drawdown_pct,
    'realized_pnl_day', b.realized_pnl_day,
    'spy_close', b.spy_close,
    'as_of', b.as_of
  )
    into v_numbers
  from public.book_daily_state b
  where b.steward = 'quantanamo'
    and b.session_date = v_day;

  insert into public.daily_letter as letter (steward, session_date, body, numbers, run_id, published_at, source)
  values ('quantanamo', v_day, v_body, v_numbers, v_run, pg_catalog.now(), 'routine')
  on conflict (steward, session_date) do update
    set body = excluded.body,
        numbers = excluded.numbers,
        run_id = excluded.run_id,
        published_at = excluded.published_at
    where letter.body is distinct from excluded.body
       or letter.numbers is distinct from excluded.numbers
       or letter.run_id is distinct from excluded.run_id;

  return jsonb_build_object(
    'steward', 'quantanamo',
    'session_date', v_day,
    'numbers_stored', v_numbers is not null
  );
end;
$$;

comment on function public.append_daily_letter(jsonb) is
  'Writes the routine letter. numbers are read from book_daily_state for that session. A caller-supplied numbers object is ignored. Null book fields stay null.';

revoke all on function public.append_daily_letter(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.append_daily_letter(jsonb)
  to quantanamo_worker, service_role;

-- Search stored letter text as well as narration. Still service_role only.
create or replace function public.desk_text_search(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_q text := left(btrim(coalesce(p->>'q', '')), 80);
  v_limit integer := least(coalesce((p->>'limit')::integer, 20), 40);
  v_query tsquery;
begin
  if v_q = '' or char_length(v_q) < 2 then
    return '[]'::jsonb;
  end if;
  v_query := plainto_tsquery('english', v_q);
  if v_query is null or numnode(v_query) = 0 then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'source', hit.source,
      'row_id', hit.row_id,
      'as_of', hit.as_of,
      'text', hit.text,
      'symbol', hit.symbol
    ) order by hit.rank desc, hit.as_of desc)
    from (
      select source, row_id, as_of, text, symbol, rank
      from (
        select
          'agent_narration'::text as source,
          n.id::text as row_id,
          n.ts as as_of,
          n.text,
          n.symbol,
          ts_rank(n.search, v_query) as rank
        from public.agent_narration n
        where n.published and n.search @@ v_query
        union all
        select
          'daily_letter'::text,
          letter.session_date::text,
          coalesce(letter.published_at, letter.created_at),
          letter.body,
          null::text,
          ts_rank(letter.search, v_query)
        from public.daily_letter letter
        where letter.search @@ v_query
      ) found
      order by rank desc, as_of desc
      limit v_limit
    ) hit
  ), '[]'::jsonb);
end;
$$;

comment on function public.desk_text_search(jsonb) is
  'Full-text search over stored narration and letter text. An empty query or no match returns []. Does not compose an answer.';

revoke all on function public.desk_text_search(jsonb)
  from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker;
grant execute on function public.desk_text_search(jsonb) to service_role;
