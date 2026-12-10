-- A closed equity clip is owed until a lesson or a non-rescore belief names its
-- episode id, or the steward records a disposition. The watchdog already
-- counts that gap. The steward does not read /api/health in the trade loop,
-- and public.record_clip_no_lesson is not on steward-rpc.
--
-- steward_close_lesson and steward_record_earnings_lesson do not assign
-- research_lessons.episode_id or belief_updates.episode_id in their inserts.
-- Each belief they write carries meta.lot_table = position_episodes and
-- meta.lot_id (position_id on a close lesson, lot_id on an earnings lesson),
-- plus meta.research_lesson_id when a lesson was written or named.
-- private.stamp_closed_clip_episode copies that id onto belief_updates.episode_id
-- and, when research_lesson_id names one lesson whose episode_id is still null,
-- onto research_lessons.episode_id. This migration does not replace those writers
-- and does not backfill a lesson or a disposition.
--
-- owed_feedback is the clips in v_closed_equity_clips with no lesson, no
-- non-rescore belief, and no disposition. It is added to the daily-touch
-- responses. It does not refuse an entry, a lot write, or a sheet.

alter table public.closed_clip_dispositions
  add column if not exists note text;

alter table public.closed_clip_dispositions
  drop constraint if exists closed_clip_dispositions_reason_check;

alter table public.closed_clip_dispositions
  add constraint closed_clip_dispositions_reason_check check (
    (
      reason in ('no_new_fact', 'scratch')
      and lesson_id is null
      and note is null
    )
    or (
      reason = 'no_new_information'
      and lesson_id is null
      and note is not null
      and char_length(btrim(note)) between 8 and 200
    )
    or (
      reason = 'already_covered'
      and lesson_id is not null
      and note is null
    )
  );

comment on column public.closed_clip_dispositions.note is
  'Required for no_new_information: a short note, 8 to 200 characters, on why the close taught nothing new. Null for scratch, no_new_fact, and already_covered. Not a playbook rule and not a price.';

comment on table public.closed_clip_dispositions is
  'A steward said this closed clip has no new lesson. reason is no_new_fact, scratch, no_new_information (note required), or already_covered (lesson_id is the lesson that already covers it). already_covered does not write that lesson''s episode_id. The row is the disposition. It does not change a rule or a size.';

-- ---------------------------------------------------------------- owed list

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
        'overdue', (c.due_at is not null and c.due_at <= pg_catalog.now())
      )
      order by c.due_at asc nulls last, c.closed_at asc, c.symbol asc
    )
    from public.v_closed_equity_clips c
    where not c.has_lesson
      and not c.has_belief
      and not c.disposed
  ), '[]'::jsonb);
$$;

comment on function private.owed_closed_clip_feedback() is
  'Closed equity clips from v_closed_equity_clips with no research_lessons.episode_id, no non-rescore belief_updates.episode_id, and no closed_clip_dispositions row. overdue is due_at at or before now. Read-only. Does not refuse an entry.';

revoke all on function private.owed_closed_clip_feedback()
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.owed_closed_clip_feedback()
  to quantanamo_worker, service_role;

-- ---------------------------------------------------------------- dispose

create or replace function private.dispose_closed_clip(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text;
  v_episode uuid;
  v_episode_text text;
  v_lesson bigint;
  v_lesson_text text;
  v_note text;
  v_dry boolean;
  v_row public.position_episodes%rowtype;
  v_recorded timestamptz;
  v_replayed boolean := false;
begin
  if session_user not in ('quantanamo_worker', 'service_role', 'postgres', 'supabase_admin') then
    raise exception 'refusal:auth: % may not dispose a closed equity clip', session_user
      using errcode = '42501';
  end if;

  v_dry := coalesce((p->>'dry_run')::boolean, false);

  v_episode_text := coalesce(
    nullif(pg_catalog.btrim(p->>'episode_id'), ''),
    nullif(pg_catalog.btrim(p->>'position_id'), '')
  );
  if v_episode_text is null
     or v_episode_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'refusal:input: episode_id (or position_id) must be the closed lot id'
      using errcode = '22023';
  end if;
  v_episode := v_episode_text::uuid;

  v_reason := pg_catalog.lower(pg_catalog.btrim(coalesce(p->>'reason', '')));
  if v_reason not in ('already_covered', 'no_new_information', 'scratch') then
    raise exception 'refusal:input: reason must be already_covered, no_new_information, or scratch'
      using errcode = '22023';
  end if;

  v_lesson_text := nullif(pg_catalog.btrim(coalesce(p->>'lesson_id', '')), '');
  if v_lesson_text is not null then
    if v_lesson_text !~ '^[0-9]+$' then
      raise exception 'refusal:input: lesson_id must be the lesson id' using errcode = '22023';
    end if;
    v_lesson := v_lesson_text::bigint;
  end if;

  v_note := nullif(pg_catalog.btrim(coalesce(p->>'note', '')), '');

  if v_reason = 'already_covered' then
    if v_lesson is null or v_lesson <= 0 then
      raise exception 'refusal:input: already_covered requires lesson_id' using errcode = '22023';
    end if;
    if v_note is not null then
      raise exception 'refusal:input: already_covered does not take a note' using errcode = '22023';
    end if;
    if not exists (select 1 from public.research_lessons where id = v_lesson) then
      raise exception 'refusal:input: lesson % not found', v_lesson using errcode = 'P0002';
    end if;
    v_note := null;
  elsif v_reason = 'no_new_information' then
    if v_lesson is not null then
      raise exception 'refusal:input: no_new_information does not take lesson_id' using errcode = '22023';
    end if;
    v_lesson := null;
    if v_note is null or pg_catalog.char_length(v_note) < 8 then
      raise exception 'refusal:input: no_new_information requires a short note (8 to 200 characters)'
        using errcode = '22023';
    end if;
    if pg_catalog.char_length(v_note) > 200 then
      raise exception 'refusal:input: note is longer than 200 characters' using errcode = '22023';
    end if;
  else
    if v_lesson is not null then
      raise exception 'refusal:input: scratch does not take lesson_id' using errcode = '22023';
    end if;
    if v_note is not null then
      raise exception 'refusal:input: scratch does not take a note' using errcode = '22023';
    end if;
    v_lesson := null;
    v_note := null;
  end if;

  if v_dry then
    select * into v_row
      from public.position_episodes
     where id = v_episode;
  else
    select * into v_row
      from public.position_episodes
     where id = v_episode
     for update;
  end if;
  if not found then
    raise exception 'refusal:input: episode % not found', v_episode using errcode = 'P0002';
  end if;
  if v_row.status not in ('closed', 'settled', 'resolved', 'expired', 'redeemed') then
    raise exception 'refusal:state: episode % is %; a disposition needs a closed lot', v_episode, v_row.status
      using errcode = 'P0001';
  end if;

  if v_reason = 'already_covered'
     and nullif(pg_catalog.btrim(coalesce(v_row.thesis_id, '')), '') is not null
     and exists (
       select 1
       from public.research_lessons l
       where l.id = v_lesson
         and l.thesis_id is distinct from v_row.thesis_id
     ) then
    raise exception 'refusal:input: lesson % is not on this lot''s thesis', v_lesson
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.closed_clip_dispositions d
    where d.episode_id = v_episode
      and d.reason = v_reason
      and d.lesson_id is not distinct from v_lesson
      and d.note is not distinct from v_note
  ) then
    v_replayed := true;
    select d.recorded_at into v_recorded
      from public.closed_clip_dispositions d
     where d.episode_id = v_episode;
  elsif exists (
    select 1 from public.closed_clip_dispositions d where d.episode_id = v_episode
  ) then
    raise exception 'refusal:state: episode % is already disposed', v_episode
      using errcode = 'P0001';
  elsif not v_dry then
    insert into public.closed_clip_dispositions (episode_id, reason, lesson_id, note)
    values (v_episode, v_reason, v_lesson, v_note)
    returning recorded_at into v_recorded;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'action', 'dispose_closed_clip',
    'dry_run', v_dry,
    'episode_id', v_episode,
    'replayed', v_replayed,
    'reason', v_reason,
    'lesson_id', v_lesson,
    'note', v_note,
    'recorded_at', v_recorded,
    'thesis_id', v_row.thesis_id,
    'symbol', v_row.symbol
  );
end;
$$;

comment on function private.dispose_closed_clip(jsonb) is
  'Record one disposition for a closed equity clip. reason is already_covered (lesson_id must exist and share the lot thesis; does not set that lesson''s episode_id), no_new_information (a short note), or scratch. Idempotent when the same episode, reason, lesson, and note are already stored. A different disposition for that episode is refused. dry_run writes nothing. Does not write a belief, does not change confidence, and does not change a playbook rule. quantanamo_worker and service_role only.';

revoke all on function private.dispose_closed_clip(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.dispose_closed_clip(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.steward_dispose_closed_clip(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_steward text;
begin
  if right(current_user::text, 7) = '_worker' then
    v_steward := left(current_user::text, length(current_user::text) - length('_worker'));
    if v_steward <> 'quantanamo' then
      raise exception 'refusal:auth: % may not dispose a closed equity clip', current_user
        using errcode = '42501';
    end if;
    if nullif(btrim(p->>'steward'), '') is not null and p->>'steward' <> v_steward then
      raise exception 'refusal:auth: % may not dispose a clip for steward %', current_user, p->>'steward'
        using errcode = '42501';
    end if;
  elsif current_user not in ('service_role', 'postgres', 'supabase_admin') then
    raise exception 'refusal:auth: % may not dispose a closed equity clip', current_user
      using errcode = '42501';
  elsif coalesce(nullif(btrim(p->>'steward'), ''), 'quantanamo') <> 'quantanamo' then
    raise exception 'refusal:input: equity clip dispositions are for quantanamo'
      using errcode = 'P0001';
  end if;
  return private.dispose_closed_clip(p);
end;
$$;

comment on function public.steward_dispose_closed_clip(jsonb) is
  'Steward path for one closed-clip disposition. quantanamo_worker (and service_role) only. Retired worker roles and desk_public_reader cannot call it. Idempotent per episode for the same reason, lesson, and note. dry_run writes nothing. Does not set research_lessons.episode_id.';

revoke all on function public.steward_dispose_closed_clip(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_dispose_closed_clip(jsonb)
  to quantanamo_worker, service_role;

-- ---------------------------------------------------------------- daily touch

create or replace function public.steward_entry_guidance(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_steward text := p->>'steward';
  r jsonb;
  v_owed jsonb := '[]'::jsonb;
begin
  if current_user like '%\_worker' and current_user::text <> coalesce(v_steward, '') || '_worker' then
    raise exception 'refusal:auth: % may not request guidance for steward %', current_user, v_steward
      using errcode = '42501';
  end if;
  select to_jsonb(g) into r
  from public.steward_sizing_guidance(
    v_steward,
    p->>'thesis_id',
    p->>'instrument',
    (p->>'requested')::numeric,
    (p->>'invalidation_price')::numeric,
    (p->>'entry_price')::numeric,
    (p->>'expected_move')::numeric
  ) g
  limit 1;
  if session_user in ('quantanamo_worker', 'service_role', 'postgres', 'supabase_admin') then
    v_owed := private.owed_closed_clip_feedback();
  end if;
  if r is null then
    return null;
  end if;
  return r || jsonb_build_object('owed_feedback', v_owed);
end;
$$;

comment on function public.steward_entry_guidance(jsonb) is
  'jsonb wrapper over steward_sizing_guidance(steward, thesis_id, instrument, requested, invalidation_price, entry_price, expected_move). expected_move is optional: a fraction of price when the lot will be held through a print. Same gates; a worker can only ask for its own steward. owed_feedback is the equity clips still missing a lesson, a belief, or a disposition. It is empty for a retired worker. It does not change entry_allowed.';

revoke all on function public.steward_entry_guidance(jsonb)
  from public, anon, authenticated, desk_public_reader;
grant execute on function public.steward_entry_guidance(jsonb)
  to quantanamo_worker, oddsborne_worker, bandit_worker, service_role;

create or replace function public.steward_open_equity_lots(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_steward text := lower(btrim(coalesce(p->>'steward', '')));
  v_lots jsonb;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'refusal:auth: % may not list equity lots', current_user using errcode = '42501';
  end if;
  if v_steward <> 'quantanamo' then
    raise exception 'refusal:implied_move: equity implied moves are for quantanamo' using errcode = 'P0001';
  end if;
  v_lots := coalesce((
    select jsonb_agg(jsonb_build_object(
      'lot_id', pe.id,
      'symbol', pe.symbol,
      'quantity', pe.quantity
    ) order by pe.symbol)
    from public.position_episodes pe
    where pe.status = 'open' and pe.quantity > 0
  ), '[]'::jsonb);
  return jsonb_build_object(
    'lots', v_lots,
    'owed_feedback', private.owed_closed_clip_feedback()
  );
end;
$$;

comment on function public.steward_open_equity_lots(jsonb) is
  'Open QUANTANAMO equity lots (lots: id, symbol, quantity) for the earnings implied-move sweep, plus owed_feedback for closed clips with no lesson, belief, or disposition. Read-only. An owed clip does not drop an open lot.';

revoke all on function public.steward_open_equity_lots(jsonb) from public, anon, authenticated, desk_public_reader;
revoke all on function public.steward_open_equity_lots(jsonb) from oddsborne_worker, bandit_worker;
grant execute on function public.steward_open_equity_lots(jsonb) to quantanamo_worker, service_role;

create or replace function public.steward_write_earnings_sheet(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  v_symbol text;
  v_inserted text[] := '{}';
  v_outside integer;
  v_id bigint;
  v_seq bigint;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'refusal:auth: % may not write the earnings sheet', current_user
      using errcode = '42501';
  end if;
  if jsonb_typeof(p->'calendar_symbols') is distinct from 'array'
     or jsonb_typeof(p->'ranked_symbols') is distinct from 'array' then
    raise exception 'refusal:sheet: calendar_symbols and ranked_symbols must be arrays'
      using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p->>'topic', '')), '') is null
     or coalesce(p->>'reason', '') not like 'coverage ranked=%' then
    raise exception 'refusal:sheet: topic is required and reason must start with the coverage line'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p->'calendar_symbols') as t(value)
    where upper(btrim(value)) = 'PLTR'
  ) or exists (
    select 1 from jsonb_array_elements_text(p->'ranked_symbols') as t(value)
    where upper(btrim(value)) = 'PLTR'
  ) then
    raise exception 'refusal:sheet: PLTR is not a candidate' using errcode = 'P0001';
  end if;

  -- Count names that were not in public.symbols before this write. A later insert
  -- does not turn them into "already in the universe".
  select count(*)::integer into v_outside
  from (
    select distinct upper(btrim(value)) as symbol
    from jsonb_array_elements_text(p->'ranked_symbols') as t(value)
  ) names
  where names.symbol ~ '^[A-Z][A-Z0-9.]{0,9}$'
    and not exists (select 1 from public.symbols s where s.symbol = names.symbol);

  for v_symbol in
    select distinct upper(btrim(value))
    from jsonb_array_elements_text(p->'calendar_symbols') as t(value)
    where upper(btrim(value)) ~ '^[A-Z][A-Z0-9.]{0,9}$'
    order by 1
  loop
    if exists (select 1 from public.symbols s where s.symbol = v_symbol) then
      continue;
    end if;
    -- Not a bookmark mention. Zero counts so this row does not look like one.
    insert into public.symbols (symbol, first_seen_at, last_seen_at, mention_count, source_count, status)
    values (v_symbol, now(), now(), 0, 0, 'candidate')
    on conflict (symbol) do nothing;
    v_inserted := v_inserted || v_symbol;
  end loop;

  update public.research_queue
     set status = 'done', updated_at = now()
   where source = 'earnings_sheet'
     and status = 'open';

  -- research_queue_id_seq can sit behind max(id) and the insert then fails
  -- with a duplicate key on research_queue_pkey. Advance it to at least max(id)
  -- before the insert. greatest keeps a sequence that is already ahead. An
  -- unused next value (is_called false) is not consumed, and setval is skipped
  -- when that leaves nothing at or above 1 (an empty queue).
  select greatest(
           coalesce((select max(q.id) from public.research_queue q), 0),
           (select case when s.is_called then s.last_value else s.last_value - 1 end
            from public.research_queue_id_seq s)
         )
    into v_seq;
  if v_seq >= 1 then
    perform pg_catalog.setval('public.research_queue_id_seq', v_seq, true);
  end if;

  insert into public.research_queue (priority, status, topic, reason, source, created_at, updated_at)
  values (1, 'open', btrim(p->>'topic'), p->>'reason', 'earnings_sheet', now(), now())
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'inserted_symbols', to_jsonb(v_inserted),
    'outside_symbols', v_outside,
    'source', 'earnings_sheet',
    'priority', 1,
    'owed_feedback', private.owed_closed_clip_feedback()
  );
end;
$$;

comment on function public.steward_write_earnings_sheet(jsonb) is
  'One earnings-sheet research_queue row at priority 1, source earnings_sheet, plus any calendar symbol missing from public.symbols. Closes the previous open earnings_sheet row. Refuses PLTR. Before the insert, setval advances research_queue_id_seq to at least max(id) with greatest, so a lagging identity cannot collide. Does not size or place an order. owed_feedback lists closed clips still missing a lesson, a belief, or a disposition. An owed clip does not refuse the sheet.';

revoke all on function public.steward_write_earnings_sheet(jsonb) from public, anon, authenticated, desk_public_reader;
revoke all on function public.steward_write_earnings_sheet(jsonb) from oddsborne_worker, bandit_worker;
grant execute on function public.steward_write_earnings_sheet(jsonb) to quantanamo_worker, service_role;
