-- Lessons are still being written, and the ones that came back are still open.
-- This counts that gap. It does not incorporate a lesson, write a belief, or
-- change a playbook rule. oddsborne_worker and bandit_worker are not granted
-- the function. Only service_role can execute it. A role that can already
-- read the watchdog and cannot execute the function still gets the other
-- columns; this one is null for them.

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
      and lineage_role in ('refinement', 'violation')
    group by parent_id
  ),
  ready as (
    select
      parent.id as lesson_id,
      parent.summary,
      parent.created_at,
      floor(extract(epoch from (now() - parent.created_at)) / 86400)::integer as open_days,
      c.n as confirmations,
      c.ids as confirmation_ids,
      coalesce(v.items, '[]'::jsonb) as caveats
    from public.research_lessons parent
    join confirmations c on c.parent_id = parent.id
    left join caveats v on v.parent_id = parent.id
    where parent.incorporated is distinct from true
      and c.n >= 2
  ),
  counts as (
    select
      (select count(*)::integer
         from public.research_lessons l
        where l.created_at >= now() - interval '7 days') as lessons_7d,
      (select count(*)::integer
         from public.belief_updates b
        where coalesce(b.meta->>'kind', '') = 'playbook_rule'
          and b.created_at >= now() - interval '7 days') as playbook_rules_7d,
      (select count(*)::integer
         from public.belief_updates b
        where coalesce(b.meta->>'kind', '') is distinct from 'outcome_rescore'
          and b.created_at >= now() - interval '7 days') as non_rescore_beliefs_7d,
      (select count(*)::integer
         from public.research_lessons l
        where l.incorporated is distinct from true) as open_lessons,
      (select count(*)::integer
         from public.research_lessons l
        where l.incorporated is distinct from true
          and l.created_at < now() - interval '7 days') as open_lessons_older_than_7d,
      (select case
          when max(b.created_at) is null then null::integer
          else greatest(
            0,
            floor(extract(epoch from (now() - max(b.created_at))) / 86400)
          )::integer
        end
         from public.belief_updates b
        where coalesce(b.meta->>'kind', '') = 'playbook_rule') as days_since_last_incorporation
  ),
  aged as (
    select lesson_id, confirmations
    from ready
    where created_at < now() - interval '3 days'
  )
  select jsonb_build_object(
    'lessons_7d', counts.lessons_7d,
    'playbook_rules_7d', counts.playbook_rules_7d,
    'non_rescore_beliefs_7d', counts.non_rescore_beliefs_7d,
    'open_lessons', counts.open_lessons,
    'open_lessons_older_than_7d', counts.open_lessons_older_than_7d,
    'days_since_last_incorporation', counts.days_since_last_incorporation,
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
      or exists (select 1 from aged),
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
        from aged a)
    )), '')
  )
  from counts
$$;

comment on function public.lesson_compounding() is
  'Lesson to belief compounding. lessons_7d, playbook_rules_7d (belief_updates.meta.kind = playbook_rule, the row private.incorporate_research_lesson writes), non_rescore_beliefs_7d (every belief in 7 days whose kind is not outcome_rescore), open_lessons, open_lessons_older_than_7d, and days_since_last_incorporation (whole days since the newest playbook_rule belief; null when none). ready_to_fold is an open lesson with at least two later confirmations. A confirmation is a later lesson in research_lesson_repeats whose lineage_role is confirmation. caveats are open later lessons on that same link whose role is refinement or violation. stalled is true when lessons_7d is at least 5 and playbook_rules_7d is 0, or a ready lesson has been open more than 3 days. reason is the sentence for that stall, or null. Does not incorporate a lesson. Does not write a belief. Does not make /api/health not-ok.';

revoke all on function public.lesson_compounding() from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker;
grant execute on function public.lesson_compounding() to service_role;

-- The watchdog stays readable by the roles that already have it. The new
-- column calls the function only when this role can execute it, so a
-- quantanamo or desk read does not fail closed.
do $wrap$
declare
  def text;
  had_base boolean;
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'v_ledger_watchdog'
      and column_name = 'lesson_compounding'
  ) then
    return;
  end if;

  had_base := to_regclass('public.v_ledger_watchdog_base') is not null;
  if had_base then
    execute 'drop view public.v_ledger_watchdog_base';
  end if;

  def := btrim(pg_catalog.pg_get_viewdef('public.v_ledger_watchdog'::regclass, true));
  if right(def, 1) = ';' then
    def := btrim(left(def, length(def) - 1));
  end if;
  execute
    'create or replace view public.v_ledger_watchdog with (security_invoker = true) as '
    || 'select w.*, case when pg_catalog.has_function_privilege(current_user, ''public.lesson_compounding()'', ''EXECUTE'') '
    || 'then public.lesson_compounding() else null::jsonb end as lesson_compounding '
    || 'from (' || def || ') w';

  if had_base then
    execute 'create or replace view public.v_ledger_watchdog_base with (security_invoker = true) as select * from public.v_ledger_watchdog';
    execute $comment$comment on view public.v_ledger_watchdog_base is 'Same rows as v_ledger_watchdog. A blank repeat role is unclassified, not a break. Does not make /api/health not-ok.'$comment$;
  end if;
end
$wrap$;

comment on column public.v_ledger_watchdog.lesson_compounding is
  'Lesson to belief compounding from public.lesson_compounding(). Null when this role cannot execute that function. Counts lessons and playbook beliefs over 7 days, open lessons, days since the last playbook fold, and open lessons with at least two later confirmations. stalled and reason are the learning-loop sentence. Does not incorporate a lesson. Does not make /api/health not-ok.';

grant select on public.v_ledger_watchdog
  to authenticated, quantanamo_worker, desk_public_reader, service_role;
