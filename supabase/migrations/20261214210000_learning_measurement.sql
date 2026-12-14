-- Learning measurement. Zero-delta trade-close rows and owed backfills are records,
-- not confidence moves. Open playbook candidates exclude recorded closes and
-- kept seeds. A kept seed (seed_kept_at) is already a disposition: it is not
-- needs_disposition, and it is not survived_test_unbound. keep_lesson_as_seed
-- is the forward/paper path. This file does not add another write.
--
-- This file does not update a belief, a lesson, or a strategy test.
-- The watchdog rewrite never calls jsonb_populate_record on its own row type.

-- ---------------------------------------------------------------- read

create or replace function public.survived_test_unbound()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with open_lesson as (
    select distinct on (l.test_id)
      l.test_id,
      l.id as lesson_id
    from public.research_lessons l
    where l.test_id is not null
      and l.incorporated is distinct from true
      and l.retired_at is null
      and l.seed_kept_at is null
    order by l.test_id, l.created_at, l.id
  ),
  tests as (
    select
      t.id as test_id,
      t.variant_label,
      t.tested_at,
      o.lesson_id,
      floor(extract(epoch from (pg_catalog.now() - t.tested_at)) / 3600)::integer as age_hours,
      ((pg_catalog.now() at time zone 'America/New_York')::date
        - (t.tested_at at time zone 'America/New_York')::date) as age_days
    from public.strategy_tests t
    join open_lesson o on o.test_id = t.id
    where t.status = 'survived'
      and t.tested_at is not null
      and t.tested_at < pg_catalog.now() - interval '24 hours'
      and not exists (
        select 1
        from public.belief_updates b
        where b.meta->>'test_id' = t.id::text
          or b.meta->>'strategy_test_id' = t.id::text
          or b.meta->>'fd_test_id' = t.id::text
          or (
            pg_catalog.jsonb_typeof(b.meta->'strategy_test_ids') = 'array'
            and (
              b.meta->'strategy_test_ids' @> pg_catalog.to_jsonb(t.id)
              or b.meta->'strategy_test_ids' @> pg_catalog.to_jsonb(t.id::text)
            )
          )
          or (
            pg_catalog.jsonb_typeof(b.meta->'test_ids') = 'array'
            and (
              b.meta->'test_ids' @> pg_catalog.to_jsonb(t.id)
              or b.meta->'test_ids' @> pg_catalog.to_jsonb(t.id::text)
            )
          )
          or exists (
            select 1
            from public.research_lessons l
            where l.test_id = t.id
              and (
                b.meta->>'research_lesson_id' = l.id::text
                or b.meta->>'lesson_id' = l.id::text
                or (
                  pg_catalog.jsonb_typeof(b.meta->'research_lesson_ids') = 'array'
                  and (
                    b.meta->'research_lesson_ids' @> pg_catalog.to_jsonb(l.id)
                    or b.meta->'research_lesson_ids' @> pg_catalog.to_jsonb(l.id::text)
                  )
                )
                or (
                  pg_catalog.jsonb_typeof(b.meta->'lesson_ids') = 'array'
                  and (
                    b.meta->'lesson_ids' @> pg_catalog.to_jsonb(l.id)
                    or b.meta->'lesson_ids' @> pg_catalog.to_jsonb(l.id::text)
                  )
                )
              )
          )
      )
  )
  select pg_catalog.jsonb_build_object(
    'n', (select count(*)::integer from tests),
    'gap', coalesce((select count(*) > 0 from tests), false),
    'tests', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'test_id', listed.test_id,
        'variant_label', listed.variant_label,
        'lesson_id', listed.lesson_id,
        'age_hours', listed.age_hours,
        'age_days', listed.age_days
      ) order by listed.tested_at, listed.test_id)
      from (
        select test_id, variant_label, lesson_id, age_hours, age_days, tested_at
        from tests
        order by tested_at, test_id
        limit 40
      ) listed
    ), '[]'::jsonb)
  );
$$;

comment on function public.survived_test_unbound() is
  'Survived strategy tests older than 24 hours that still have a lesson which is not incorporated, not retired, and not kept as a seed, and that no belief cites. A kept seed is a disposition, the same as resolved_test_undisposed: seed_kept_at set means the test is not unbound. keep_lesson_as_seed is that path. A belief cites the test when meta test_id, strategy_test_id, fd_test_id, strategy_test_ids, or test_ids names it, or cites one of its lessons by lesson_id, research_lesson_id, lesson_ids, or research_lesson_ids. n is the count. tests lists test_id, variant_label, lesson_id, age_hours, and New York calendar age_days, oldest first, at most 40. gap is true when n is above zero. Does not write. Does not make /api/health not-ok.';

revoke all on function public.survived_test_unbound()
  from public, anon, oddsborne_worker, bandit_worker;
grant execute on function public.survived_test_unbound()
  to authenticated, quantanamo_worker, desk_public_reader, service_role;

-- ---------------------------------------------------------------- compounding

-- Open means a playbook candidate: not incorporated, not retired, not a kept
-- seed, not a trade-close lesson whose episode-linked belief already exists,
-- and not an earnings_print lesson an earnings_print belief already names
-- (by research_lesson_id, or by the cycle key earnings-print:{lot_id}).
-- Recorded closes and kept seeds are their own counts.
create or replace function public.lesson_compounding()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with lesson_place as (
    select
      l.id,
      l.summary,
      l.created_at,
      l.incorporated,
      l.retired_at,
      exists (
        select 1
        from public.belief_updates b
        where coalesce(b.meta->>'kind', '') = 'trade_close_lesson'
          and b.meta->>'research_lesson_id' = l.id::text
      ) as recorded_close,
      exists (
        select 1
        from public.belief_updates b
        where coalesce(b.meta->>'kind', '') = 'earnings_print'
          and l.lesson_type = 'earnings_print'
          and (
            b.meta->>'research_lesson_id' = l.id::text
            or (
              nullif(pg_catalog.btrim(coalesce(b.meta->>'lot_id', '')), '') is not null
              and exists (
                select 1
                from public.research_cycles c
                where c.id = l.cycle_id
                  and c.external_key = 'earnings-print:' || pg_catalog.btrim(b.meta->>'lot_id')
              )
            )
          )
      ) as earnings_bound
    from public.research_lessons l
  ),
  place as (
    select
      p.id,
      p.summary,
      p.created_at,
      (
        p.incorporated is distinct from true
        and p.retired_at is null
        and p.recorded_close
      ) as recorded,
      (
        p.incorporated is distinct from true
        and p.retired_at is null
        and not p.recorded_close
        and exists (
          select 1
          from public.research_lessons l
          where l.id = p.id
            and l.seed_kept_at is not null
        )
      ) as kept,
      (
        p.incorporated is distinct from true
        and p.retired_at is null
        and not p.recorded_close
        and not p.earnings_bound
        and exists (
          select 1
          from public.research_lessons l
          where l.id = p.id
            and l.seed_kept_at is null
        )
      ) as candidate
    from lesson_place p
  ),
  later as (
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
    join place on place.id = parent.id and place.candidate
    join confirmations c on c.parent_id = parent.id
    left join caveats v on v.parent_id = parent.id
    where c.n >= 2
  ),
  -- A kept seed is already a disposition. candidate requires seed_kept_at is null,
  -- so needs and needs_disposition_n leave those rows out.
  needs as (
    select
      p.id as lesson_id,
      p.summary,
      p.created_at,
      floor(extract(epoch from (pg_catalog.now() - p.created_at)) / 86400)::integer as open_days
    from place p
    where p.candidate
      and p.created_at < pg_catalog.now() - interval '14 days'
      and not exists (
        select 1
        from public.research_lesson_repeats r
        where r.earlier_lesson_id = p.id
      )
      and not exists (
        select 1
        from public.research_lesson_repeats r
        join public.research_lessons child on child.id = r.lesson_id
        where r.earlier_lesson_id = p.id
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
         from public.belief_updates b
        where b.created_at >= pg_catalog.now() - interval '7 days'
          and (
            b.new_confidence <> b.prior_confidence
            or coalesce(b.meta->>'kind', '') = 'playbook_rule'
          )) as confidence_moves_7d,
      (select count(*)::integer
         from public.belief_updates b
        where b.created_at >= pg_catalog.now() - interval '7 days'
          and (
            coalesce(b.meta->>'kind', '') = 'trade_close_lesson'
            or b.meta ? 'owed_backfill'
            or pg_catalog.strpos(pg_catalog.lower(coalesce(b.meta->>'writer', '')), 'backfill') > 0
          )
          and coalesce(b.meta->>'kind', '') is distinct from 'playbook_rule'
          and not coalesce(b.new_confidence <> b.prior_confidence, false)) as records_7d,
      (select count(*)::integer from place where candidate) as open_lessons,
      (select count(*)::integer from place where recorded) as recorded_lessons,
      (select count(*)::integer from place where kept) as kept_seeds,
      (select count(*)::integer
         from place p
        where p.candidate
          and p.created_at < pg_catalog.now() - interval '7 days') as open_lessons_older_than_7d,
      (select count(*)::integer
         from place p
        where p.candidate
          and p.created_at < pg_catalog.now() - interval '14 days') as open_lessons_older_than_14d,
      (select count(*)::integer
         from place p
        where p.candidate
          and p.created_at < pg_catalog.now() - interval '30 days') as open_lessons_older_than_30d,
      (select count(*)::integer
         from public.research_lessons l
        where l.created_at < pg_catalog.now() - interval '21 days'
          and (
            exists (select 1 from place p where p.id = l.id and p.candidate)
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
            ((pg_catalog.now() at time zone 'America/New_York')::date
              - (max(b.created_at) at time zone 'America/New_York')::date)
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
      p.id as lesson_id,
      p.summary,
      p.created_at,
      floor(extract(epoch from (pg_catalog.now() - p.created_at)) / 86400)::integer as open_days
    from place p
    where p.candidate
    order by p.created_at, p.id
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
    'confidence_moves_7d', counts.confidence_moves_7d,
    'records_7d', counts.records_7d,
    'open_lessons', counts.open_lessons,
    'recorded_lessons', counts.recorded_lessons,
    'kept_seeds', counts.kept_seeds,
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
      or (counts.days_since_last_incorporation >= 5 and counts.lessons_7d >= 5)
      or exists (select 1 from aged)
      or (select a.stalled from aging a),
    'reason', nullif(btrim(concat_ws('; ',
      case
        when counts.days_since_last_incorporation >= 5 and counts.lessons_7d >= 5 then
          'No lesson folded into the playbook in '
          || counts.days_since_last_incorporation::text
          || case when counts.days_since_last_incorporation = 1 then ' day' else ' days' end
          || ' while '
          || counts.lessons_7d::text
          || ' arrived'
      end,
      case
        when counts.lessons_7d >= 5 and counts.playbook_rules_7d = 0
          and not (counts.days_since_last_incorporation >= 5 and counts.lessons_7d >= 5) then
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
  'Lesson to belief compounding. confidence_moves_7d counts beliefs in 7 days whose new_confidence differs from prior_confidence, plus playbook_rule rows. records_7d counts zero-delta trade_close_lesson rows and backfill rows in that window; those are not learning. open_lessons are playbook candidates: not incorporated, not retired, not a kept seed, not a trade-close lesson that already has its episode-linked belief, and not an earnings_print lesson an earnings_print belief already names. recorded_lessons and kept_seeds are those other counts. days_since_last_incorporation is New York calendar days since the newest playbook_rule belief. stalled is true when that gap is at least 5 days and lessons_7d is at least 5, or lessons_7d is at least 5 and playbook_rules_7d is 0 and the 5-day sentence does not already cover it, or a ready lesson has been open more than 3 days, or open candidates older than 14 days grew week over week or that count is over 10. reason includes "No lesson folded into the playbook in N days while M arrived" for the 5-day gap. Does not incorporate, retire, write a belief, or make /api/health not-ok.';

revoke all on function public.lesson_compounding() from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker;
grant execute on function public.lesson_compounding() to service_role;

comment on column public.v_ledger_watchdog.lesson_compounding is
  'Lesson to belief compounding from public.lesson_compounding(). Null when this role cannot execute that function. confidence_moves_7d is beliefs whose confidence changed, plus playbook rules. records_7d is zero-delta trade-close and backfill rows, not learning. open_lessons are playbook candidates. recorded_lessons and kept_seeds are separate. stalled and reason are the learning-loop sentence, including a 5-day calendar gap. Does not incorporate a lesson. Does not make /api/health not-ok.';

-- ---------------------------------------------------------------- watchdog column

create or replace function private.apply_survived_test_watchdog()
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
      and column_name = 'survived_test_unbound'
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
  if def ilike '%jsonb_populate_record%' then
    raise exception 'v_ledger_watchdog still names jsonb_populate_record';
  end if;

  -- Plain select expressions over the current definition. The new view does
  -- not name its own row type and does not call jsonb_populate_record.
  select pg_catalog.string_agg(
    case c.column_name
      when 'learning_gaps' then
        '(coalesce(w.learning_gaps, ''{}''::jsonb) || pg_catalog.jsonb_build_object(''survived_test_unbound'', s.n)) as learning_gaps'
      when 'learning_stalls' then
        'case when s.n > 0 then coalesce(w.learning_stalls, ''[]''::jsonb) || pg_catalog.jsonb_build_array(s.line) else w.learning_stalls end as learning_stalls'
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
    || ', s.payload as survived_test_unbound from (' || def || ') w '
    || 'cross join lateral (select d.doc as payload, coalesce((d.doc->>''n'')::integer, 0) as n, '
    || 'case when coalesce((d.doc->>''n'')::integer, 0) = 1 then '
    || '''Test '' || coalesce(d.doc->''tests''->0->>''test_id'', '''') || '' survived and is not yet bound'' '
    || '|| case when coalesce(d.doc->''tests''->0->>''lesson_id'', '''') <> '''' '
    || 'then ''. Lesson '' || (d.doc->''tests''->0->>''lesson_id'') else '''' end '
    || 'else coalesce((d.doc->>''n'')::integer, 0)::text || '' survived tests are not yet bound'' end as line '
    || 'from (select public.survived_test_unbound() as doc offset 0) d) s';

  if had_base then
    execute 'create or replace view public.v_ledger_watchdog_base with (security_invoker = true) as select * from public.v_ledger_watchdog';
    execute 'comment on view public.v_ledger_watchdog_base is '
      || pg_catalog.quote_literal('Same rows as v_ledger_watchdog. survived_test_unbound lists survived tests with no citing belief and no disposition. Does not make /api/health not-ok.');
    execute 'grant select on public.v_ledger_watchdog_base to authenticated, quantanamo_worker, desk_public_reader, service_role';
  end if;

  execute 'comment on column public.v_ledger_watchdog.survived_test_unbound is '
    || pg_catalog.quote_literal('Survived strategy tests older than 24 hours that still have a lesson which is not incorporated, not retired, and not kept as a seed, and that no belief cites. A kept seed is a disposition. From public.survived_test_unbound(). n is the count. tests lists test_id, variant_label, lesson_id, age_hours, and age_days. gap is true when n is above zero. learning_gaps.survived_test_unbound is that count. A sentence is added to learning_stalls when the gap is on. Does not make /api/health not-ok.');
end
$$;

revoke all on function private.apply_survived_test_watchdog() from public, anon, authenticated;
set local lock_timeout = '10s';
select private.apply_survived_test_watchdog();
drop function private.apply_survived_test_watchdog();

grant select on public.v_ledger_watchdog
  to authenticated, quantanamo_worker, desk_public_reader, service_role;
