-- One owed list for closed equity clips, and a research_queue target for a kept seed.
--
-- Book was marking every uncovered close "lesson owed". private.owed_closed_clip_feedback
-- only lists clips in v_closed_equity_clips (the last 14 days, with a thesis, and no
-- lesson, non-rescore belief, or disposition). This migration makes that list a view.
-- The function reads the view. The desk bundle reads the same view. An older close
-- with none of those three is not in the list. This migration does not write a
-- lesson, a belief, or a disposition.
--
-- keep_lesson_as_seed still takes a queued or running strategy test. It also takes
-- a research_queue id. The two tables share bigint ids, so an id that exists in
-- strategy_tests keeps today's meaning unless p_target is research_queue. The queue
-- id is seed_requeue_queue_id, its own foreign key. It is never stored in
-- seed_requeue_test_id. Writes stay quantanamo_worker and service_role.

alter table public.research_lessons
  add column if not exists seed_requeue_queue_id bigint;

alter table public.research_lessons
  drop constraint if exists research_lessons_seed_requeue_queue_fkey;

alter table public.research_lessons
  add constraint research_lessons_seed_requeue_queue_fkey
  foreign key (seed_requeue_queue_id) references public.research_queue (id)
  on delete set null;

alter table public.research_lessons
  drop constraint if exists research_lessons_seed_keep_check;

alter table public.research_lessons
  add constraint research_lessons_seed_keep_check
  check (
    (
      seed_kept_at is null
      and seed_reason is null
      and seed_requeue_test_id is null
      and seed_requeue_queue_id is null
    )
    or (
      seed_kept_at is not null
      and seed_reason is not null
      and char_length(btrim(seed_reason)) between 1 and 240
      and retired_at is null
      and (
        seed_requeue_test_id is null
        or seed_requeue_queue_id is null
      )
    )
  );

comment on column public.research_lessons.seed_requeue_queue_id is
  'A research_queue row named when the lesson was kept as a seed. Null when the seed names a strategy test, or when the reason alone is the disposition. Not a strategy test id.';

-- Retire clears both seed references. Same signature, so its grants stay.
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
           seed_requeue_test_id = null,
           seed_requeue_queue_id = null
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
  'Set a research lesson aside without incorporating it. reason is superseded, killed_by_test, or expired_seed. superseded names p_superseded_by. killed_by_test names p_test_id. expired_seed names neither. Clears a seed mark, including a strategy-test or research_queue reference, in the same write. Does not delete the row, does not write a belief, and does not change a playbook rule. Idempotent when the same disposition is already stored. quantanamo_worker and service_role only.';

-- ---------------------------------------------------------------- keep as seed

drop function if exists public.keep_lesson_as_seed(bigint, text, bigint);
drop function if exists private.keep_lesson_as_seed(bigint, text, bigint);

create or replace function private.keep_lesson_as_seed(
  p_lesson_id bigint,
  p_reason text,
  p_requeue_id bigint default null,
  p_target text default null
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
  v_target text;
  v_lesson public.research_lessons%rowtype;
  v_kept timestamptz;
  v_replayed boolean := false;
  v_requeue_test bigint;
  v_requeue_queue bigint;
  v_status text;
  v_test_found boolean := false;
  v_queue_found boolean := false;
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

  v_target := nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_target, ''))), '');
  if v_target is not null and v_target not in ('strategy_test', 'research_queue') then
    raise exception 'requeue_target_invalid' using errcode = '22023';
  end if;

  v_requeue_test := null;
  v_requeue_queue := null;

  if p_requeue_id is null then
    v_requeue_test := null;
    v_requeue_queue := null;
  else
    if p_requeue_id <= 0 then
      raise exception 'requeue_required' using errcode = '22023';
    end if;

    if v_target is distinct from 'research_queue' then
      select t.status into v_status
        from public.strategy_tests t
       where t.id = p_requeue_id;
      v_test_found := found;
    end if;

    if v_test_found then
      if v_status not in ('queued', 'running') then
        raise exception 'requeue_not_open' using errcode = 'P0001';
      end if;
      v_requeue_test := p_requeue_id;
    elsif v_target is distinct from 'strategy_test' then
      select q.status into v_status
        from public.research_queue q
       where q.id = p_requeue_id;
      v_queue_found := found;
      if not v_queue_found then
        raise exception 'requeue_not_found' using errcode = 'P0002';
      end if;
      if v_status not in ('open', 'queued', 'claimed', 'pending') then
        raise exception 'requeue_not_open' using errcode = 'P0001';
      end if;
      v_requeue_queue := p_requeue_id;
    else
      raise exception 'requeue_not_found' using errcode = 'P0002';
    end if;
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
       and v_lesson.seed_requeue_test_id is not distinct from v_requeue_test
       and v_lesson.seed_requeue_queue_id is not distinct from v_requeue_queue then
      v_replayed := true;
      v_kept := v_lesson.seed_kept_at;
    else
      raise exception 'already_kept' using errcode = 'P0001';
    end if;
  else
    update public.research_lessons
       set seed_kept_at = pg_catalog.now(),
           seed_reason = v_reason,
           seed_requeue_test_id = v_requeue_test,
           seed_requeue_queue_id = v_requeue_queue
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
    'requeue_id', coalesce(v_requeue_test, v_requeue_queue),
    'requeue_kind', case
      when v_requeue_test is not null then 'strategy_test'
      when v_requeue_queue is not null then 'research_queue'
      else null
    end,
    'kept_at', v_kept,
    'thesis_id', v_lesson.thesis_id
  );
end;
$$;

comment on function private.keep_lesson_as_seed(bigint, text, bigint, text) is
  'Keep an open research lesson as a seed. p_reason is why it stays open. p_requeue_id, when set, is a queued or running strategy test, or a research_queue row whose status is open, queued, claimed, or pending. p_target is strategy_test, research_queue, or null. Null looks up a strategy test first and keeps today''s error when that id is a test that is not queued or running. research_queue forces the queue table, including when the same id is also a strategy test. The queue id is seed_requeue_queue_id. Does not retire the row, does not incorporate it, does not change test_id, does not write a belief, and does not change a playbook rule. Idempotent when the same reason and reference are already stored. A different reason raises already_kept. quantanamo_worker and service_role only.';

revoke all on function private.keep_lesson_as_seed(bigint, text, bigint, text)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.keep_lesson_as_seed(bigint, text, bigint, text)
  to quantanamo_worker, service_role;

create or replace function public.keep_lesson_as_seed(
  p_lesson_id bigint,
  p_reason text,
  p_requeue_id bigint default null,
  p_target text default null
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
  return private.keep_lesson_as_seed(p_lesson_id, p_reason, p_requeue_id, p_target);
end;
$$;

comment on function public.keep_lesson_as_seed(bigint, text, bigint, text) is
  'Invoker wrapper over private.keep_lesson_as_seed. quantanamo_worker and service_role only. Anon, the public desk, and the retired steward roles cannot call this. Does not delete the row. p_target research_queue stores a research_queue id.';

revoke all on function public.keep_lesson_as_seed(bigint, text, bigint, text)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.keep_lesson_as_seed(bigint, text, bigint, text)
  to quantanamo_worker, service_role;

-- ---------------------------------------------------------------- one owed list

create or replace view public.v_owed_closed_clip_feedback
with (security_invoker = true)
as
select
  c.episode_id,
  c.symbol,
  c.closed_at,
  c.due_at,
  (c.due_at is not null and c.due_at <= pg_catalog.now()) as overdue
from public.v_closed_equity_clips c
where not c.has_lesson
  and not c.has_belief
  and not c.disposed;

comment on view public.v_owed_closed_clip_feedback is
  'The owed closed-clip list. Same rows as private.owed_closed_clip_feedback: v_closed_equity_clips with no lesson, no non-rescore belief, and no disposition. That view is the last 14 days of closed equity clips that have a thesis. overdue is due_at at or before now. Read-only. Does not write a lesson or a disposition.';

revoke all on public.v_owed_closed_clip_feedback
  from public, anon, oddsborne_worker, bandit_worker;
grant select on public.v_owed_closed_clip_feedback
  to authenticated, quantanamo_worker, desk_public_reader, service_role;

create or replace function private.owed_closed_clip_feedback()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'episode_id', c.episode_id,
        'symbol', c.symbol,
        'closed_at', c.closed_at,
        'due_at', c.due_at,
        'overdue', c.overdue
      )
      order by c.due_at asc nulls last, c.closed_at asc, c.symbol asc
    )
    from public.v_owed_closed_clip_feedback c
  ), '[]'::jsonb);
$$;

comment on function private.owed_closed_clip_feedback() is
  'The rows of public.v_owed_closed_clip_feedback as jsonb. The desk bundle reads that view. This function does not keep a second filter. overdue is due_at at or before now. Read-only. Does not refuse an entry.';

revoke all on function private.owed_closed_clip_feedback()
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.owed_closed_clip_feedback()
  to quantanamo_worker, service_role;
