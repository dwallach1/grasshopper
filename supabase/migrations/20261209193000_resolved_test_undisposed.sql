-- A lesson linked to a strategy test is not "waiting" once that test has
-- resolved. Waiting is queued or running. Killed, survived (the pass),
-- passed, retired, and lookahead_invalid are resolved. An open lesson on a
-- resolved test, not retired and not incorporated, needs a disposition:
-- retire_research_lesson, or keep_lesson_as_seed. This migration does not
-- update or retire any existing lesson row.
--
-- The grace is 3 New York calendar days after tested_at. Inside the grace
-- the lesson is still undisposed and listed. Past the grace it is a learning
-- gap: learning_gaps.resolved_test_undisposed is that count, and the sibling
-- column resolved_test_undisposed carries the count, the list, and gap.
-- A sentence is added to learning_stalls only once that count is above zero.
-- /api/health stays ok.

alter table public.research_lessons
  add column if not exists seed_kept_at timestamptz,
  add column if not exists seed_reason text,
  add column if not exists seed_requeue_test_id bigint;

alter table public.research_lessons
  drop constraint if exists research_lessons_seed_keep_check;

alter table public.research_lessons
  drop constraint if exists research_lessons_seed_requeue_test_fkey;

alter table public.research_lessons
  add constraint research_lessons_seed_keep_check
  check (
    (
      seed_kept_at is null
      and seed_reason is null
      and seed_requeue_test_id is null
    )
    or (
      seed_kept_at is not null
      and seed_reason is not null
      and char_length(btrim(seed_reason)) between 1 and 240
      and retired_at is null
    )
  );

alter table public.research_lessons
  add constraint research_lessons_seed_requeue_test_fkey
  foreign key (seed_requeue_test_id) references public.strategy_tests (id)
  on delete set null;

comment on column public.research_lessons.seed_kept_at is
  'When QUANTANAMO kept this open lesson as a seed instead of retiring it. Null until keep_lesson_as_seed. The row stays open.';

comment on column public.research_lessons.seed_reason is
  'Why the lesson stays open after keep_lesson_as_seed. Required when seed_kept_at is set. At most 240 characters.';

comment on column public.research_lessons.seed_requeue_test_id is
  'A queued or running strategy test named when the lesson was kept as a seed. Null when the reason alone is the disposition.';

-- Retire clears a seed mark in the same write. A retired lesson is not a seed.
create or replace function private.retire_research_lesson(
  p_lesson_id bigint,
  p_reason text,
  p_superseded_by bigint default null,
  p_test_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_claims text;
  v_reason text;
  v_lesson public.research_lessons%rowtype;
  v_retired_at timestamptz;
  v_replayed boolean := false;
  v_superseded_by bigint;
  v_test_id bigint;
begin
  v_claims := nullif(pg_catalog.current_setting('request.jwt.claims', true), '');
  v_role := coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    case when v_claims is not null then v_claims::jsonb->>'role' end,
    session_user
  );
  if v_role not in ('quantanamo_worker', 'service_role', 'postgres', 'supabase_admin') then
    raise exception 'not_steward' using errcode = '42501';
  end if;

  if p_lesson_id is null or p_lesson_id <= 0 then
    raise exception 'lesson_required' using errcode = '22023';
  end if;

  v_reason := lower(pg_catalog.btrim(coalesce(p_reason, '')));
  if v_reason not in ('superseded', 'killed_by_test', 'expired_seed') then
    raise exception 'retire_reason_invalid' using errcode = '22023';
  end if;

  if v_reason = 'superseded' then
    if p_superseded_by is null or p_superseded_by <= 0 or p_superseded_by = p_lesson_id then
      raise exception 'superseded_by_required' using errcode = '22023';
    end if;
    if p_test_id is not null then
      raise exception 'test_not_allowed' using errcode = '22023';
    end if;
    if not exists (select 1 from public.research_lessons where id = p_superseded_by) then
      raise exception 'superseded_lesson_not_found' using errcode = 'P0002';
    end if;
    if exists (
      select 1
      from public.research_lessons
      where id = p_superseded_by
        and superseded_by = p_lesson_id
    ) then
      raise exception 'supersede_cycle' using errcode = '22023';
    end if;
    v_superseded_by := p_superseded_by;
    v_test_id := null;
  elsif v_reason = 'killed_by_test' then
    if p_test_id is null or p_test_id <= 0 then
      raise exception 'test_required' using errcode = '22023';
    end if;
    if p_superseded_by is not null then
      raise exception 'superseded_by_not_allowed' using errcode = '22023';
    end if;
    if not exists (select 1 from public.strategy_tests where id = p_test_id) then
      raise exception 'test_not_found' using errcode = 'P0002';
    end if;
    v_superseded_by := null;
    v_test_id := p_test_id;
  else
    if p_superseded_by is not null or p_test_id is not null then
      raise exception 'retire_target_not_allowed' using errcode = '22023';
    end if;
    v_superseded_by := null;
    v_test_id := null;
  end if;

  select * into v_lesson
    from public.research_lessons
   where id = p_lesson_id
   for update;
  if not found then
    raise exception 'lesson_not_found' using errcode = 'P0002';
  end if;
  if v_lesson.incorporated then
    raise exception 'already_incorporated' using errcode = 'P0001';
  end if;

  if v_lesson.retired_at is not null then
    if v_lesson.retire_reason = v_reason
       and v_lesson.superseded_by is not distinct from v_superseded_by
       and v_lesson.retired_by_test_id is not distinct from v_test_id then
      v_replayed := true;
      v_retired_at := v_lesson.retired_at;
    else
      raise exception 'already_retired' using errcode = 'P0001';
    end if;
  else
    update public.research_lessons
       set retired_at = pg_catalog.now(),
           retire_reason = v_reason,
           superseded_by = v_superseded_by,
           retired_by_test_id = v_test_id,
           seed_kept_at = null,
           seed_reason = null,
           seed_requeue_test_id = null
     where id = p_lesson_id
     returning retired_at into v_retired_at;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'action', 'retire',
    'lesson_id', p_lesson_id,
    'retired', true,
    'replayed', v_replayed,
    'reason', v_reason,
    'superseded_by', v_superseded_by,
    'test_id', v_test_id,
    'retired_at', v_retired_at,
    'thesis_id', v_lesson.thesis_id
  );
end;
$$;

comment on function private.retire_research_lesson(bigint, text, bigint, bigint) is
  'Set a research lesson aside without incorporating it. reason is superseded, killed_by_test, or expired_seed. superseded names p_superseded_by. killed_by_test names p_test_id. expired_seed names neither. Clears a seed mark in the same write. Does not delete the row, does not write a belief, and does not change a playbook rule. Idempotent when the same disposition is already stored. quantanamo_worker and service_role only.';

-- ---------------------------------------------------------------- keep as seed

create or replace function private.keep_lesson_as_seed(
  p_lesson_id bigint,
  p_reason text,
  p_requeue_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_claims text;
  v_reason text;
  v_lesson public.research_lessons%rowtype;
  v_kept timestamptz;
  v_replayed boolean := false;
  v_requeue bigint;
  v_status text;
begin
  v_claims := nullif(pg_catalog.current_setting('request.jwt.claims', true), '');
  v_role := coalesce(
    nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    case when v_claims is not null then v_claims::jsonb->>'role' end,
    session_user
  );
  if v_role not in ('quantanamo_worker', 'service_role', 'postgres', 'supabase_admin') then
    raise exception 'not_steward' using errcode = '42501';
  end if;

  if p_lesson_id is null or p_lesson_id <= 0 then
    raise exception 'lesson_required' using errcode = '22023';
  end if;

  v_reason := pg_catalog.btrim(coalesce(p_reason, ''));
  if v_reason = '' or char_length(v_reason) > 240 then
    raise exception 'seed_reason_required' using errcode = '22023';
  end if;

  if p_requeue_id is null then
    v_requeue := null;
  else
    if p_requeue_id <= 0 then
      raise exception 'requeue_required' using errcode = '22023';
    end if;
    select t.status into v_status
      from public.strategy_tests t
     where t.id = p_requeue_id;
    if not found then
      raise exception 'requeue_not_found' using errcode = 'P0002';
    end if;
    if v_status not in ('queued', 'running') then
      raise exception 'requeue_not_open' using errcode = 'P0001';
    end if;
    v_requeue := p_requeue_id;
  end if;

  select * into v_lesson
    from public.research_lessons
   where id = p_lesson_id
   for update;
  if not found then
    raise exception 'lesson_not_found' using errcode = 'P0002';
  end if;
  if v_lesson.incorporated then
    raise exception 'already_incorporated' using errcode = 'P0001';
  end if;
  if v_lesson.retired_at is not null then
    raise exception 'already_retired' using errcode = 'P0001';
  end if;

  if v_lesson.seed_kept_at is not null then
    if v_lesson.seed_reason is not distinct from v_reason
       and v_lesson.seed_requeue_test_id is not distinct from v_requeue then
      v_replayed := true;
      v_kept := v_lesson.seed_kept_at;
    else
      raise exception 'already_kept' using errcode = 'P0001';
    end if;
  else
    update public.research_lessons
       set seed_kept_at = pg_catalog.now(),
           seed_reason = v_reason,
           seed_requeue_test_id = v_requeue
     where id = p_lesson_id
     returning seed_kept_at into v_kept;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'action', 'keep_seed',
    'lesson_id', p_lesson_id,
    'kept', true,
    'replayed', v_replayed,
    'reason', v_reason,
    'requeue_id', v_requeue,
    'kept_at', v_kept,
    'thesis_id', v_lesson.thesis_id
  );
end;
$$;

comment on function private.keep_lesson_as_seed(bigint, text, bigint) is
  'Keep an open research lesson as a seed. p_reason is why it stays open. p_requeue_id, when set, is a queued or running strategy test. Does not retire the row, does not incorporate it, does not change test_id, does not write a belief, and does not change a playbook rule. Idempotent when the same reason and requeue are already stored. A different reason raises already_kept. quantanamo_worker and service_role only.';

revoke all on function private.keep_lesson_as_seed(bigint, text, bigint)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.keep_lesson_as_seed(bigint, text, bigint)
  to quantanamo_worker, service_role;

create or replace function public.keep_lesson_as_seed(
  p_lesson_id bigint,
  p_reason text,
  p_requeue_id bigint default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('quantanamo_worker', 'service_role', 'postgres', 'supabase_admin') then
    raise exception 'not_steward' using errcode = '42501';
  end if;
  return private.keep_lesson_as_seed(p_lesson_id, p_reason, p_requeue_id);
end;
$$;

comment on function public.keep_lesson_as_seed(bigint, text, bigint) is
  'Invoker wrapper over private.keep_lesson_as_seed. quantanamo_worker and service_role only. Anon, the public desk, and the retired steward roles cannot call this. Does not delete the row.';

revoke all on function public.keep_lesson_as_seed(bigint, text, bigint)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.keep_lesson_as_seed(bigint, text, bigint)
  to quantanamo_worker, service_role;

-- ---------------------------------------------------------------- open lesson tests

-- test_id is the column, else the one id lesson_named_test_id reads from the
-- summary. A kept seed with a queued or running requeue waits on that requeue.
-- Resolved means the linked test is killed, survived, passed, retired, or
-- lookahead_invalid. age_days stays New York calendar days since tested_at.
create or replace view public.v_open_lesson_tests
with (security_invoker = true)
as
select
  l.id as lesson_id,
  l.thesis_id,
  case
    when l.seed_kept_at is not null and rq.status in ('queued', 'running')
      then l.seed_requeue_test_id
    else coalesce(l.test_id, named.named_id)
  end as test_id,
  case
    when l.seed_kept_at is not null and rq.status in ('queued', 'running')
      then rq.status
    else t.status
  end as test_status,
  case
    when chosen.tested_at is null then null
    else ((pg_catalog.now() at time zone 'America/New_York')::date
          - (chosen.tested_at at time zone 'America/New_York')::date)
  end as age_days,
  case
    when l.seed_kept_at is not null then null
    else nullif(pg_catalog.btrim(coalesce(t.failure_reason, '')), '')
  end as failure_reason,
  case
    when l.seed_kept_at is not null and rq.status in ('queued', 'running') then 'waiting'
    when l.seed_kept_at is not null then 'kept_seed'
    when t.status in ('queued', 'running') or t.id is null then 'waiting'
    when t.status in ('killed', 'survived', 'passed', 'retired', 'lookahead_invalid')
      then 'resolved_undisposed'
    else 'other'
  end as wait_kind,
  case
    when l.seed_kept_at is not null then null
    when t.status in ('killed', 'survived', 'passed', 'retired', 'lookahead_invalid')
      and t.tested_at is not null
      then ((pg_catalog.now() at time zone 'America/New_York')::date
            - (t.tested_at at time zone 'America/New_York')::date)
    else null
  end as days_since_resolved,
  case
    when l.seed_kept_at is null then null
    else l.seed_reason
  end as seed_reason
from public.research_lessons l
left join lateral (
  select public.lesson_named_test_id(l.summary) as named_id
) named on true
left join public.strategy_tests t
  on t.id = coalesce(l.test_id, named.named_id)
left join public.strategy_tests rq
  on rq.id = l.seed_requeue_test_id
left join lateral (
  select case
    when l.seed_kept_at is not null and rq.status in ('queued', 'running')
      then rq.tested_at
    else t.tested_at
  end as tested_at
) chosen on true
where l.incorporated = false
  and l.retired_at is null
  and (
    coalesce(l.test_id, named.named_id) is not null
    or l.seed_kept_at is not null
  );

comment on view public.v_open_lesson_tests is
  'Each open research lesson linked to a strategy test, plus a lesson kept as a seed. Open means incorporated is false and retired_at is null. test_id is the column, else the one id the summary names, else the queued requeue on a kept seed. wait_kind is waiting (queued, running, or no test row yet), resolved_undisposed (killed, survived, passed, retired, lookahead_invalid, and not kept), kept_seed, or other. days_since_resolved is New York calendar days since tested_at for a resolved test, else null. failure_reason is the test row when stored, else null. A kept seed is not waiting on the resolved test. Read-only.';

revoke all on public.v_open_lesson_tests from public, anon;
grant select on public.v_open_lesson_tests
  to authenticated, quantanamo_worker, oddsborne_worker, bandit_worker, desk_public_reader, service_role;

-- ---------------------------------------------------------------- watchdog payload

create or replace function public.resolved_test_undisposed()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with rows as (
    select
      v.lesson_id,
      v.test_id,
      v.test_status,
      v.failure_reason,
      v.days_since_resolved,
      v.days_since_resolved is not null and v.days_since_resolved >= 3 as past_grace
    from public.v_open_lesson_tests v
    where v.wait_kind = 'resolved_undisposed'
  )
  select pg_catalog.jsonb_build_object(
    'n', (select count(*)::integer from rows),
    'past_grace', (select count(*)::integer from rows where past_grace),
    'grace_days', 3,
    'gap', coalesce((select pg_catalog.bool_or(past_grace) from rows), false),
    'lessons', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'lesson_id', listed.lesson_id,
        'test_id', listed.test_id,
        'test_status', listed.test_status,
        'failure_reason', listed.failure_reason,
        'days_since_resolved', listed.days_since_resolved
      ) order by listed.days_since_resolved desc nulls last, listed.lesson_id)
      from (
        select lesson_id, test_id, test_status, failure_reason, days_since_resolved
        from rows
        order by days_since_resolved desc nulls last, lesson_id
        limit 40
      ) listed
    ), '[]'::jsonb)
  );
$$;

comment on function public.resolved_test_undisposed() is
  'Open lessons whose linked test has resolved and that have not been retired, incorporated, or kept as a seed. n is the count. lessons is lesson_id, test_id, test_status, failure_reason when stored, and New York calendar days since tested_at, oldest first, at most 40. past_grace counts those at least 3 days since the test resolved. gap is true when past_grace is above zero. Grace is 3 days. Does not write. Does not make /api/health not-ok.';

revoke all on function public.resolved_test_undisposed()
  from public, anon, oddsborne_worker, bandit_worker;
grant execute on function public.resolved_test_undisposed()
  to authenticated, quantanamo_worker, desk_public_reader, service_role;

-- ---------------------------------------------------------------- watchdog columns

create or replace function private.apply_resolved_test_watchdog()
returns void
language plpgsql
security definer
set search_path = pg_catalog, information_schema
as $$
declare
  def text;
  had_base boolean;
  cols text;
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'v_ledger_watchdog'
      and column_name = 'resolved_test_undisposed'
  ) then
    return;
  end if;

  had_base := to_regclass('public.v_ledger_watchdog_base') is not null;
  if had_base then
    execute 'drop view public.v_ledger_watchdog_base';
  end if;

  def := pg_catalog.btrim(pg_catalog.pg_get_viewdef('public.v_ledger_watchdog'::regclass, true));
  if right(def, 1) = ';' then
    def := pg_catalog.btrim(left(def, length(def) - 1));
  end if;

  -- Every existing column, in order, as a plain select expression. Only
  -- learning_gaps and learning_stalls change. The view never refers to its own
  -- row type. A populate-record call on that type inside the definition made
  -- every read of the view run for minutes and /api/health return 503.
  select pg_catalog.string_agg(
    case c.column_name
      when 'learning_gaps' then
        '(coalesce(w.learning_gaps, ''{}''::jsonb) || pg_catalog.jsonb_build_object(''resolved_test_undisposed'', g.past_grace)) as learning_gaps'
      when 'learning_stalls' then
        'case when g.past_grace > 0 then coalesce(w.learning_stalls, ''[]''::jsonb) || pg_catalog.jsonb_build_array(g.line) else w.learning_stalls end as learning_stalls'
      else
        'w.' || pg_catalog.quote_ident(c.column_name) || ' as ' || pg_catalog.quote_ident(c.column_name)
    end,
    ', ' order by c.ordinal_position)
    into cols
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'v_ledger_watchdog';

  execute 'create or replace view public.v_ledger_watchdog with (security_invoker = true) as select '
    || cols
    || ', g.payload as resolved_test_undisposed from (' || def || ') w '
    || 'cross join lateral (select d.doc as payload, coalesce((d.doc->>''past_grace'')::integer, 0) as past_grace, '
    || 'case when coalesce((d.doc->>''past_grace'')::integer, 0) = 1 '
    || 'then ''1 lesson is still open after its test resolved, past the 3 day grace'' '
    || 'else coalesce((d.doc->>''past_grace'')::integer, 0)::text || '' lessons are still open after their test resolved, past the 3 day grace'' end as line '
    || 'from (select public.resolved_test_undisposed() as doc offset 0) d) g';

  if had_base then
    execute 'create or replace view public.v_ledger_watchdog_base with (security_invoker = true) as select * from public.v_ledger_watchdog';
    execute 'comment on view public.v_ledger_watchdog_base is '
      || pg_catalog.quote_literal('Same rows as v_ledger_watchdog. resolved_test_undisposed lists open lessons whose test has resolved. Does not make /api/health not-ok.');
    execute 'grant select on public.v_ledger_watchdog_base to authenticated, quantanamo_worker, desk_public_reader, service_role';
  end if;
end
$$;

revoke all on function private.apply_resolved_test_watchdog() from public, anon, authenticated;
select private.apply_resolved_test_watchdog();
drop function private.apply_resolved_test_watchdog();

comment on column public.v_ledger_watchdog.resolved_test_undisposed is
  'Open lessons whose test resolved and that are not retired, incorporated, or kept as a seed. From public.resolved_test_undisposed(). n is the count. lessons lists lesson_id, test_id, test_status, failure_reason when stored, and days_since_resolved. past_grace is how many are at least 3 New York days since tested_at. gap is true when past_grace is above zero. learning_gaps.resolved_test_undisposed is that past_grace count. A sentence is added to learning_stalls when the gap is on. Does not make /api/health not-ok.';

grant select on public.v_ledger_watchdog
  to authenticated, quantanamo_worker, desk_public_reader, service_role;
