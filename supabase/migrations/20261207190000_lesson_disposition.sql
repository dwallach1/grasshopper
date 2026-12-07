-- A lesson can leave the open book without becoming a playbook rule.
-- retired_at is that other disposition. The row stays. incorporated stays false.
-- Three reasons: superseded (name the later lesson), killed_by_test (name the
-- test), expired_seed (no confirming case). Oddsborne and bandit are not
-- granted the write. Anon is not granted it. The public phone stays read-only.
--
-- Ten open lessons older than two weeks is the stall. A lesson may wait for a
-- second case. Ten of them, each already older than 14 days, is a pile: about
-- two unanswered lessons a session across one trading week, on top of the two
-- weeks they already sat. On 2026-12-07 the book had 18, and 9 of those had
-- aged into the window that week (9 were already past 21 days). The count also
-- stalls when it is higher than a week ago, even under ten. A week ago is the
-- lessons created more than 21 days ago that are still open, plus the ones
-- that old which were incorporated or retired in the last 7 days. This does
-- not incorporate a lesson, write a belief, or change a playbook rule, and it
-- does not make /api/health not-ok.

alter table public.research_lessons
  add column if not exists retired_at timestamptz,
  add column if not exists retire_reason text,
  add column if not exists superseded_by bigint,
  add column if not exists retired_by_test_id bigint;

alter table public.research_lessons
  drop constraint if exists research_lessons_retirement_check;

alter table public.research_lessons
  drop constraint if exists research_lessons_superseded_by_fkey;

alter table public.research_lessons
  drop constraint if exists research_lessons_retired_by_test_fkey;

alter table public.research_lessons
  add constraint research_lessons_retirement_check
  check (
    (
      retired_at is null
      and retire_reason is null
      and superseded_by is null
      and retired_by_test_id is null
    )
    or (
      retired_at is not null
      and (
        (
          retire_reason = 'superseded'
          and superseded_by is not null
          and superseded_by <> id
          and retired_by_test_id is null
        )
        or (
          retire_reason = 'killed_by_test'
          and retired_by_test_id is not null
          and superseded_by is null
        )
        or (
          retire_reason = 'expired_seed'
          and superseded_by is null
          and retired_by_test_id is null
        )
      )
    )
  );

alter table public.research_lessons
  add constraint research_lessons_superseded_by_fkey
  foreign key (superseded_by) references public.research_lessons (id);

alter table public.research_lessons
  add constraint research_lessons_retired_by_test_fkey
  foreign key (retired_by_test_id) references public.strategy_tests (id);

comment on column public.research_lessons.retired_at is
  'When this lesson was retired instead of incorporated. Null while it is still open. The row is not deleted.';

comment on column public.research_lessons.retire_reason is
  'superseded: a later lesson replaces it (superseded_by). killed_by_test: a strategy test killed it (retired_by_test_id). expired_seed: no confirming case arrived. Null until retired_at is set.';

comment on column public.research_lessons.superseded_by is
  'The lesson that replaces this one. Set only when retire_reason is superseded.';

comment on column public.research_lessons.retired_by_test_id is
  'The strategy test that killed this lesson. Set only when retire_reason is killed_by_test.';

-- Incorporate must not fold a lesson that was already set aside.
create or replace function private.incorporate_research_lesson(p_lesson_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text;
  v_lesson public.research_lessons%rowtype;
  v_belief_id uuid;
  v_replayed boolean := false;
  v_domain_id uuid;
  v_domain_slug text;
  v_steward text;
  v_rule text;
  v_rules jsonb;
begin
  if p_lesson_id is null or p_lesson_id <= 0 then
    raise exception 'lesson_required' using errcode = '22023';
  end if;

  v_actor := coalesce((select auth.uid())::text, '');
  if v_actor = '' then
    if current_user in ('service_role', 'postgres') then
      v_actor := current_user;
    else
      raise exception 'not_operator' using errcode = '42501';
    end if;
  elsif not (select private.is_ledger_operator()) then
    raise exception 'not_operator' using errcode = '42501';
  end if;

  select * into v_lesson
    from public.research_lessons
   where id = p_lesson_id
   for update;
  if not found then
    raise exception 'lesson_not_found' using errcode = 'P0002';
  end if;
  if v_lesson.retired_at is not null then
    raise exception 'lesson_retired' using errcode = 'P0001';
  end if;

  select b.id into v_belief_id
    from public.belief_updates b
   where coalesce(b.meta->>'kind', '') = 'playbook_rule'
     and b.meta->>'research_lesson_id' = p_lesson_id::text
   order by b.observed_at desc, b.created_at desc, b.id desc
   limit 1;

  if v_belief_id is not null then
    v_replayed := true;
  else
    select td.domain_id, d.slug
      into v_domain_id, v_domain_slug
      from public.thesis_domains td
      join public.desk_domains d on d.id = td.domain_id
     where td.thesis_id = v_lesson.thesis_id
     order by d.sort_order, d.slug
     limit 1;

    if v_domain_slug = 'prediction' then
      v_steward := 'oddsborne';
    elsif v_domain_slug = 'meme' then
      v_steward := 'bandit';
    elsif v_domain_slug is not null then
      v_steward := 'quantanamo';
    end if;

    v_rule := trim(both '_' from lower(regexp_replace(
      btrim(coalesce(v_lesson.lesson_type, '')),
      '[^a-zA-Z0-9]+',
      '_',
      'g'
    )));
    if v_rule is null or v_rule = '' then
      v_rule := 'research_lesson';
    end if;
    v_rules := jsonb_build_array(v_rule);

    insert into public.belief_updates (
      thesis_id, domain_id, agent_id, prior_confidence, new_confidence,
      rationale, observed_at, meta
    ) values (
      v_lesson.thesis_id,
      v_domain_id,
      null,
      null,
      null,
      v_lesson.summary,
      now(),
      jsonb_strip_nulls(jsonb_build_object(
        'kind', 'playbook_rule',
        'source', 'operator_incorporate',
        'research_lesson_id', v_lesson.id,
        'lesson_type', v_lesson.lesson_type,
        'rules', v_rules,
        'steward', v_steward,
        'actor_id', v_actor
      ))
    )
    returning id into v_belief_id;
  end if;

  update public.research_lessons
     set incorporated = true
   where id = p_lesson_id
     and incorporated is distinct from true;

  return jsonb_build_object(
    'ok', true,
    'action', 'incorporate',
    'lesson_id', p_lesson_id,
    'incorporated', true,
    'replayed', v_replayed,
    'belief_id', v_belief_id,
    'thesis_id', v_lesson.thesis_id,
    'rules', coalesce(
      (select coalesce(b.meta->'rules', '[]'::jsonb)
         from public.belief_updates b
        where b.id = v_belief_id),
      '[]'::jsonb
    )
  );
end;
$$;

comment on function private.incorporate_research_lesson(bigint) is
  'Ledger-operator incorporate: mark research_lessons.incorporated and write a playbook_rule belief. Refuses a retired lesson. Idempotent. Does not delete the row. Public phone cannot call this.';

revoke all on function private.incorporate_research_lesson(bigint) from public, anon;
grant execute on function private.incorporate_research_lesson(bigint)
  to authenticated, service_role;

grant usage on schema private to quantanamo_worker;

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
    pg_catalog.session_user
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

comment on function private.retire_research_lesson(bigint, text, bigint, bigint) is
  'Set a research lesson aside without incorporating it. reason is superseded, killed_by_test, or expired_seed. superseded names p_superseded_by. killed_by_test names p_test_id. expired_seed names neither. Does not delete the row, does not write a belief, and does not change a playbook rule. Idempotent when the same disposition is already stored. quantanamo_worker and service_role only.';

revoke all on function private.retire_research_lesson(bigint, text, bigint, bigint)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.retire_research_lesson(bigint, text, bigint, bigint)
  to quantanamo_worker, service_role;

create or replace function public.retire_research_lesson(
  p_lesson_id bigint,
  p_reason text,
  p_superseded_by bigint default null,
  p_test_id bigint default null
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
  return private.retire_research_lesson(p_lesson_id, p_reason, p_superseded_by, p_test_id);
end;
$$;

comment on function public.retire_research_lesson(bigint, text, bigint, bigint) is
  'Invoker wrapper over private.retire_research_lesson. quantanamo_worker and service_role only. Anon, the public desk, and the retired steward roles cannot call this. Does not delete the row.';

revoke all on function public.retire_research_lesson(bigint, text, bigint, bigint)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.retire_research_lesson(bigint, text, bigint, bigint)
  to quantanamo_worker, service_role;

-- Open means not incorporated and not retired. A retired lesson stops counting.
-- needs_disposition is an open lesson older than 14 days that no later lesson
-- cites and that has no confirmation on that link. ready_to_fold is unchanged:
-- an open lesson with at least two later confirmations.
create or replace function public.lesson_compounding()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with later as (
    select
      r.earlier_lesson_id as parent_id,
      child.id as lesson_id,
      child.lineage_role,
      child.incorporated,
      child.retired_at,
      child.summary
    from public.research_lesson_repeats r
    join public.research_lessons child on child.id = r.lesson_id
  ),
  confirmations as (
    select
      parent_id,
      count(*)::integer as n,
      coalesce(jsonb_agg(lesson_id order by lesson_id), '[]'::jsonb) as ids
    from later
    where lineage_role = 'confirmation'
    group by parent_id
  ),
  caveats as (
    select
      parent_id,
      coalesce(jsonb_agg(
        jsonb_build_object(
          'lesson_id', lesson_id,
          'role', lineage_role,
          'summary', summary
        )
        order by case lineage_role when 'refinement' then 0 else 1 end, lesson_id
      ), '[]'::jsonb) as items
    from later
    where incorporated is distinct from true
      and retired_at is null
      and lineage_role in ('refinement', 'violation')
    group by parent_id
  ),
  ready as (
    select
      parent.id as lesson_id,
      parent.summary,
      parent.created_at,
      floor(extract(epoch from (pg_catalog.now() - parent.created_at)) / 86400)::integer as open_days,
      c.n as confirmations,
      c.ids as confirmation_ids,
      coalesce(v.items, '[]'::jsonb) as caveats
    from public.research_lessons parent
    join confirmations c on c.parent_id = parent.id
    left join caveats v on v.parent_id = parent.id
    where parent.incorporated is distinct from true
      and parent.retired_at is null
      and c.n >= 2
  ),
  needs as (
    select
      l.id as lesson_id,
      l.summary,
      l.created_at,
      floor(extract(epoch from (pg_catalog.now() - l.created_at)) / 86400)::integer as open_days
    from public.research_lessons l
    where l.incorporated is distinct from true
      and l.retired_at is null
      and l.created_at < pg_catalog.now() - interval '14 days'
      and not exists (
        select 1
        from public.research_lesson_repeats r
        where r.earlier_lesson_id = l.id
      )
      and not exists (
        select 1
        from public.research_lesson_repeats r
        join public.research_lessons child on child.id = r.lesson_id
        where r.earlier_lesson_id = l.id
          and child.lineage_role = 'confirmation'
      )
  ),
  counts as (
    select
      (select count(*)::integer
         from public.research_lessons l
        where l.created_at >= pg_catalog.now() - interval '7 days') as lessons_7d,
      (select count(*)::integer
         from public.belief_updates b
        where coalesce(b.meta->>'kind', '') = 'playbook_rule'
          and b.created_at >= pg_catalog.now() - interval '7 days') as playbook_rules_7d,
      (select count(*)::integer
         from public.belief_updates b
        where coalesce(b.meta->>'kind', '') is distinct from 'outcome_rescore'
          and b.created_at >= pg_catalog.now() - interval '7 days') as non_rescore_beliefs_7d,
      (select count(*)::integer
         from public.research_lessons l
        where l.incorporated is distinct from true
          and l.retired_at is null) as open_lessons,
      (select count(*)::integer
         from public.research_lessons l
        where l.incorporated is distinct from true
          and l.retired_at is null
          and l.created_at < pg_catalog.now() - interval '7 days') as open_lessons_older_than_7d,
      (select count(*)::integer
         from public.research_lessons l
        where l.incorporated is distinct from true
          and l.retired_at is null
          and l.created_at < pg_catalog.now() - interval '14 days') as open_lessons_older_than_14d,
      (select count(*)::integer
         from public.research_lessons l
        where l.incorporated is distinct from true
          and l.retired_at is null
          and l.created_at < pg_catalog.now() - interval '30 days') as open_lessons_older_than_30d,
      (select count(*)::integer
         from public.research_lessons l
        where l.created_at < pg_catalog.now() - interval '21 days'
          and (
            (l.incorporated is distinct from true and l.retired_at is null)
            or l.retired_at >= pg_catalog.now() - interval '7 days'
            or (
              l.incorporated
              and exists (
                select 1
                from public.belief_updates b
                where b.meta->>'research_lesson_id' = l.id::text
                  and b.created_at >= pg_catalog.now() - interval '7 days'
                  and coalesce(b.meta->>'kind', '') in ('playbook_rule', 'earnings_print')
              )
            )
          )) as open_lessons_older_than_14d_prior_week,
      (select count(*)::integer from needs) as needs_disposition_n,
      (select case
          when max(b.created_at) is null then null::integer
          else greatest(
            0,
            floor(extract(epoch from (pg_catalog.now() - max(b.created_at))) / 86400)
          )::integer
        end
         from public.belief_updates b
        where coalesce(b.meta->>'kind', '') = 'playbook_rule') as days_since_last_incorporation
  ),
  aged as (
    select lesson_id, confirmations
    from ready
    where created_at < pg_catalog.now() - interval '3 days'
  ),
  oldest as (
    select
      l.id as lesson_id,
      l.summary,
      l.created_at,
      floor(extract(epoch from (pg_catalog.now() - l.created_at)) / 86400)::integer as open_days
    from public.research_lessons l
    where l.incorporated is distinct from true
      and l.retired_at is null
    order by l.created_at, l.id
    limit 1
  ),
  aging as (
    select
      (
        c.open_lessons_older_than_14d > c.open_lessons_older_than_14d_prior_week
        or c.open_lessons_older_than_14d > 10
      ) as stalled,
      case
        when c.open_lessons_older_than_14d > c.open_lessons_older_than_14d_prior_week
          or c.open_lessons_older_than_14d > 10
        then concat(
          case
            when c.open_lessons_older_than_14d = 1 then '1 lesson is still open after two weeks'
            else c.open_lessons_older_than_14d::text || ' lessons are still open after two weeks'
          end,
          case
            when c.open_lessons_older_than_30d = 1 then ', 1 of them for more than a month'
            when c.open_lessons_older_than_30d > 1
              then ', ' || c.open_lessons_older_than_30d::text || ' of them for more than a month'
            else ''
          end,
          case
            when c.open_lessons_older_than_14d > c.open_lessons_older_than_14d_prior_week
              then ', up from ' || c.open_lessons_older_than_14d_prior_week::text || ' a week ago'
            else ''
          end,
          case
            when o.lesson_id is not null then
              '. The oldest is ' || o.lesson_id::text || ', open ' || o.open_days::text
              || case when o.open_days = 1 then ' day' else ' days' end
            else ''
          end
        )
        else null
      end as reason
    from counts c
    left join oldest o on true
  )
  select jsonb_build_object(
    'lessons_7d', counts.lessons_7d,
    'playbook_rules_7d', counts.playbook_rules_7d,
    'non_rescore_beliefs_7d', counts.non_rescore_beliefs_7d,
    'open_lessons', counts.open_lessons,
    'open_lessons_older_than_7d', counts.open_lessons_older_than_7d,
    'open_lessons_older_than_14d', counts.open_lessons_older_than_14d,
    'open_lessons_older_than_30d', counts.open_lessons_older_than_30d,
    'open_lessons_older_than_14d_prior_week', counts.open_lessons_older_than_14d_prior_week,
    'days_since_last_incorporation', counts.days_since_last_incorporation,
    'oldest_open_lesson', (
      select jsonb_build_object(
        'lesson_id', o.lesson_id,
        'summary', o.summary,
        'created_at', o.created_at,
        'open_days', o.open_days
      )
      from oldest o
    ),
    'needs_disposition_n', counts.needs_disposition_n,
    'needs_disposition', coalesce((
      select jsonb_agg(jsonb_build_object(
        'lesson_id', n.lesson_id,
        'summary', n.summary,
        'created_at', n.created_at,
        'open_days', n.open_days
      ) order by n.open_days desc, n.lesson_id)
      from (
        select lesson_id, summary, created_at, open_days
        from needs
        order by open_days desc, lesson_id
        limit 20
      ) n
    ), '[]'::jsonb),
    'ready_to_fold', coalesce((
      select jsonb_agg(jsonb_build_object(
        'lesson_id', r.lesson_id,
        'summary', r.summary,
        'created_at', r.created_at,
        'open_days', r.open_days,
        'confirmations', r.confirmations,
        'confirmation_ids', r.confirmation_ids,
        'caveats', r.caveats
      ) order by r.confirmations desc, r.lesson_id)
      from ready r
    ), '[]'::jsonb),
    'stalled',
      (counts.lessons_7d >= 5 and counts.playbook_rules_7d = 0)
      or exists (select 1 from aged)
      or (select a.stalled from aging a),
    'reason', nullif(btrim(concat_ws('; ',
      case
        when counts.lessons_7d >= 5 and counts.playbook_rules_7d = 0 then
          counts.lessons_7d::text
          || case when counts.lessons_7d = 1 then ' lesson' else ' lessons' end
          || ' this week, none folded into the playbook'
      end,
      (select string_agg(
          a.lesson_id::text
          || ' came back '
          || case when a.confirmations = 2 then 'twice' else a.confirmations::text || ' times' end
          || ' and is still open',
          '; '
          order by a.confirmations desc, a.lesson_id
        )
        from aged a),
      (select a.reason from aging a)
    )), '')
  )
  from counts
$$;

comment on function public.lesson_compounding() is
  'Lesson to belief compounding, plus the aging backlog. Open means incorporated is not true and retired_at is null. lessons_7d, playbook_rules_7d, non_rescore_beliefs_7d, open_lessons, open_lessons_older_than_7d, open_lessons_older_than_14d, open_lessons_older_than_30d, and days_since_last_incorporation. open_lessons_older_than_14d_prior_week reconstructs that count a week ago from lessons created more than 21 days ago that are still open or were incorporated or retired in the last 7 days. oldest_open_lesson is the oldest open lesson id, summary, and age. needs_disposition is an open lesson older than 14 days that no later lesson cites and that has no confirmation. The list is the oldest 20. needs_disposition_n is the full count. ready_to_fold is unchanged: an open lesson with at least two later confirmations. stalled is true when lessons_7d is at least 5 and playbook_rules_7d is 0, or a ready lesson has been open more than 3 days, or open lessons older than 14 days grew week over week, or that count is over 10. Ten is the pile: two unanswered lessons a session for a trading week, after they have already sat two weeks. On 2026-12-07 the book had 18. reason is the sentence. Does not incorporate, retire, write a belief, or make /api/health not-ok.';

revoke all on function public.lesson_compounding() from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker;
grant execute on function public.lesson_compounding() to service_role;

comment on column public.v_ledger_watchdog.lesson_compounding is
  'Lesson to belief compounding from public.lesson_compounding(). Null when this role cannot execute that function. Counts lessons and playbook beliefs over 7 days, open lessons by age, the oldest open lesson, and open lessons older than 14 days with no second case. stalled and reason are the learning-loop sentence. A retired lesson is not open. Does not incorporate a lesson. Does not make /api/health not-ok.';

-- The test a lesson is waiting on. A retired lesson is not waiting.
create or replace view public.v_open_lesson_tests
with (security_invoker = true)
as
select
  l.id as lesson_id,
  l.thesis_id,
  coalesce(l.test_id, named.named_id) as test_id,
  t.status as test_status,
  case
    when t.tested_at is null then null
    else ((pg_catalog.now() at time zone 'America/New_York')::date
          - (t.tested_at at time zone 'America/New_York')::date)
  end as age_days
from public.research_lessons l
left join lateral (
  select public.lesson_named_test_id(l.summary) as named_id
) named on true
left join public.strategy_tests t
  on t.id = coalesce(l.test_id, named.named_id)
where l.incorporated = false
  and l.retired_at is null
  and coalesce(l.test_id, named.named_id) is not null;

comment on view public.v_open_lesson_tests is
  'Each open research lesson and the strategy test it waits on. Open means incorporated is false and retired_at is null. test_id is the column, else the one id the summary names. test_status and age_days are null when that test row or its tested_at is missing. age_days is New York calendar days since tested_at. Read-only.';
