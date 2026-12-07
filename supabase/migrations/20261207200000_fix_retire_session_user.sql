-- Hotfix: session_user is a SQL keyword, not a pg_catalog function; pg_catalog.session_user failed with 42P01 on every call.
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
           retired_by_test_id = v_test_id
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
