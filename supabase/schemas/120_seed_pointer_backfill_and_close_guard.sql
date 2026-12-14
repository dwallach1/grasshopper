-- Fill a missing seed requeue pointer, refuse a close that would write a
-- belief with no research lesson, and link the run 1789 orphan beliefs.
--
-- keep_lesson_as_seed (public and private, 4-arg) still takes a queued or
-- running strategy test, or a research_queue row that is open, queued,
-- claimed, or pending, honoring p_target. When the lesson is already a seed
-- and both seed_requeue_test_id and seed_requeue_queue_id are null, a call
-- that names such a requeue fills that one pointer and returns
-- pointer_backfilled true. seed_kept_at and seed_reason stay as stored.
-- A pointer that is already set still raises already_kept. Grants stay
-- execute for quantanamo_worker and service_role only.
--
-- steward_close_lesson links research_lesson_id when the caller names one.
-- Otherwise a trade_close_lesson tries private.match_trade_close_lesson and
-- links that lesson when one is found. Only when there is still no lesson,
-- and lesson_summary, lesson_type, or cycle_id is missing, blank, or not a
-- digit, it raises refusal:input before dry_run and before any insert.
-- Run 1789 (missed_swing_autopsy, 2026-12-11 00:27 UTC) wrote 11 beliefs
-- that way, with no match and no lesson fields.
-- Grants stay execute for quantanamo_worker, oddsborne_worker, bandit_worker,
-- and service_role.
--
-- The data step sets meta.research_lesson_id only when one lesson in
-- 343-357 matches the belief by episode, lot, and symbol, and no other
-- trade_close_lesson already stores that lesson id. The unique index
-- belief_updates_trade_close_lesson_idx allows one such belief per lesson.
-- It does not delete a row. A second apply changes nothing.
--
-- On the live ledger that links nothing. Ten orphans match one lesson,
-- and the 00:40 belief for that same episode already holds the id.
-- Belief 08e6f6a1-0439-407f-b85a-7f805feebab8 (BURL, episode
-- f7715396-6077-4cac-a33d-37030c0863a2) has no lesson in that range.
--
-- Apply by hand after review. This file does not run itself.

-- ---------------------------------------------------------------- keep as seed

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
  v_pointer_backfilled boolean := false;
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
    elsif v_lesson.seed_requeue_test_id is null
          and v_lesson.seed_requeue_queue_id is null
          and (v_requeue_test is not null or v_requeue_queue is not null) then
      update public.research_lessons
         set seed_requeue_test_id = v_requeue_test,
             seed_requeue_queue_id = v_requeue_queue
       where id = p_lesson_id
         and seed_kept_at is not null
         and seed_requeue_test_id is null
         and seed_requeue_queue_id is null
       returning seed_kept_at into v_kept;
      if not found then
        raise exception 'already_kept' using errcode = 'P0001';
      end if;
      v_pointer_backfilled := true;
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
    'pointer_backfilled', v_pointer_backfilled,
    'reason', case when v_pointer_backfilled then v_lesson.seed_reason else v_reason end,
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
  'Keep an open research lesson as a seed. p_reason is why it stays open. p_requeue_id, when set, is a queued or running strategy test, or a research_queue row whose status is open, queued, claimed, or pending. p_target is strategy_test, research_queue, or null. Null looks up a strategy test first and keeps today''s error when that id is a test that is not queued or running. research_queue forces the queue table, including when the same id is also a strategy test. The queue id is seed_requeue_queue_id. Does not retire the row, does not incorporate it, does not change test_id, does not write a belief, and does not change a playbook rule. Idempotent when the same reason and reference are already stored. When the lesson is already a seed and both seed_requeue_test_id and seed_requeue_queue_id are null, a call that names an open requeue fills that pointer, leaves seed_kept_at and seed_reason as stored, and returns pointer_backfilled true. A pointer that is already set raises already_kept. quantanamo_worker and service_role only.';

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
  'Invoker wrapper over private.keep_lesson_as_seed. quantanamo_worker and service_role only. Anon, the public desk, and the retired steward roles cannot call this. Does not delete the row. p_target research_queue stores a research_queue id. A kept seed with both requeue pointers null can gain one pointer; the result then has pointer_backfilled true.';

revoke all on function public.keep_lesson_as_seed(bigint, text, bigint, text)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.keep_lesson_as_seed(bigint, text, bigint, text)
  to quantanamo_worker, service_role;


create or replace function public.steward_close_lesson(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_steward text;
  v_kind text := coalesce(nullif(p->>'kind', ''), 'trade_close_lesson');
  v_lot uuid := (p->>'position_id')::uuid;
  v_table text;
  v_lot_thesis text;
  v_status text;
  v_closed timestamptz;
  v_symbol text;
  v_thesis text;
  v_prior numeric;
  v_new numeric := (p->>'new_confidence')::numeric;
  v_delta numeric := (p->>'confidence_delta')::numeric;
  v_asked numeric;
  v_pnl numeric;
  v_clamp text;
  v_id uuid;
  v_dry boolean := coalesce((p->>'dry_run')::boolean, false);
  v_lesson bigint;
  v_lesson_summary text := nullif(btrim(p->>'lesson_summary'), '');
  v_lesson_type text := nullif(btrim(p->>'lesson_type'), '');
  v_lesson_thesis text;
  v_cycle bigint;
  v_cycle_thesis text;
  v_lineage_role text := nullif(btrim(p->>'lineage_role'), '');
begin
  if right(current_user::text, 7) = '_worker' then
    v_steward := left(current_user::text, length(current_user::text) - length('_worker'));
    if nullif(p->>'steward', '') is not null and p->>'steward' <> v_steward then
      raise exception 'refusal:auth: % may not write a lesson for steward %', current_user, p->>'steward'
        using errcode = '42501';
    end if;
  else
    v_steward := p->>'steward';
  end if;
  if v_kind not in ('trade_close_lesson', 'playbook_rule', 'autopsy') then
    raise exception 'refusal:input: kind must be trade_close_lesson, playbook_rule or autopsy, got %', v_kind
      using errcode = 'P0001';
  end if;
  if length(btrim(coalesce(p->>'rationale', ''))) < 20 then
    raise exception 'refusal:input: rationale (what the close taught, >= 20 chars) is required' using errcode = 'P0001';
  end if;
  if v_lot is null then
    raise exception 'refusal:input: position_id is required' using errcode = 'P0001';
  end if;
  if v_steward = 'bandit' then
    v_table := 'meme_positions';
    select mp.thesis_id, mp.status, mp.closed_at, t.symbol
      into v_lot_thesis, v_status, v_closed, v_symbol
    from public.meme_positions mp
    left join public.meme_tokens t on t.id = mp.token_id
    where mp.id = v_lot;
  elsif v_steward = 'oddsborne' then
    v_table := 'pm_positions';
    select pp.thesis_id, pp.status, pp.closed_at,
           coalesce(nullif(btrim(m.slug), ''), nullif(btrim(pp.outcome), ''))
      into v_lot_thesis, v_status, v_closed, v_symbol
    from public.pm_positions pp
    left join public.pm_markets m on m.id = pp.market_id
    where pp.id = v_lot;
  elsif v_steward = 'quantanamo' then
    -- 65: QUANTANAMO's equity lots (Robinhood); their trade_outcomes rows carry source_table 'position_episodes'.
    v_table := 'position_episodes';
    select thesis_id, status, closed_at, symbol
      into v_lot_thesis, v_status, v_closed, v_symbol
    from public.position_episodes where id = v_lot;
  else
    raise exception 'refusal:input: steward % has no lot table here', v_steward using errcode = 'P0001';
  end if;
  if not found then
    raise exception 'refusal:input: % lot % not found', v_table, v_lot using errcode = 'P0001';
  end if;
  if v_status is distinct from 'closed' then
    raise exception 'refusal:state: lot % is %; a close lesson needs a closed lot', v_lot, v_status using errcode = 'P0001';
  end if;
  v_thesis := coalesce(nullif(p->>'thesis_id', ''), v_lot_thesis);
  if v_thesis is null then
    raise exception 'refusal:input: lot % has no thesis_id; pass thesis_id', v_lot using errcode = 'P0001';
  end if;
  if v_lot_thesis is not null and v_thesis <> v_lot_thesis then
    raise exception 'refusal:input: thesis % is not the lot''s thesis %', v_thesis, v_lot_thesis using errcode = 'P0001';
  end if;
  if v_new is not null and v_delta is not null then
    raise exception 'refusal:input: pass new_confidence or confidence_delta, not both' using errcode = 'P0001';
  end if;
  if v_new is not null and (v_new < 1 or v_new > 100) then
    raise exception 'refusal:input: new_confidence is on the 1-100 scale, got %', v_new using errcode = 'P0001';
  end if;
  -- 60: the prior is always the ledger's current number (the one sizing reads), never the caller's;
  -- a lesson moves confidence relative to it, and a losing close can never raise it.
  v_prior := private.thesis_ledger_confidence(v_thesis);
  if v_delta is not null then
    v_new := case when v_prior is null then null else v_prior + v_delta end;
  end if;
  v_asked := v_new;
  v_pnl := private.lot_realized_pnl(v_table, v_lot);
  if v_new is not null and v_prior is not null and v_pnl < 0 and v_new > v_prior then
    v_new := v_prior;
    v_clamp := 'losing close: confidence cannot rise above the ledger value';
  end if;
  if v_new is not null then
    v_new := least(greatest(v_new, 1), 100);
  end if;
  if nullif(p->>'research_lesson_id', '') is not null and v_lesson_summary is not null then
    raise exception 'refusal:input: pass research_lesson_id or lesson_summary, not both' using errcode = 'P0001';
  end if;
  if nullif(p->>'research_lesson_id', '') is not null then
    if p->>'research_lesson_id' !~ '^[0-9]+$' then
      raise exception 'refusal:input: research_lesson_id must be the lesson id' using errcode = 'P0001';
    end if;
    v_lesson := (p->>'research_lesson_id')::bigint;
    select l.thesis_id into v_lesson_thesis
    from public.research_lessons l
    where l.id = v_lesson;
    if not found then
      raise exception 'refusal:input: research lesson % not found', v_lesson using errcode = 'P0001';
    end if;
    if v_lesson_thesis is distinct from v_thesis then
      raise exception 'refusal:input: research lesson % is on thesis %, not %', v_lesson, v_lesson_thesis, v_thesis
        using errcode = 'P0001';
    end if;
  elsif v_kind = 'trade_close_lesson' then
    v_lesson := private.match_trade_close_lesson(v_thesis, now(), v_symbol, null);
  end if;
  -- Run 1789 wrote the belief with no lesson. Refuse only when nothing was
  -- linked and this call also lacks the fields that would write one.
  if v_lesson is null
     and (
       v_lesson_summary is null
       or v_lesson_type is null
       or coalesce(p->>'cycle_id', '') !~ '^[0-9]+$'
     ) then
    raise exception 'refusal:input: lesson_summary, lesson_type, and cycle_id are required'
      using errcode = 'P0001';
  end if;
  if v_lesson is null and v_lesson_summary is not null then
    if length(v_lesson_summary) < 20 then
      raise exception 'refusal:input: lesson_summary (what the close taught, >= 20 chars) is required' using errcode = 'P0001';
    end if;
    if v_lesson_type is null or length(v_lesson_type) > 80 then
      raise exception 'refusal:input: lesson_type is required with lesson_summary' using errcode = 'P0001';
    end if;
    if coalesce(p->>'cycle_id', '') !~ '^[0-9]+$' then
      raise exception 'refusal:input: cycle_id is required with lesson_summary' using errcode = 'P0001';
    end if;
    v_cycle := (p->>'cycle_id')::bigint;
    select rc.thesis_id into v_cycle_thesis
    from public.research_cycles rc
    where rc.id = v_cycle;
    if not found then
      raise exception 'refusal:input: research cycle % not found', v_cycle using errcode = 'P0001';
    end if;
    if v_cycle_thesis is not null and v_cycle_thesis <> v_thesis then
      raise exception 'refusal:input: cycle % is on thesis %, not %', v_cycle, v_cycle_thesis, v_thesis
        using errcode = 'P0001';
    end if;
  end if;
  if v_lineage_role is not null
     and v_lineage_role not in ('violation', 'confirmation', 'refinement', 'rule_cost') then
    raise exception 'refusal:input: lineage_role must be violation, confirmation, refinement, or rule_cost, got %', v_lineage_role
      using errcode = 'P0001';
  end if;
  if v_lesson_summary is not null and v_lineage_role is null then
    v_lineage_role := private.lesson_lineage_role(v_lesson_summary);
  end if;
  if v_lesson_summary is not null and v_lineage_role is null
     and (
       exists (
         select 1
         from private.cited_lesson_ids(v_lesson_summary) cited
         join public.research_lessons earlier on earlier.id = cited.lesson_id
       )
       or (
         private.lesson_continues_uncited(v_lesson_summary)
         and exists (
           select 1
           from public.research_lessons prior
           where prior.thesis_id = v_thesis
             and prior.lesson_type = v_lesson_type
         )
       )
     ) then
    raise exception 'refusal:input: a lesson that cites an older lesson needs lineage_role (violation, confirmation, refinement, or rule_cost)'
      using errcode = 'P0001';
  end if;
  -- 65: dry_run runs every check and the same arithmetic, and writes nothing.
  if v_dry then
    return jsonb_build_object('dry_run', true,
                              'would_write', case
                                when v_lesson is null and v_lesson_summary is not null then 'belief_updates,research_lessons'
                                else 'belief_updates'
                              end,
                              'steward', v_steward,
                              'lot_table', v_table, 'lot_id', v_lot, 'thesis_id', v_thesis, 'kind', v_kind,
                              'prior_confidence', v_prior, 'new_confidence', v_new,
                              'requested_new_confidence', case when v_asked is distinct from v_new then v_asked end,
                              'confidence_delta', v_delta, 'lot_closed_at', v_closed,
                              'lot_realized_pnl', v_pnl, 'clamped', v_clamp,
                              'research_lesson_id', v_lesson,
                              'symbol', v_symbol,
                              'lineage_role', v_lineage_role);
  end if;
  if v_lesson is null and v_lesson_summary is not null then
    insert into public.research_lessons (
      cycle_id, thesis_id, lesson_type, summary, lineage_role, incorporated, created_at
    ) values (
      v_cycle, v_thesis, v_lesson_type, v_lesson_summary, v_lineage_role, false, now()
    )
    returning id into v_lesson;
  end if;
  insert into public.belief_updates (thesis_id, prior_confidence, new_confidence, rationale, observed_at, meta)
  values (v_thesis, v_prior, v_new, btrim(p->>'rationale'), now(),
          coalesce(p->'meta', '{}'::jsonb) || jsonb_build_object(
            'kind', v_kind, 'steward', v_steward, 'lot_table', v_table, 'lot_id', v_lot,
            'lot_closed_at', v_closed, 'writer', 'close_lesson')
          || jsonb_strip_nulls(jsonb_build_object(
            'symbol', v_symbol,
            'research_lesson_id', v_lesson,
            'prior_source', 'ledger (theses results_confidence, else stated)',
            'caller_prior_confidence', p->'prior_confidence',
            'requested_new_confidence', case when v_asked is distinct from v_new then v_asked end,
            'confidence_delta', v_delta, 'lot_realized_pnl', v_pnl, 'clamped', v_clamp)))
  returning id into v_id;
  return jsonb_build_object('belief_update_id', v_id, 'thesis_id', v_thesis, 'kind', v_kind,
                            'prior_confidence', v_prior, 'new_confidence', v_new, 'lot_closed_at', v_closed,
                            'lot_realized_pnl', v_pnl, 'clamped', v_clamp,
                            'research_lesson_id', v_lesson);
end;
$$;

comment on function public.steward_close_lesson(jsonb) is
  'Close lesson for a steward lot. Moves confidence from the ledger. research_lesson_id names a lesson that already exists. A trade_close_lesson with no research_lesson_id links the one lesson private.match_trade_close_lesson finds. When that is still no lesson, lesson_summary, lesson_type, and cycle_id are required and this call writes that research lesson with the belief. A missing, blank, or non-digit one of those three is refused before dry_run and before any insert, so the call cannot write a belief with no research lesson. lineage_role on a new research lesson is violation, confirmation, refinement, or rule_cost. Omit it only when the lesson cites no older lesson. The text fills a clear phrase. A citation with no role is refused. A blank role already stored is unclassified, not a break. dry_run writes nothing. A losing close cannot raise confidence.';

revoke all on function public.steward_close_lesson(jsonb) from public, anon, authenticated;
grant execute on function public.steward_close_lesson(jsonb) to quantanamo_worker, oddsborne_worker, bandit_worker, service_role;



-- Episode, lot, and symbol agree, but the lesson id is already taken:
-- 2fe83bb4-8d1e-4abf-97ed-46c9980205e9 AAPL -> 349 already on c4d3c7b6-24be-4aaa-9887-0f6bda8eec3d
-- 634dbdcc-bff4-43d0-b901-714120419d30 DG -> 344 already on 75f0a911-4298-495e-9b5b-a158d05ff83f
-- 7fcf2678-1263-4662-956e-a049c1ba2102 FIVE -> 356 already on 30c7d0aa-11ac-4dcc-ab48-6ebc7b286233
-- 62612763-aba4-4727-8be3-5743fe4663e5 IREN -> 343 already on 29f4813c-62e7-4a73-ab0e-65f61294570f
-- 5363bc39-eaff-44ee-91cf-fdb22cabd7ac MRVL -> 357 already on 72f3be76-94de-4c37-a523-e80e62154f43
-- 0cc6aa1c-f43a-4e51-b4ff-9dfdeca390fc NFLX -> 347 already on 76efce38-9576-4ae3-b418-444ad62db660
-- 4c75d543-4e0a-4b1f-a97c-2ea4aed75d36 PANW -> 353 already on 915c4bfa-0502-4a34-86cc-0451b7919081
-- e0690d6f-7bff-4e19-a4ba-4cfb63a4b1b1 RBRK -> 354 already on d9da2c71-8e8c-4856-be16-46fe04711d32
-- fe55d31c-f595-4602-9ae8-c38129105bc5 ROL -> 348 already on c5d7752a-3a15-4fab-a7f5-cb19a4debb03
-- 0790f0e2-0c3d-4a76-9b6b-d7486dcab095 VEEV -> 355 already on c3aed28a-2bc5-48ab-8523-a9af27646c3a
-- Left unmatched, no lesson in 343-357: 08e6f6a1-0439-407f-b85a-7f805feebab8 BURL f7715396-6077-4cac-a33d-37030c0863a2
with candidates as (
  select b.id as belief_id, l.id as lesson_id
  from public.belief_updates b
  join public.research_lessons l
    on l.id between 343 and 357
   and l.episode_id = b.episode_id
  join public.position_episodes pe
    on pe.id = l.episode_id
   and pe.symbol = b.meta->>'symbol'
  where b.id in (
      '2fe83bb4-8d1e-4abf-97ed-46c9980205e9',
      '634dbdcc-bff4-43d0-b901-714120419d30',
      '7fcf2678-1263-4662-956e-a049c1ba2102',
      '62612763-aba4-4727-8be3-5743fe4663e5',
      '5363bc39-eaff-44ee-91cf-fdb22cabd7ac',
      '0cc6aa1c-f43a-4e51-b4ff-9dfdeca390fc',
      '4c75d543-4e0a-4b1f-a97c-2ea4aed75d36',
      'e0690d6f-7bff-4e19-a4ba-4cfb63a4b1b1',
      'fe55d31c-f595-4602-9ae8-c38129105bc5',
      '0790f0e2-0c3d-4a76-9b6b-d7486dcab095'
    )
    and b.new_confidence is null
    and nullif(b.meta->>'research_lesson_id', '') is null
    and b.created_at >= timestamptz '2026-12-10 00:00:00+00'
    and b.created_at < timestamptz '2026-12-12 00:00:00+00'
    and b.meta->>'writer' = 'close_lesson'
    and b.meta->>'lot_table' = 'position_episodes'
    and b.meta->>'lot_id' = b.episode_id::text
    and b.episode_id is not null
    and not exists (
      select 1
      from public.belief_updates taken
      where taken.id <> b.id
        and coalesce(taken.meta->>'kind', '') = 'trade_close_lesson'
        and taken.meta->>'research_lesson_id' = l.id::text
    )
),
unique_matches as (
  select belief_id, min(lesson_id) as lesson_id
  from candidates
  group by belief_id
  having count(*) = 1
)
update public.belief_updates b
   set meta = b.meta || pg_catalog.jsonb_build_object('research_lesson_id', u.lesson_id)
  from unique_matches u
 where b.id = u.belief_id
   and nullif(b.meta->>'research_lesson_id', '') is null;
