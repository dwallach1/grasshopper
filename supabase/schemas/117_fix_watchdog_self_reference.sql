-- v_ledger_watchdog carried a self-reference: a populate-record call on its own row type
-- inside its own definition. The public desk read of the view ran for minutes and /api/health
-- returned 503. This rewrites the view with the same 28 columns in the same order as
-- 20261208190239 closed_clip_feedback_watchdog, and resolved_test_undisposed as column 29, all
-- as plain select expressions over public.resolved_test_undisposed(). Same column names and
-- types, so create or replace keeps every grant. Does not drop v_ledger_watchdog_base.
set local lock_timeout = '10s';
set local search_path = public;

create or replace view public.v_ledger_watchdog
with (security_invoker = true)
as
select
  w.checked_at as checked_at,
  w.invalidation_breaches as invalidation_breaches,
  w.breaches_actionable as breaches_actionable,
  w.breaches_review_at_open as breaches_review_at_open,
  w.lots_missing_invalidation as lots_missing_invalidation,
  w.integrity_issues as integrity_issues,
  w.integrity_errors as integrity_errors,
  w.integrity as integrity,
  w.open_lots as open_lots,
  w.exposure_over_budget as exposure_over_budget,
  w.exposure as exposure,
  (coalesce(w.learning_gaps, '{}'::jsonb) || jsonb_build_object('resolved_test_undisposed', g.past_grace)) as learning_gaps,
  w.unscoreable_decisions as unscoreable_decisions,
  w.breaches_escalated as breaches_escalated,
  w.escalated as escalated,
  w.equity_implied_move_gaps as equity_implied_move_gaps,
  w.stale_queued_tests as stale_queued_tests,
  w.unlinked_named_lessons as unlinked_named_lessons,
  w.ontology_freshness as ontology_freshness,
  case when g.past_grace > 0 then coalesce(w.learning_stalls, '[]'::jsonb) || jsonb_build_array(g.line) else w.learning_stalls end as learning_stalls,
  w.research_id_sequences as research_id_sequences,
  w.rules_not_taking as rules_not_taking,
  w.lesson_came_back as lesson_came_back,
  w.earnings_sheet_stale as earnings_sheet_stale,
  w.unclassified_repeats as unclassified_repeats,
  w.unnamed_pass_reversals as unnamed_pass_reversals,
  w.lesson_compounding as lesson_compounding,
  w.closed_clip_feedback as closed_clip_feedback,
  g.payload as resolved_test_undisposed
from (
SELECT checked_at,
    invalidation_breaches,
    breaches_actionable,
    breaches_review_at_open,
    lots_missing_invalidation,
    integrity_issues,
    integrity_errors,
    integrity,
    open_lots,
    exposure_over_budget,
    exposure,
    learning_gaps,
    unscoreable_decisions,
    breaches_escalated,
    escalated,
    equity_implied_move_gaps,
    stale_queued_tests,
    unlinked_named_lessons,
    ontology_freshness,
    learning_stalls,
    research_id_sequences,
    rules_not_taking,
    lesson_came_back,
    earnings_sheet_stale,
    unclassified_repeats,
    unnamed_pass_reversals,
    lesson_compounding,
    ( SELECT jsonb_build_object('closed_14d', count(*)::integer, 'with_lesson', count(*) FILTER (WHERE c.has_lesson)::integer, 'with_belief', count(*) FILTER (WHERE c.has_belief)::integer, 'missing_after_1_trading_day', COALESCE(( SELECT jsonb_agg(jsonb_build_object('symbol', m.symbol, 'closed_at', m.closed_at, 'thesis_id', m.thesis_id) ORDER BY m.closed_at DESC) AS jsonb_agg
                   FROM v_closed_equity_clips m
                  WHERE m.due_at IS NOT NULL AND m.due_at <= now() AND NOT m.has_lesson AND NOT m.has_belief AND NOT m.disposed), '[]'::jsonb)) AS jsonb_build_object
           FROM v_closed_equity_clips c) AS closed_clip_feedback
   FROM ( SELECT w_1.checked_at,
            w_1.invalidation_breaches,
            w_1.breaches_actionable,
            w_1.breaches_review_at_open,
            w_1.lots_missing_invalidation,
            w_1.integrity_issues,
            w_1.integrity_errors,
            w_1.integrity,
            w_1.open_lots,
            w_1.exposure_over_budget,
            w_1.exposure,
            w_1.learning_gaps,
            w_1.unscoreable_decisions,
            w_1.breaches_escalated,
            w_1.escalated,
            w_1.equity_implied_move_gaps,
            w_1.stale_queued_tests,
            w_1.unlinked_named_lessons,
            w_1.ontology_freshness,
            w_1.learning_stalls,
            w_1.research_id_sequences,
            w_1.rules_not_taking,
            w_1.lesson_came_back,
            w_1.earnings_sheet_stale,
            w_1.unclassified_repeats,
            w_1.unnamed_pass_reversals,
                CASE
                    WHEN has_function_privilege(CURRENT_USER, 'public.lesson_compounding()'::text, 'EXECUTE'::text) THEN lesson_compounding()
                    ELSE NULL::jsonb
                END AS lesson_compounding
           FROM ( SELECT core.checked_at,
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
                    core.ontology_freshness - 'learning_loop_line'::text AS ontology_freshness,
                    core.learning_stalls ||
                        CASE
                            WHEN NULLIF(btrim(core.ontology_freshness ->> 'learning_loop_line'::text), ''::text) IS NULL THEN '[]'::jsonb
                            ELSE jsonb_build_array(core.ontology_freshness ->> 'learning_loop_line'::text)
                        END AS learning_stalls,
                    core.research_id_sequences,
                    core.rules_not_taking,
                    core.lesson_came_back,
                    core.earnings_sheet_stale,
                    core.unclassified_repeats,
                    core.unnamed_pass_reversals
                   FROM ( SELECT now() AS checked_at,
                            (( SELECT count(*) AS count
                                   FROM v_invalidation_breaches))::integer AS invalidation_breaches,
                            (( SELECT count(*) AS count
                                   FROM v_invalidation_breaches
                                  WHERE v_invalidation_breaches.action_hint = 'exit_full_lot'::text))::integer AS breaches_actionable,
                            (( SELECT count(*) AS count
                                   FROM v_invalidation_breaches
                                  WHERE v_invalidation_breaches.action_hint = 'review_at_open'::text))::integer AS breaches_review_at_open,
                            (( SELECT count(*) AS count
                                   FROM v_open_lots_missing_invalidation))::integer AS lots_missing_invalidation,
                            (( SELECT count(*) AS count
                                   FROM v_ledger_integrity))::integer AS integrity_issues,
                            (( SELECT count(*) AS count
                                   FROM v_ledger_integrity
                                  WHERE v_ledger_integrity.severity = 'error'::text))::integer AS integrity_errors,
                            COALESCE(( SELECT jsonb_object_agg(c.check_name, c.n) AS jsonb_object_agg
                                   FROM ( SELECT v_ledger_integrity.check_name,
    count(*)::integer AS n
   FROM v_ledger_integrity
  GROUP BY v_ledger_integrity.check_name) c), '{}'::jsonb) AS integrity,
                            (( SELECT count(*) AS count
                                   FROM v_open_lot_marks))::integer AS open_lots,
                            (( SELECT count(*) AS count
                                   FROM v_exposure_usage
                                  WHERE v_exposure_usage.risk_headroom < 0::numeric))::integer AS exposure_over_budget,
                            COALESCE(( SELECT jsonb_object_agg(x.steward, jsonb_build_object('unit', x.unit, 'open_risk', x.open_risk, 'risk_budget', x.risk_budget, 'used_share', x.used_share, 'headroom', x.risk_headroom, 'risk_basis', x.risk_basis)) AS jsonb_object_agg
                                   FROM v_exposure_usage x), '{}'::jsonb) AS exposure,
                            COALESCE(( SELECT jsonb_build_object('quantanamo', count(*) FILTER (WHERE g.steward = 'quantanamo'::text), 'oddsborne', count(*) FILTER (WHERE g.steward = 'oddsborne'::text), 'bandit', count(*) FILTER (WHERE g.steward = 'bandit'::text), 'lots', COALESCE(( SELECT jsonb_agg(jsonb_build_object('steward', recent.steward, 'lot_table', recent.lot_table, 'lot_id', recent.lot_id) ORDER BY recent.closed_at DESC) AS jsonb_agg
   FROM ( SELECT v_learning_loop_gaps.steward,
      v_learning_loop_gaps.lot_table,
      v_learning_loop_gaps.lot_id,
      v_learning_loop_gaps.closed_at
     FROM v_learning_loop_gaps
    ORDER BY v_learning_loop_gaps.closed_at DESC
   LIMIT 24) recent), '[]'::jsonb)) AS jsonb_build_object
                                   FROM v_learning_loop_gaps g), '{"lots": [], "bandit": 0, "oddsborne": 0, "quantanamo": 0}'::jsonb) AS learning_gaps,
                            COALESCE(( SELECT jsonb_build_object('quantanamo', count(*) FILTER (WHERE c.steward = 'quantanamo'::text), 'oddsborne', count(*) FILTER (WHERE c.steward = 'oddsborne'::text), 'bandit', count(*) FILTER (WHERE c.steward = 'bandit'::text)) AS jsonb_build_object
                                   FROM decision_candidates c
                                  WHERE NOT decision_is_scoreable(c.instrument, c.side, c.book_price, c.venue, c.meta) AND COALESCE(c.meta ->> 'superseded'::text, ''::text) <> 'true'::text), '{"bandit": 0, "oddsborne": 0, "quantanamo": 0}'::jsonb) AS unscoreable_decisions,
                            (( SELECT count(*) AS count
                                   FROM v_invalidation_breaches
                                  WHERE v_invalidation_breaches.escalated))::integer AS breaches_escalated,
                            COALESCE(( SELECT jsonb_agg(jsonb_build_object('steward', b.steward, 'lot_table', b.lot_table, 'lot_id', b.lot_id, 'instrument', b.instrument, 'first_seen_at', b.first_seen_at, 'breach_age_minutes', b.breach_age_minutes, 'escalation', b.escalation, 'sentence', b.sentence) ORDER BY b.first_seen_at) AS jsonb_agg
                                   FROM v_invalidation_breaches b
                                  WHERE b.escalated), '[]'::jsonb) AS escalated,
                            ( SELECT count(*)::integer AS count
                                   FROM v_equity_implied_move_gaps) AS equity_implied_move_gaps,
                            COALESCE(( SELECT jsonb_build_object('n', count(*)::integer, 'quantanamo', count(*) FILTER (WHERE s.steward = 'quantanamo'::text)::integer, 'oddsborne', count(*) FILTER (WHERE s.steward = 'oddsborne'::text)::integer, 'bandit', count(*) FILTER (WHERE s.steward = 'bandit'::text)::integer, 'unknown', count(*) FILTER (WHERE s.steward IS DISTINCT FROM 'quantanamo'::text AND s.steward IS DISTINCT FROM 'oddsborne'::text AND s.steward IS DISTINCT FROM 'bandit'::text)::integer, 'theses', COALESCE(( SELECT jsonb_agg(jsonb_build_object('thesis_id', g.thesis_id, 'steward', g.steward, 'n', g.n) ORDER BY g.n DESC, g.thesis_id) AS jsonb_agg
   FROM ( SELECT v_stale_queued_tests.thesis_id,
      v_stale_queued_tests.steward,
      count(*)::integer AS n
     FROM v_stale_queued_tests
    GROUP BY v_stale_queued_tests.thesis_id, v_stale_queued_tests.steward) g), '[]'::jsonb)) AS jsonb_build_object
                                   FROM v_stale_queued_tests s), '{"n": 0, "bandit": 0, "theses": [], "unknown": 0, "oddsborne": 0, "quantanamo": 0}'::jsonb) AS stale_queued_tests,
                            ( SELECT count(*)::integer AS count
                                   FROM research_lessons l
                                  WHERE l.incorporated = false AND l.test_id IS NULL AND lesson_names_preregistered_test(l.summary)) AS unlinked_named_lessons,
                            ( SELECT jsonb_build_object('last_first_seen_at', agg.first_seen, 'last_seen_at', agg.last_seen, 'newest_evidence_at', ev.newest, 'last_run_at', run.ran_at, 'evidence_through', run.evidence_through, 'considered', run.considered, 'proposed', run.proposed, 'skipped', run.skipped, 'lag_hours',
CASE
 WHEN run.ran_at IS NULL THEN NULL::numeric
 WHEN ev.newest IS NOT NULL AND (run.evidence_through IS NULL OR run.evidence_through < ev.newest) THEN round(EXTRACT(epoch FROM ev.newest - COALESCE(run.evidence_through, run.ran_at)) / 3600.0, 1)
 ELSE round(EXTRACT(epoch FROM now() - run.ran_at) / 3600.0, 1)
END, 'lagging', run.ran_at IS NULL OR run.ok IS DISTINCT FROM true OR run.ran_at < (now() - '08:00:00'::interval) OR ev.newest IS NOT NULL AND (run.evidence_through IS NULL OR run.evidence_through < ev.newest), 'created_7d', agg.created_7d, 'pending', agg.pending, 'starved', agg.starved, 'learning_loop', loop.flag, 'sector_gaps', gaps.sector_gaps, 'learning_loop_reason', note.notice ->> 'reason'::text, 'learning_loop_line', note.notice ->> 'line'::text) AS jsonb_build_object
                                   FROM ( SELECT max(c.first_seen_at) AS first_seen,
    max(c.last_seen_at) AS last_seen,
    count(*) FILTER (WHERE c.first_seen_at >= (now() - '7 days'::interval))::integer AS created_7d,
    count(*) FILTER (WHERE c.status = 'pending'::text)::integer AS pending,
    max(c.first_seen_at) IS NULL OR max(c.first_seen_at) < (now() - '7 days'::interval) AS starved
   FROM ontology_candidates c) agg
                                     CROSS JOIN ( SELECT max(stamps.v) AS newest
   FROM ( SELECT b.created_at AS v
     FROM bookmarks b
  UNION ALL
   SELECT b.fetched_at
     FROM bookmarks b
  UNION ALL
   SELECT b.classified_at
     FROM bookmarks b
  UNION ALL
   SELECT l.created_at
     FROM research_lessons l) stamps(v)) ev
                                     LEFT JOIN LATERAL ( SELECT r.ran_at,
    r.ok,
    r.considered,
    r.proposed,
    r.skipped,
    r.evidence_through
   FROM ontology_proposer_runs r
  WHERE r.ok
  ORDER BY r.ran_at DESC
 LIMIT 1) run ON true
                                     CROSS JOIN LATERAL ( SELECT private.watchdog_sector_gaps() AS sector_gaps) gaps
                                     CROSS JOIN LATERAL ( SELECT (agg.first_seen IS NULL OR agg.first_seen < (now() - '72:00:00'::interval)) AND ev.newest IS NOT NULL AND (agg.first_seen IS NULL OR ev.newest > agg.first_seen) AS flag) loop
                                     CROSS JOIN LATERAL ( SELECT private.ontology_grind_notice(loop.flag, COALESCE((gaps.sector_gaps ->> 'n'::text)::integer, 0), run.proposed) AS notice) note) AS ontology_freshness,
                            COALESCE(( SELECT jsonb_agg(stalled.line ORDER BY stalled.trading_days DESC, stalled.test_id) AS jsonb_agg
                                   FROM ( SELECT s.trading_days,
    s.test_id,
    format('A test of %s has been waiting %s trading %s. Lessons that depend on it still have no verdict.'::text, replace(s.thesis_id, '_'::text, ' '::text), s.trading_days,
  CASE
   WHEN s.trading_days = 1 THEN 'day'::text
   ELSE 'days'::text
  END) AS line
   FROM v_stale_queued_tests s
  WHERE NOT (EXISTS ( SELECT 1
     FROM desk_agents a
    WHERE a.slug = s.steward AND a.status = 'retired'::text))) stalled), '[]'::jsonb) AS learning_stalls,
                            jsonb_build_object('research_cycles', research_id_sequence_state('research_cycles'::text), 'research_lessons', research_id_sequence_state('research_lessons'::text)) AS research_id_sequences,
                            lineage.rules_not_taking,
                            lineage.lesson_came_back,
                            earnings_sheet_staleness(now()) AS earnings_sheet_stale,
                            lineage.unclassified_repeats,
                            unnamed_pass_reversal_watch() AS unnamed_pass_reversals
                           FROM ( SELECT 1 AS "?column?") one
                             LEFT JOIN LATERAL ( WITH RECURSIVE walk AS (
 SELECT l.id AS root_id,
    l.id AS lesson_id,
    ARRAY[l.id] AS path,
    0 AS depth
   FROM research_lessons l
UNION ALL
 SELECT w_1_1.root_id,
    e.lesson_id,
    w_1_1.path || e.lesson_id,
    w_1_1.depth + 1
   FROM walk w_1_1
     JOIN research_lesson_repeats e ON e.earlier_lesson_id = w_1_1.lesson_id
  WHERE (e.lesson_id <> ALL (w_1_1.path)) AND w_1_1.depth < 12
), sized AS (
 SELECT walk.root_id,
    array_agg(DISTINCT walk.lesson_id ORDER BY walk.lesson_id) AS lesson_ids
   FROM walk
  GROUP BY walk.root_id
), long_enough AS (
 SELECT s.root_id,
    s.lesson_ids
   FROM sized s
     JOIN research_lessons root ON root.id = s.root_id
  WHERE root.incorporated AND cardinality(s.lesson_ids) >= 3
), kept AS (
 SELECT le.root_id,
    le.lesson_ids
   FROM long_enough le
  WHERE NOT (EXISTS ( SELECT 1
     FROM long_enough other
    WHERE other.root_id <> le.root_id AND (le.root_id = ANY (other.lesson_ids))))
), repeat_roles AS (
 SELECT k.root_id,
    l.id AS lesson_id,
    l.created_at,
    l.summary,
    COALESCE(
  CASE
   WHEN l.lineage_role = ANY (ARRAY['violation'::text, 'confirmation'::text, 'refinement'::text, 'rule_cost'::text]) THEN l.lineage_role
   ELSE NULL::text
  END, 'unclassified'::text) AS role
   FROM kept k
     JOIN research_lessons l ON l.id = ANY (k.lesson_ids)
  WHERE l.id <> k.root_id
)
                                 SELECT COALESCE(( SELECT jsonb_agg(jsonb_build_object('lesson_ids', to_jsonb(k.lesson_ids), 'thesis_id', root.thesis_id, 'summary', chain_lesson.summary, 'came_back', cardinality(k.lesson_ids) - 1, 'violations', ( SELECT count(*)::integer AS count
     FROM repeat_roles r
    WHERE r.root_id = k.root_id AND r.role = 'violation'::text), 'unclassified', ( SELECT count(*)::integer AS count
     FROM repeat_roles r
    WHERE r.root_id = k.root_id AND r.role = 'unclassified'::text), 'rule_costs', ( SELECT count(*)::integer AS count
     FROM repeat_roles r
    WHERE r.root_id = k.root_id AND r.role = 'rule_cost'::text), 'cost_summaries', COALESCE(( SELECT jsonb_agg(r.summary ORDER BY r.created_at, r.lesson_id) AS jsonb_agg
     FROM repeat_roles r
    WHERE r.root_id = k.root_id AND r.role = 'rule_cost'::text), '[]'::jsonb), 'fix_ref', fx.fix_ref, 'shipped_at', fx.shipped_at, 'status',
  CASE
   WHEN fx.shipped_at IS NOT NULL AND NOT (EXISTS ( SELECT 1
      FROM repeat_roles r
     WHERE r.root_id = k.root_id AND r.created_at > fx.shipped_at AND r.role <> 'unclassified'::text)) THEN 'fix_shipped_watching'::text
   WHEN (EXISTS ( SELECT 1
      FROM repeat_roles r
     WHERE r.root_id = k.root_id AND r.role = 'rule_cost'::text AND r.created_at > COALESCE(( SELECT max(inc.created_at) AS max
        FROM research_lessons inc
       WHERE (inc.id = ANY (k.lesson_ids)) AND inc.incorporated), '-infinity'::timestamp with time zone) AND (fx.shipped_at IS NULL OR r.created_at > fx.shipped_at))) AND NOT (EXISTS ( SELECT 1
      FROM repeat_roles r
     WHERE r.root_id = k.root_id AND r.created_at > COALESCE(( SELECT max(inc.created_at) AS max
        FROM research_lessons inc
       WHERE (inc.id = ANY (k.lesson_ids)) AND inc.incorporated), '-infinity'::timestamp with time zone) AND (fx.shipped_at IS NULL OR r.created_at > fx.shipped_at) AND r.role <> 'unclassified'::text AND r.role IS DISTINCT FROM 'rule_cost'::text)) THEN 'costing'::text
   WHEN (EXISTS ( SELECT 1
      FROM repeat_roles v
     WHERE v.root_id = k.root_id AND v.role = 'violation'::text AND (fx.shipped_at IS NULL OR v.created_at > fx.shipped_at) AND NOT (EXISTS ( SELECT 1
        FROM repeat_roles c
       WHERE c.root_id = v.root_id AND c.role = 'confirmation'::text AND ((ROW(c.created_at, c.lesson_id) > ROW(v.created_at, v.lesson_id))) AND (fx.shipped_at IS NULL OR c.created_at > fx.shipped_at))))) THEN
   CASE
    WHEN fx.shipped_at IS NULL THEN 'not_taking'::text
    ELSE 'fix_failed'::text
   END
   WHEN NOT (EXISTS ( SELECT 1
      FROM repeat_roles r
     WHERE r.root_id = k.root_id AND (fx.shipped_at IS NULL OR r.created_at > fx.shipped_at) AND r.role <> 'unclassified'::text AND r.role IS DISTINCT FROM 'confirmation'::text)) THEN 'holding'::text
   WHEN NOT (EXISTS ( SELECT 1
      FROM repeat_roles r
     WHERE r.root_id = k.root_id AND (fx.shipped_at IS NULL OR r.created_at > fx.shipped_at) AND r.role <> 'unclassified'::text AND r.role IS DISTINCT FROM 'refinement'::text)) THEN 'refining'::text
   ELSE
   CASE
    WHEN (( SELECT r.role
       FROM repeat_roles r
      WHERE r.root_id = k.root_id AND (fx.shipped_at IS NULL OR r.created_at > fx.shipped_at) AND r.role <> 'unclassified'::text
      ORDER BY r.created_at DESC, r.lesson_id DESC
     LIMIT 1)) = 'confirmation'::text THEN 'holding'::text
    WHEN (( SELECT r.role
       FROM repeat_roles r
      WHERE r.root_id = k.root_id AND (fx.shipped_at IS NULL OR r.created_at > fx.shipped_at) AND r.role <> 'unclassified'::text
      ORDER BY r.created_at DESC, r.lesson_id DESC
     LIMIT 1)) = 'rule_cost'::text THEN 'costing'::text
    ELSE 'refining'::text
   END
  END, 'failed_lesson_id',
  CASE
   WHEN fx.shipped_at IS NULL THEN NULL::bigint
   ELSE ( SELECT v.lesson_id
      FROM repeat_roles v
     WHERE v.root_id = k.root_id AND v.role = 'violation'::text AND v.created_at > fx.shipped_at AND NOT (EXISTS ( SELECT 1
        FROM repeat_roles c
       WHERE c.root_id = v.root_id AND c.role = 'confirmation'::text AND ((ROW(c.created_at, c.lesson_id) > ROW(v.created_at, v.lesson_id))) AND c.created_at > fx.shipped_at))
     ORDER BY v.created_at, v.lesson_id
    LIMIT 1)
  END) ORDER BY (k.lesson_ids[cardinality(k.lesson_ids)]) DESC) AS jsonb_agg
   FROM kept k
     JOIN research_lessons root ON root.id = k.root_id
     JOIN LATERAL ( SELECT l.summary
     FROM research_lessons l
    WHERE (l.id = ANY (k.lesson_ids)) AND NOT (EXISTS ( SELECT 1
       FROM kept other
      WHERE other.root_id <> k.root_id AND (l.id = ANY (other.lesson_ids))))
    ORDER BY l.created_at DESC, l.id DESC
   LIMIT 1) chain_lesson ON true
     LEFT JOIN LATERAL ( SELECT f.fix_ref,
      f.shipped_at
     FROM research_lesson_fixes f
    WHERE f.lesson_id = ANY (k.lesson_ids)
    ORDER BY f.shipped_at DESC, f.id DESC
   LIMIT 1) fx ON true), '[]'::jsonb) AS rules_not_taking,
                                    COALESCE(( SELECT jsonb_agg(jsonb_build_object('lesson_id', s.root_id, 'came_back', cardinality(s.lesson_ids) - 1) ORDER BY (cardinality(s.lesson_ids)) DESC, s.root_id) AS jsonb_agg
   FROM sized s
  WHERE cardinality(s.lesson_ids) > 1), '[]'::jsonb) AS lesson_came_back,
                                    COALESCE(( SELECT count(DISTINCT r.lesson_id)::integer AS count
   FROM repeat_roles r
  WHERE r.role = 'unclassified'::text), 0) AS unclassified_repeats) lineage ON true) core) w_1) w
) w
cross join lateral (
  select d.doc as payload,
         coalesce((d.doc->>'past_grace')::integer, 0) as past_grace,
         case
           when coalesce((d.doc->>'past_grace')::integer, 0) = 1
             then '1 lesson is still open after its test resolved, past the 3 day grace'
           else coalesce((d.doc->>'past_grace')::integer, 0)::text
             || ' lessons are still open after their test resolved, past the 3 day grace'
         end as line
  from (select public.resolved_test_undisposed() as doc offset 0) d
) g;

comment on column public.v_ledger_watchdog.resolved_test_undisposed is
  'Open lessons whose test resolved and that are not retired, incorporated, or kept as a seed. From public.resolved_test_undisposed(). n is the count. lessons lists lesson_id, test_id, test_status, failure_reason when stored, and days_since_resolved. past_grace is how many are at least 3 New York days since tested_at. gap is true when past_grace is above zero. learning_gaps.resolved_test_undisposed is that past_grace count. A sentence is added to learning_stalls when the gap is on. Does not make /api/health not-ok.';

grant select on public.v_ledger_watchdog
  to authenticated, quantanamo_worker, desk_public_reader, service_role;
grant select on public.v_ledger_watchdog_base
  to authenticated, quantanamo_worker, desk_public_reader, service_role;
