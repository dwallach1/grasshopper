-- Normalized pass text copied from the stored reason, and official closes
-- one, five, and twenty sessions after a QUANTANAMO pass.
-- A session Yahoo did not print is not written.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

alter table public.decision_candidates
  add column if not exists pass_reason text;

alter table public.decision_candidates
  drop constraint if exists decision_candidates_pass_reason_check;

alter table public.decision_candidates
  add constraint decision_candidates_pass_reason_check
  check (pass_reason is null or char_length(pass_reason) between 1 and 280);

comment on column public.decision_candidates.pass_reason is
  'Whitespace-collapsed copy of the stored skip reason, at most 280 characters. Null when the decision has no reason. Not a new sentence.';

update public.decision_candidates
set pass_reason = left(regexp_replace(btrim(reason), '\s+', ' ', 'g'), 280)
where steward = 'quantanamo'
  and decision = 'skip'
  and pass_reason is null
  and nullif(btrim(reason), '') is not null;

create table if not exists public.decision_session_marks (
  decision_id uuid not null references public.decision_candidates (id) on delete cascade,
  sessions smallint not null,
  session_date date not null,
  close numeric not null,
  source text not null,
  observed_at timestamptz not null,
  primary key (decision_id, sessions),
  constraint decision_session_marks_n_check check (sessions in (1, 5, 20)),
  constraint decision_session_marks_close_check check (close > 0),
  constraint decision_session_marks_source_check check (source = 'yahoo_chart')
);

comment on table public.decision_session_marks is
  'Official close of the 1st, 5th, or 20th Yahoo session after a pass. Missing sessions are absent. This does not replace the scoring horizon mark.';

alter table public.decision_session_marks enable row level security;

revoke all on table public.decision_session_marks
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select on table public.decision_session_marks to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.decision_session_marks to quantanamo_worker, service_role;

drop policy if exists quantanamo_worker_select on public.decision_session_marks;
create policy quantanamo_worker_select on public.decision_session_marks
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.decision_session_marks;
create policy quantanamo_worker_insert on public.decision_session_marks
  for insert to quantanamo_worker with check (source = 'yahoo_chart' and close > 0 and sessions in (1, 5, 20));
drop policy if exists quantanamo_worker_update on public.decision_session_marks;
create policy quantanamo_worker_update on public.decision_session_marks
  for update to quantanamo_worker
  using (true)
  with check (source = 'yahoo_chart' and close > 0 and sessions in (1, 5, 20));
drop policy if exists ledger_operator_select on public.decision_session_marks;
create policy ledger_operator_select on public.decision_session_marks
  for select to authenticated using ((select public.is_ledger_operator()));

grant update (pass_reason) on table public.decision_candidates to quantanamo_worker;

drop policy if exists quantanamo_worker_pass_reason on public.decision_candidates;
create policy quantanamo_worker_pass_reason on public.decision_candidates
  for update to quantanamo_worker
  using (steward = 'quantanamo' and decision = 'skip')
  with check (steward = 'quantanamo' and decision = 'skip');

create or replace function public.steward_normalize_pass_reasons(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_written integer := 0;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  update public.decision_candidates
  set pass_reason = left(regexp_replace(btrim(reason), '\s+', ' ', 'g'), 280)
  where steward = 'quantanamo'
    and decision = 'skip'
    and nullif(btrim(reason), '') is not null
    and pass_reason is distinct from left(regexp_replace(btrim(reason), '\s+', ' ', 'g'), 280);
  get diagnostics v_written = row_count;
  return jsonb_build_object('written', v_written);
end;
$$;

comment on function public.steward_normalize_pass_reasons(jsonb) is
  'Copies the stored skip reason into pass_reason. Does not invent a reason when reason is null.';

revoke all on function public.steward_normalize_pass_reasons(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_normalize_pass_reasons(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.steward_pass_mark_inputs(p jsonb)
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
      'decision_id', c.id,
      'decided_at', c.decided_at,
      'instrument', c.instrument,
      'pass_reason', c.pass_reason
    ) order by c.decided_at, c.id)
    from public.decision_candidates c
    where c.steward = 'quantanamo'
      and c.decision = 'skip'
      and c.venue = 'equity'
      and nullif(btrim(coalesce(c.instrument, '')), '') is not null
  ), '[]'::jsonb);
end;
$$;

comment on function public.steward_pass_mark_inputs(jsonb) is
  'QUANTANAMO equity passes and the normalized reason. Read-only.';

revoke all on function public.steward_pass_mark_inputs(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_pass_mark_inputs(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.upsert_decision_session_marks(p jsonb)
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
    raise exception 'refusal:session_mark: rows must be an array' using errcode = '22023';
  end if;

  with incoming as (
    select
      btrim(r.decision_id) as decision_id,
      btrim(r.sessions) as sessions,
      btrim(r.session_date) as session_date,
      btrim(r.close) as close,
      btrim(r.observed_at) as observed_at
    from jsonb_to_recordset(p->'rows') as r(
      decision_id text, sessions text, session_date text, close text, observed_at text
    )
  ),
  clean as (
    select distinct on (decision_id::uuid, sessions::smallint)
      decision_id::uuid as decision_id,
      sessions::smallint as sessions,
      session_date::date as session_date,
      close::numeric as close,
      observed_at::timestamptz as observed_at
    from incoming
    where decision_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      and sessions in ('1', '5', '20')
      and session_date ~ '^\d{4}-\d{2}-\d{2}$'
      and close ~ '^[0-9]+(\.[0-9]+)?$'
      and close::numeric > 0
      and observed_at ~ '^\d{4}-\d{2}-\d{2}'
    order by decision_id::uuid, sessions::smallint
  ),
  upserted as (
    insert into public.decision_session_marks as m (
      decision_id, sessions, session_date, close, source, observed_at
    )
    select c.decision_id, c.sessions, c.session_date, c.close, 'yahoo_chart', c.observed_at
    from clean c
    join public.decision_candidates d on d.id = c.decision_id
    where d.steward = 'quantanamo'
      and d.decision = 'skip'
      and c.session_date > (d.decided_at at time zone 'America/New_York')::date
    on conflict (decision_id, sessions) do update
      set session_date = excluded.session_date,
          close = excluded.close,
          source = excluded.source,
          observed_at = excluded.observed_at
      where m.close is distinct from excluded.close
         or m.session_date is distinct from excluded.session_date
    returning 1
  )
  select
    (select count(*)::integer from clean),
    (select count(*)::integer from upserted)
  into v_seen, v_written;

  return jsonb_build_object('seen', v_seen, 'written', v_written);
end;
$$;

comment on function public.upsert_decision_session_marks(jsonb) is
  'Idempotent +1/+5/+20 official closes. Refuses a session on or before the pass. Does not fill a missing close.';

revoke all on function public.upsert_decision_session_marks(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.upsert_decision_session_marks(jsonb)
  to quantanamo_worker, service_role;
