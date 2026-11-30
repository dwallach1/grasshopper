-- A quiet ontology grind raised learning_loop while learning_stalls was empty.
-- Earnings names with no sector row are the usual cause: the proposer skips
-- them, and Postgres cannot call Robinhood to fill the row.
--
-- sector_gaps is that count, from the same names symbol_sector_gaps lists.
-- Tickers are included only when the caller can already read symbol_sectors.
-- desk_public_reader cannot. This file does not grant that table, and it does
-- not grant symbol_sector_gaps. The public desk publishes the count and a
-- sentence. service_role sees the tickers because it can already read the
-- table; grasshopper_touch_heartbeat returns them beside learning_stalls.
--
-- Retired stewards stay out of the queued-test sentences. The grind sentence
-- is not a steward. Nothing here changes a trade, a lesson, or a candidate.

create or replace function private.watchdog_sector_gaps()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor text := current_setting('role', true);
  v_gaps jsonb;
  v_symbols jsonb;
  v_n integer;
  v_window integer;
  v_listed jsonb;
begin
  if v_actor is null or v_actor in ('', 'none') then
    v_actor := session_user;
  end if;

  -- Same names as symbol_sector_gaps. The owner runs that function. The
  -- ticker list is returned only for a role that can already select the table.
  v_gaps := public.symbol_sector_gaps('{}'::jsonb);
  v_symbols := coalesce(v_gaps->'symbols', '[]'::jsonb);
  if jsonb_typeof(v_symbols) is distinct from 'array' then
    v_symbols := '[]'::jsonb;
  end if;
  v_n := coalesce(jsonb_array_length(v_symbols), 0);
  v_window := coalesce((v_gaps->>'window_days')::integer, 45);

  if not has_table_privilege(v_actor, 'public.symbol_sectors', 'select') then
    return jsonb_build_object('n', v_n, 'window_days', v_window);
  end if;

  select coalesce(jsonb_agg(elem.symbol order by elem.ord), '[]'::jsonb)
    into v_listed
  from jsonb_array_elements_text(v_symbols) with ordinality as elem(symbol, ord)
  where elem.ord <= 30;

  return jsonb_build_object(
    'n', v_n,
    'symbols', coalesce(v_listed, '[]'::jsonb),
    'window_days', v_window
  );
end;
$$;

comment on function private.watchdog_sector_gaps() is
  'Count of names on a recent lot or earnings sheet with no sector row in the last 30 days, the 45-day window, and up to 30 tickers sorted. Tickers are omitted when the caller cannot select symbol_sectors. Does not assign a sector.';

create or replace function private.ontology_grind_notice(
  p_learning_loop boolean,
  p_gap_n integer,
  p_proposed integer
)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'reason', case
      when coalesce(p_learning_loop, false) is not true then null
      when coalesce(p_gap_n, 0) > 0 then 'sector_gaps'
      when p_proposed = 0 then 'no_new_keys'
      else null
    end,
    'line', case
      when coalesce(p_learning_loop, false) is not true then null
      when coalesce(p_gap_n, 0) = 1 then
        'Ontology grind is starved: 1 earnings name has no sector. Fill it from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.'
      when coalesce(p_gap_n, 0) > 1 then format(
        'Ontology grind is starved: %s earnings names have no sector. Fill them from Robinhood fundamentals with upsert_symbol_sector, then run propose_ontology_candidates.',
        p_gap_n
      )
      when p_proposed = 0 then
        'Ontology grind is starved: the last pass proposed nothing new, and every recent earnings name already has a sector. Notes are still arriving.'
      else
        'Ontology has gone more than 72 hours without a new candidate, and notes are still arriving.'
    end
  );
$$;

comment on function private.ontology_grind_notice(boolean, integer, integer) is
  'Why a quiet ontology grind is quiet. reason is sector_gaps, no_new_keys, or null. line is the sentence learning_stalls adds when the grind flag is on. Does not read a table.';

revoke all on function private.watchdog_sector_gaps() from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
revoke all on function private.ontology_grind_notice(boolean, integer, integer) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
revoke usage on schema private from desk_public_reader;

-- service_role reads the security-invoker watchdog for the public bundle.
-- quantanamo_worker can read it too. desk_public_reader is not granted these
-- functions. It is not granted symbol_sectors or symbol_sector_gaps either.
-- Tickers are returned only to a role that can already select symbol_sectors.
grant execute on function private.watchdog_sector_gaps()
  to quantanamo_worker, service_role;
grant execute on function private.ontology_grind_notice(boolean, integer, integer)
  to quantanamo_worker, service_role;

revoke all on table public.symbol_sectors from desk_public_reader;
revoke all on function public.symbol_sector_gaps(jsonb) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.symbol_sector_gaps(jsonb) to quantanamo_worker, service_role;

create or replace view public.v_ledger_watchdog
with (security_invoker = true)
as
select
  core.checked_at,
  core.invalidation_breaches,
  core.breaches_actionable,
  core.breaches_review_at_open,
  core.lots_missing_invalidation,
  core.integrity_issues,
  core.integrity_errors,
  core.integrity,
  core.open_lots,
  core.exposure_over_budget,
  core.exposure,
  core.learning_gaps,
  core.unscoreable_decisions,
  core.breaches_escalated,
  core.escalated,
  core.equity_implied_move_gaps,
  core.stale_queued_tests,
  core.unlinked_named_lessons,
  (core.ontology_freshness - 'learning_loop_line') as ontology_freshness,
  core.learning_stalls || case
    when nullif(btrim(core.ontology_freshness->>'learning_loop_line'), '') is null then '[]'::jsonb
    else jsonb_build_array(core.ontology_freshness->>'learning_loop_line')
  end as learning_stalls,
  core.research_id_sequences,
  core.rules_not_taking,
  core.lesson_came_back,
  core.earnings_sheet_stale,
  core.unclassified_repeats
from (
select now() as checked_at,
  (select count(*) from public.v_invalidation_breaches)::integer as invalidation_breaches,
  (select count(*) from public.v_invalidation_breaches where action_hint = 'exit_full_lot')::integer as breaches_actionable,
  (select count(*) from public.v_invalidation_breaches where action_hint = 'review_at_open')::integer as breaches_review_at_open,
  (select count(*) from public.v_open_lots_missing_invalidation)::integer as lots_missing_invalidation,
  (select count(*) from public.v_ledger_integrity)::integer as integrity_issues,
  (select count(*) from public.v_ledger_integrity where severity = 'error')::integer as integrity_errors,
  coalesce((select jsonb_object_agg(c.check_name, c.n)
            from (select check_name, count(*)::integer as n from public.v_ledger_integrity group by check_name) c),
           '{}'::jsonb) as integrity,
  (select count(*) from public.v_open_lot_marks)::integer as open_lots,
  (select count(*) from public.v_exposure_usage where risk_headroom < 0)::integer as exposure_over_budget,
  coalesce((select jsonb_object_agg(x.steward, jsonb_build_object('unit', x.unit, 'open_risk', x.open_risk,
              'risk_budget', x.risk_budget, 'used_share', x.used_share, 'headroom', x.risk_headroom,
              'risk_basis', x.risk_basis))
            from public.v_exposure_usage x), '{}'::jsonb) as exposure,
  coalesce((
    select jsonb_build_object(
      'quantanamo', count(*) filter (where g.steward = 'quantanamo'),
      'oddsborne', count(*) filter (where g.steward = 'oddsborne'),
      'bandit', count(*) filter (where g.steward = 'bandit'),
      'lots', coalesce((
        select jsonb_agg(jsonb_build_object(
          'steward', recent.steward,
          'lot_table', recent.lot_table,
          'lot_id', recent.lot_id
        ) order by recent.closed_at desc)
        from (
          select steward, lot_table, lot_id, closed_at
          from public.v_learning_loop_gaps
          order by closed_at desc
          limit 24
        ) recent
      ), '[]'::jsonb)
    )
    from public.v_learning_loop_gaps g
  ), '{"quantanamo":0,"oddsborne":0,"bandit":0,"lots":[]}'::jsonb) as learning_gaps,
  coalesce((
    select jsonb_build_object(
      'quantanamo', count(*) filter (where c.steward = 'quantanamo'),
      'oddsborne', count(*) filter (where c.steward = 'oddsborne'),
      'bandit', count(*) filter (where c.steward = 'bandit')
    )
    from public.decision_candidates c
    where not public.decision_is_scoreable(c.instrument, c.side, c.book_price, c.venue, c.meta)
      and coalesce(c.meta->>'superseded', '') <> 'true'
  ), '{"quantanamo":0,"oddsborne":0,"bandit":0}'::jsonb) as unscoreable_decisions,
  (select count(*) from public.v_invalidation_breaches where escalated)::integer as breaches_escalated,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'steward', b.steward,
      'lot_table', b.lot_table,
      'lot_id', b.lot_id,
      'instrument', b.instrument,
      'first_seen_at', b.first_seen_at,
      'breach_age_minutes', b.breach_age_minutes,
      'escalation', b.escalation,
      'sentence', b.sentence
    ) order by b.first_seen_at)
    from public.v_invalidation_breaches b
    where b.escalated
  ), '[]'::jsonb) as escalated,
  (select count(*)::integer from public.v_equity_implied_move_gaps) as equity_implied_move_gaps,
  coalesce((
    select jsonb_build_object(
      'n', count(*)::integer,
      'quantanamo', count(*) filter (where s.steward = 'quantanamo')::integer,
      'oddsborne', count(*) filter (where s.steward = 'oddsborne')::integer,
      'bandit', count(*) filter (where s.steward = 'bandit')::integer,
      'unknown', count(*) filter (
        where s.steward is distinct from 'quantanamo'
          and s.steward is distinct from 'oddsborne'
          and s.steward is distinct from 'bandit'
      )::integer,
      'theses', coalesce((
        select jsonb_agg(jsonb_build_object(
          'thesis_id', g.thesis_id,
          'steward', g.steward,
          'n', g.n
        ) order by g.n desc, g.thesis_id)
        from (
          select thesis_id, steward, count(*)::integer as n
          from public.v_stale_queued_tests
          group by thesis_id, steward
        ) g
      ), '[]'::jsonb)
    )
    from public.v_stale_queued_tests s
  ), '{"n":0,"quantanamo":0,"oddsborne":0,"bandit":0,"unknown":0,"theses":[]}'::jsonb) as stale_queued_tests,
  (
    select count(*)::integer
    from public.research_lessons l
    where l.incorporated = false
      and l.test_id is null
      and public.lesson_names_preregistered_test(l.summary)
  ) as unlinked_named_lessons,
  (
    select jsonb_build_object(
      'last_first_seen_at', agg.first_seen,
      'last_seen_at', agg.last_seen,
      'newest_evidence_at', ev.newest,
      'last_run_at', run.ran_at,
      'evidence_through', run.evidence_through,
      'considered', run.considered,
      'proposed', run.proposed,
      'skipped', run.skipped,
      'lag_hours', case
        when run.ran_at is null then null::numeric
        when ev.newest is not null and (run.evidence_through is null or run.evidence_through < ev.newest)
          then round((extract(epoch from (ev.newest - coalesce(run.evidence_through, run.ran_at))) / 3600.0)::numeric, 1)
        else round((extract(epoch from (now() - run.ran_at)) / 3600.0)::numeric, 1)
      end,
      'lagging',
        run.ran_at is null
        or run.ok is distinct from true
        or run.ran_at < now() - interval '8 hours'
        or (
          ev.newest is not null
          and (run.evidence_through is null or run.evidence_through < ev.newest)
        ),
      'created_7d', agg.created_7d,
      'pending', agg.pending,
      'starved', agg.starved,
      'learning_loop', loop.flag,
      'sector_gaps', gaps.sector_gaps,
      'learning_loop_reason', note.notice->>'reason',
      'learning_loop_line', note.notice->>'line'
    )
    from (
      select
        max(c.first_seen_at) as first_seen,
        max(c.last_seen_at) as last_seen,
        count(*) filter (where c.first_seen_at >= now() - interval '7 days')::integer as created_7d,
        count(*) filter (where c.status = 'pending')::integer as pending,
        max(c.first_seen_at) is null
          or max(c.first_seen_at) < now() - interval '7 days' as starved
      from public.ontology_candidates c
    ) agg
    cross join (
      select max(stamps.v) as newest
      from (
        select b.created_at as v from public.bookmarks b
        union all
        select b.fetched_at from public.bookmarks b
        union all
        select b.classified_at from public.bookmarks b
        union all
        select l.created_at from public.research_lessons l
      ) stamps(v)
    ) ev
    left join lateral (
      select r.ran_at, r.ok, r.considered, r.proposed, r.skipped, r.evidence_through
      from public.ontology_proposer_runs r
      where r.ok
      order by r.ran_at desc
      limit 1
    ) run on true
    cross join lateral (
      select private.watchdog_sector_gaps() as sector_gaps
    ) gaps
    cross join lateral (
      select (
        (agg.first_seen is null or agg.first_seen < now() - interval '72 hours')
        and ev.newest is not null
        and (agg.first_seen is null or ev.newest > agg.first_seen)
      ) as flag
    ) loop
    cross join lateral (
      select private.ontology_grind_notice(
        loop.flag,
        coalesce((gaps.sector_gaps->>'n')::integer, 0),
        run.proposed
      ) as notice
    ) note
  ) as ontology_freshness,
  coalesce((
    select jsonb_agg(stalled.line order by stalled.trading_days desc, stalled.test_id)
    from (
      select
        s.trading_days,
        s.test_id,
        format(
          'A test of %s has been waiting %s trading %s. Lessons that depend on it still have no verdict.',
          replace(s.thesis_id, '_', ' '),
          s.trading_days,
          case when s.trading_days = 1 then 'day' else 'days' end
        ) as line
      from public.v_stale_queued_tests s
      where not exists (
        select 1
        from public.desk_agents a
        where a.slug = s.steward
          and a.status = 'retired'
      )
    ) stalled
  ), '[]'::jsonb) as learning_stalls,
  jsonb_build_object(
    'research_cycles', public.research_id_sequence_state('research_cycles'),
    'research_lessons', public.research_id_sequence_state('research_lessons')
  ) as research_id_sequences,
  lineage.rules_not_taking,
  lineage.lesson_came_back,
  public.earnings_sheet_staleness(now()) as earnings_sheet_stale,
  lineage.unclassified_repeats
from (select 1) as one
left join lateral (
  with recursive walk as (
    select l.id as root_id,
           l.id as lesson_id,
           array[l.id] as path,
           0 as depth
    from public.research_lessons l
    union all
    select w.root_id,
           e.lesson_id,
           w.path || e.lesson_id,
           w.depth + 1
    from walk w
    join public.research_lesson_repeats e on e.earlier_lesson_id = w.lesson_id
    where e.lesson_id <> all (w.path)
      and w.depth < 12
  ),
  sized as (
    select root_id,
           array_agg(distinct lesson_id order by lesson_id) as lesson_ids
    from walk
    group by root_id
  ),
  long_enough as (
    select s.root_id, s.lesson_ids
    from sized s
    join public.research_lessons root on root.id = s.root_id
    where root.incorporated
      and cardinality(s.lesson_ids) >= 3
  ),
  kept as (
    select le.root_id, le.lesson_ids
    from long_enough le
    where not exists (
      select 1
      from long_enough other
      where other.root_id <> le.root_id
        and le.root_id = any (other.lesson_ids)
    )
  ),
  repeat_roles as (
    select k.root_id,
           l.id as lesson_id,
           l.created_at,
           l.summary,
           -- A null or unknown lineage_role is unclassified. It is not a
           -- violation, and it is left out of the status choice, so it cannot
           -- by itself set not_taking or fix_failed. rule_cost stays explicit.
           coalesce(
             case
               when l.lineage_role in ('violation', 'confirmation', 'refinement', 'rule_cost') then l.lineage_role
             end,
             'unclassified'
           ) as role
    from kept k
    join public.research_lessons l on l.id = any (k.lesson_ids)
    where l.id <> k.root_id
  )
  select
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'lesson_ids', to_jsonb(k.lesson_ids),
          'thesis_id', root.thesis_id,
          'summary', latest.summary,
          'came_back', cardinality(k.lesson_ids) - 1,
          'violations', (
            select count(*)::integer
            from repeat_roles r
            where r.root_id = k.root_id
              and r.role = 'violation'
          ),
          'unclassified', (
            select count(*)::integer
            from repeat_roles r
            where r.root_id = k.root_id
              and r.role = 'unclassified'
          ),
          'rule_costs', (
            select count(*)::integer
            from repeat_roles r
            where r.root_id = k.root_id
              and r.role = 'rule_cost'
          ),
          'cost_summaries', coalesce((
            select jsonb_agg(r.summary order by r.created_at, r.lesson_id)
            from repeat_roles r
            where r.root_id = k.root_id
              and r.role = 'rule_cost'
          ), '[]'::jsonb),
          'fix_ref', fx.fix_ref,
          'shipped_at', fx.shipped_at,
          'status', case
            when fx.shipped_at is not null and not exists (
              select 1
              from repeat_roles r
              where r.root_id = k.root_id
                and r.created_at > fx.shipped_at
                and r.role <> 'unclassified'
            ) then 'fix_shipped_watching'
            when exists (
              select 1
              from repeat_roles r
              where r.root_id = k.root_id
                and r.role = 'rule_cost'
                and r.created_at > coalesce((
                  select max(inc.created_at)
                  from public.research_lessons inc
                  where inc.id = any (k.lesson_ids)
                    and inc.incorporated
                ), '-infinity'::timestamptz)
                and (fx.shipped_at is null or r.created_at > fx.shipped_at)
            ) and not exists (
              select 1
              from repeat_roles r
              where r.root_id = k.root_id
                and r.created_at > coalesce((
                  select max(inc.created_at)
                  from public.research_lessons inc
                  where inc.id = any (k.lesson_ids)
                    and inc.incorporated
                ), '-infinity'::timestamptz)
                and (fx.shipped_at is null or r.created_at > fx.shipped_at)
                and r.role <> 'unclassified'
                and r.role is distinct from 'rule_cost'
            ) then 'costing'
            when exists (
              select 1
              from repeat_roles v
              where v.root_id = k.root_id
                and v.role = 'violation'
                and (fx.shipped_at is null or v.created_at > fx.shipped_at)
                and not exists (
                  select 1
                  from repeat_roles c
                  where c.root_id = v.root_id
                    and c.role = 'confirmation'
                    and (c.created_at, c.lesson_id) > (v.created_at, v.lesson_id)
                    and (fx.shipped_at is null or c.created_at > fx.shipped_at)
                )
            ) then case
              when fx.shipped_at is null then 'not_taking'
              else 'fix_failed'
            end
            when not exists (
              select 1
              from repeat_roles r
              where r.root_id = k.root_id
                and (fx.shipped_at is null or r.created_at > fx.shipped_at)
                and r.role <> 'unclassified'
                and r.role is distinct from 'confirmation'
            ) then 'holding'
            when not exists (
              select 1
              from repeat_roles r
              where r.root_id = k.root_id
                and (fx.shipped_at is null or r.created_at > fx.shipped_at)
                and r.role <> 'unclassified'
                and r.role is distinct from 'refinement'
            ) then 'refining'
            else case
              when (
                select r.role
                from repeat_roles r
                where r.root_id = k.root_id
                  and (fx.shipped_at is null or r.created_at > fx.shipped_at)
                  and r.role <> 'unclassified'
                order by r.created_at desc, r.lesson_id desc
                limit 1
              ) = 'confirmation' then 'holding'
              when (
                select r.role
                from repeat_roles r
                where r.root_id = k.root_id
                  and (fx.shipped_at is null or r.created_at > fx.shipped_at)
                  and r.role <> 'unclassified'
                order by r.created_at desc, r.lesson_id desc
                limit 1
              ) = 'rule_cost' then 'costing'
              else 'refining'
            end
          end,
          'failed_lesson_id', case
            when fx.shipped_at is null then null
            else (
              select v.lesson_id
              from repeat_roles v
              where v.root_id = k.root_id
                and v.role = 'violation'
                and v.created_at > fx.shipped_at
                and not exists (
                  select 1
                  from repeat_roles c
                  where c.root_id = v.root_id
                    and c.role = 'confirmation'
                    and (c.created_at, c.lesson_id) > (v.created_at, v.lesson_id)
                    and c.created_at > fx.shipped_at
                )
              order by v.created_at, v.lesson_id
              limit 1
            )
          end
        )
        order by k.lesson_ids[cardinality(k.lesson_ids)] desc
      )
      from kept k
      join public.research_lessons root on root.id = k.root_id
      join public.research_lessons latest
        on latest.id = k.lesson_ids[cardinality(k.lesson_ids)]
      left join lateral (
        select f.fix_ref, f.shipped_at
        from public.research_lesson_fixes f
        where f.lesson_id = any (k.lesson_ids)
        order by f.shipped_at desc, f.id desc
        limit 1
      ) fx on true
    ), '[]'::jsonb) as rules_not_taking,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'lesson_id', s.root_id,
          'came_back', cardinality(s.lesson_ids) - 1
        )
        order by cardinality(s.lesson_ids) desc, s.root_id
      )
      from sized s
      where cardinality(s.lesson_ids) > 1
    ), '[]'::jsonb) as lesson_came_back,
    coalesce((
      select count(distinct r.lesson_id)::integer
      from repeat_roles r
      where r.role = 'unclassified'
    ), 0) as unclassified_repeats
) lineage on true
) core;


comment on view public.v_ledger_watchdog is
  'Read-only ledger counts. breaches_escalated and escalated are actionable breaches past the next check or the 15-minute window. learning_gaps, unscoreable_decisions, equity_implied_move_gaps, stale_queued_tests, learning_stalls, unlinked_named_lessons, ontology_freshness, and research_id_sequences are not trading breaches and do not make /api/health not-ok. Escalation does not make /api/health not-ok either: it is the sell-now line. stale_queued_tests counts queued strategy tests that have waited at least five NYSE sessions, by steward and thesis. learning_stalls is that list in plain sentences, with retired stewards left out, plus one sentence when the ontology grind has gone quiet. grasshopper_touch_heartbeat returns that same list beside escalated, and sector_gaps with the tickers when the caller can already read symbol_sectors. unlinked_named_lessons counts open lessons whose summary names a preregistered test and whose test_id is still null. ontology_freshness is the proposer run: last_run_at, evidence_through, considered, proposed, skipped, and lagging only when that run is missing, older than eight hours, or newer notes arrived after evidence_through. A run that proposed nothing is not lagging. learning_loop is true when last_first_seen_at is null or older than 72 hours and a bookmark or lesson is newer than that first-seen. It is the learning-loop flag for a starved ontology grind. sector_gaps is how many names on a recent lot or earnings sheet have no sector row, the window in days, and those tickers sorted, at most 30, only when the caller can already read symbol_sectors. The published desk carries the count and the window. Tickers stay on the row only for a role that can already read symbol_sectors.  learning_loop_reason is sector_gaps when that flag is true and the count is above zero, no_new_keys when that flag is true, the count is zero, and the last pass proposed nothing, and null otherwise. When that flag is true, learning_stalls adds one sentence that says why. Queued-test sentences still leave out retired stewards. The grind sentence is not a steward. It does not make /api/health not-ok. research_id_sequences is max(id), identity last_value, is_called, and lagging for research_cycles and research_lessons. lagging is true when last_value is behind max(id), or the sequence has not been called and last_value is not past max(id). It does not call setval. rules_not_taking lists an incorporated lesson that later lessons cite again, directly or through the ones in between, when that chain is at least 3 lessons long. A lesson already inside a longer chain is not listed on its own. lesson_ids run oldest first. summary is the newest lesson in the chain. came_back is how many lessons followed the first. violations is how many later lessons have role violation. A null or unknown lineage_role on a repeat is unclassified. It is not counted in violations, and it is left out of the status choice, so it cannot by itself set not_taking or fix_failed. unclassified counts those lessons on the chain. unclassified_repeats is that count across the chains. rule_cost means the rule was obeyed and the pass left a qualified winner behind. It is not a violation. rule_costs counts those lessons. cost_summaries are their texts. fix_ref and shipped_at are the newest research_lesson_fixes row whose lesson is in the chain. came_back still counts every later lesson. status is costing when every classified lesson after the latest incorporated lesson in the chain, and after a shipped fix when there is one, is rule_cost. An unclassified lesson does not change that. status is not_taking when a later lesson broke the rule and no later lesson says it held, holding when the later lessons say the rule held, and refining when they only narrow it. fix_shipped_watching stays when a fix is recorded and no classified lesson citing the chain was created after shipped_at. An unclassified lesson does not end that watch. fix_failed is a later lesson that broke the rule after shipped_at. failed_lesson_id is that lesson. A confirmation after the fix does not fail it. A rule_cost after the fix does not fail it. Only not_taking and fix_failed are the alarm. costing is a review, not the alarm. lesson_came_back is that count for every lesson cited at least once, including a single repeat. rules_not_taking and lesson_came_back do not make /api/health not-ok. earnings_sheet_stale is stale, last_sheet_at, sessions_missed, and latest_entry_session. stale is true when no research_queue row with source earnings_sheet covers the latest NYSE entry session. A row written before that session close is for that session. A row written after the close, or on a day that is not a session, is for the next session. sessions_missed counts NYSE sessions after the last covered entry session through the latest one, and is null when no sheet has covered a session up to that day. Holidays in us_equity_market_calendar are not sessions. It does not make /api/health not-ok.';

comment on column public.v_ledger_watchdog.research_id_sequences is
  'Identity sequence versus max(id) for research_cycles and research_lessons. lagging is true when last_value is behind max(id), or the sequence has not been called and last_value is not past max(id). An empty table is not lagging. It does not call setval and it does not make /api/health not-ok.';


comment on column public.v_ledger_watchdog.rules_not_taking is
  'Incorporated lessons re-taught at least twice (chain length at least 3), oldest lesson in the chain first. Each item has lesson_ids, thesis_id, the newest summary, came_back, violations, unclassified, rule_costs, cost_summaries, fix_ref, shipped_at, status, and failed_lesson_id. violations counts later lessons whose role is violation. A null or unknown lineage_role on a repeat is unclassified. It is not counted in violations, and it is left out of the status choice, so it cannot by itself set not_taking or fix_failed. unclassified counts those lessons on the chain. unclassified_repeats is that count across the chains. rule_cost means the rule was obeyed and the pass left a qualified winner behind. It is not a violation. rule_costs counts those lessons. cost_summaries are their texts. came_back still counts every later lesson. status is costing when every classified lesson after the latest incorporated lesson in the chain, and after a shipped fix when there is one, is rule_cost. An unclassified lesson does not change that. status is not_taking when a later lesson broke the rule and no later lesson says it held, holding when the later lessons say the rule held, and refining when they only narrow it. fix_shipped_watching stays when a fix is recorded and no classified lesson citing the chain was created after shipped_at. An unclassified lesson does not end that watch. fix_failed is a later lesson that broke the rule after shipped_at. failed_lesson_id is that lesson. A confirmation after the fix does not fail it. A rule_cost after the fix does not fail it. Only not_taking and fix_failed are the alarm. costing is a review, not the alarm. A lesson already inside a longer chain is left out. Does not make /api/health not-ok.';

comment on column public.v_ledger_watchdog.lesson_came_back is
  'How many later lessons cite this lesson, directly or through the ones in between. One repeat is included. Absent from rules_not_taking until the chain reaches 3. Does not make /api/health not-ok.';


comment on column public.v_ledger_watchdog.earnings_sheet_stale is
  'stale, last_sheet_at, sessions_missed, and latest_entry_session for source earnings_sheet. stale is true when no row covers the latest NYSE entry session. sessions_missed counts sessions after the last covered entry session through that day, and is null when no sheet has covered a session up to that day. Does not make /api/health not-ok.';


grant select on public.v_ledger_watchdog
  to authenticated, quantanamo_worker, desk_public_reader, service_role;

comment on column public.v_ledger_watchdog.unclassified_repeats is
  'How many later lessons in the rules_not_taking chains have no lineage_role, or a role outside violation, confirmation, refinement, and rule_cost. Not a break. Does not make /api/health not-ok.';

-- The live database still has an older copy, v_ledger_watchdog_base, that
-- nothing in this repo selects. Fresh installs never create it. When it is
-- already there, point it at the watchdog so a leftover reader sees the same
-- rows, including unclassified_repeats. Grants already on the view stay.
do $base$
begin
  if to_regclass('public.v_ledger_watchdog_base') is not null then
    execute 'create or replace view public.v_ledger_watchdog_base with (security_invoker = true) as select * from public.v_ledger_watchdog';
    execute $comment$comment on view public.v_ledger_watchdog_base is 'Same rows as v_ledger_watchdog. A blank repeat role is unclassified, not a break. Does not make /api/health not-ok.'$comment$;
  end if;
end
$base$;

create or replace function public.grasshopper_touch_heartbeat(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_at timestamptz;
  v_stalls jsonb;
  v_gaps jsonb;
begin
  update public.desk_agents set heartbeat_at = now(), updated_at = now()
   where slug = 'grasshopper' returning heartbeat_at into v_at;
  perform public.note_actionable_breaches(jsonb_build_object(
    'check_key', 'heartbeat:grasshopper:' || to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI')));
  select coalesce(w.learning_stalls, '[]'::jsonb),
         w.ontology_freshness->'sector_gaps'
    into v_stalls, v_gaps
  from public.v_ledger_watchdog w;
  return jsonb_build_object(
    'heartbeat_at', v_at,
    'escalated', public.escalated_breaches('{}'::jsonb),
    'learning_stalls', coalesce(v_stalls, '[]'::jsonb),
    'sector_gaps', coalesce(v_gaps, jsonb_build_object('n', 0, 'window_days', 45))
  );
end;
$$;

comment on function public.grasshopper_touch_heartbeat(jsonb) is
  'Ledger steward heartbeat. select public.grasshopper_touch_heartbeat(''{}''::jsonb). Returns heartbeat_at, escalated (sell now), learning_stalls (queued tests waiting at least five trading days, retired stewards excluded, plus one sentence when the ontology grind has gone quiet), and sector_gaps (the count, the window, and the tickers when this role can already read symbol_sectors). service_role only; no grasshopper_worker login. Does not change a test, a lesson, or a sector.';

revoke all on function public.grasshopper_touch_heartbeat(jsonb) from public, anon, authenticated;
grant execute on function public.grasshopper_touch_heartbeat(jsonb) to service_role;
