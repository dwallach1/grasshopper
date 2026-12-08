-- A closed equity clip is fed back only when a lesson or a belief names its
-- episode id, or a steward records that there is no lesson. The old
-- learning_gaps count treated any later row on the same thesis as feedback.
-- Every earnings clip shares earnings_gap_structure, so the count stayed 0
-- while BURL and the rest went unlinked. This does not change a size, a
-- confidence number, or a desk rule.
--
-- Backfill uses ids that are already stored: belief meta.lot_id when
-- lot_table is position_episodes, meta.position_episode_id, and meta.episode_id,
-- and only when that uuid is a position_episodes row. A lesson is filled only
-- when exactly one such belief cites it in meta.research_lesson_id. A symbol
-- in the summary, a price, or a time window is not a link.

alter table public.research_lessons
  add column if not exists episode_id uuid;

alter table public.belief_updates
  add column if not exists episode_id uuid;

do $fk$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'research_lessons_episode_id_fkey'
  ) then
    alter table public.research_lessons
      add constraint research_lessons_episode_id_fkey
      foreign key (episode_id) references public.position_episodes (id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'belief_updates_episode_id_fkey'
  ) then
    alter table public.belief_updates
      add constraint belief_updates_episode_id_fkey
      foreign key (episode_id) references public.position_episodes (id) on delete set null;
  end if;
end
$fk$;

create index if not exists research_lessons_episode_id_idx
  on public.research_lessons (episode_id)
  where episode_id is not null;

create index if not exists belief_updates_episode_id_idx
  on public.belief_updates (episode_id)
  where episode_id is not null;

comment on column public.research_lessons.episode_id is
  'The closed position_episodes row this lesson is about. Null when the lesson is not a clip lesson. Set from an exact id, never from a symbol or a price.';

comment on column public.belief_updates.episode_id is
  'The position_episodes row this belief names. Copied from meta.episode_id, meta.position_episode_id, or meta.lot_id when lot_table is position_episodes. Null when those keys disagree or the uuid is not an episode.';

create table if not exists public.closed_clip_dispositions (
  episode_id uuid primary key references public.position_episodes (id) on delete cascade,
  reason text not null,
  lesson_id bigint references public.research_lessons (id) on delete restrict,
  recorded_at timestamptz not null default pg_catalog.now(),
  constraint closed_clip_dispositions_reason_check check (
    (
      reason in ('no_new_fact', 'scratch')
      and lesson_id is null
    )
    or (
      reason = 'already_covered'
      and lesson_id is not null
    )
  )
);

comment on table public.closed_clip_dispositions is
  'A steward said this closed clip has no lesson. reason is no_new_fact, scratch, or already_covered (lesson_id is the lesson that already covers it). already_covered does not write that lesson''s episode_id. The row is the disposition. It does not change a rule or a size.';

comment on column public.closed_clip_dispositions.reason is
  'no_new_fact: the close taught nothing new. scratch: nothing to write. already_covered: name the lesson that already covers it. That lesson id is not copied onto the lesson as episode_id.';

alter table public.closed_clip_dispositions enable row level security;

grant select on public.closed_clip_dispositions
  to authenticated, desk_public_reader, quantanamo_worker, service_role;

revoke insert, update, delete, truncate on public.closed_clip_dispositions
  from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker;

drop policy if exists closed_clip_dispositions_read on public.closed_clip_dispositions;
create policy closed_clip_dispositions_read on public.closed_clip_dispositions
  for select to authenticated, desk_public_reader, quantanamo_worker
  using (true);

-- ---------------------------------------------------------------- exact id

create or replace function private.episode_uuid(p_text text)
returns uuid
language sql
immutable
security invoker
set search_path = ''
as $$
  select case
    when p_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then p_text::uuid
    else null
  end;
$$;

comment on function private.episode_uuid(text) is
  'The text as a uuid, or null. A symbol or a price does not parse.';

revoke all on function private.episode_uuid(text) from public, anon, authenticated;

create or replace function private.belief_episode_id(p_meta jsonb)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  with candidates as (
    select private.episode_uuid(p_meta->>'lot_id') as id
    where coalesce(p_meta->>'lot_table', '') = 'position_episodes'
    union
    select private.episode_uuid(p_meta->>'position_episode_id')
    union
    select private.episode_uuid(p_meta->>'episode_id')
  ),
  real_ids as (
    select c.id
    from candidates c
    join public.position_episodes pe on pe.id = c.id
    where c.id is not null
  )
  select id
  from real_ids
  where (select count(distinct id) from real_ids) = 1;
$$;

comment on function private.belief_episode_id(jsonb) is
  'The one position_episodes id named in meta.lot_id (only when lot_table is position_episodes), meta.position_episode_id, or meta.episode_id. Null when none of those keys is a real episode, or when they name two different episodes. Does not read a symbol or a price.';

revoke all on function private.belief_episode_id(jsonb) from public, anon, authenticated;
grant execute on function private.belief_episode_id(jsonb)
  to quantanamo_worker, service_role;

-- ---------------------------------------------------------------- stamp on write

create or replace function private.stamp_closed_clip_episode()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_episode uuid;
  v_lesson bigint;
begin
  if tg_table_name <> 'belief_updates' or tg_op <> 'INSERT' then
    if tg_when = 'BEFORE' then
      return new;
    end if;
    return null;
  end if;

  v_episode := private.belief_episode_id(new.meta);
  if tg_when = 'BEFORE' then
    if v_episode is not null and new.episode_id is null then
      new.episode_id := v_episode;
    end if;
    if new.episode_id is not null and nullif(new.meta->>'episode_id', '') is null then
      new.meta := coalesce(new.meta, '{}'::jsonb)
        || pg_catalog.jsonb_build_object('episode_id', new.episode_id);
    end if;
    return new;
  end if;

  if new.episode_id is not null
     and coalesce(new.meta->>'research_lesson_id', '') ~ '^[0-9]+$' then
    v_lesson := (new.meta->>'research_lesson_id')::bigint;
    update public.research_lessons
       set episode_id = new.episode_id
     where id = v_lesson
       and episode_id is null;
  end if;
  return null;
end;
$$;

comment on function private.stamp_closed_clip_episode() is
  'On a belief insert: copy the one exact episode id onto belief_updates.episode_id and meta.episode_id, then set that lesson''s episode_id when meta.research_lesson_id names one lesson and the lesson''s episode_id is still null. Does not overwrite a different episode id. Does not change confidence.';

revoke all on function private.stamp_closed_clip_episode() from public, anon, authenticated;

drop trigger if exists belief_updates_stamp_closed_clip_episode on public.belief_updates;
create trigger belief_updates_stamp_closed_clip_episode
  before insert on public.belief_updates
  for each row
  execute function private.stamp_closed_clip_episode();

drop trigger if exists belief_updates_stamp_closed_clip_lesson on public.belief_updates;
create trigger belief_updates_stamp_closed_clip_lesson
  after insert on public.belief_updates
  for each row
  execute function private.stamp_closed_clip_episode();

-- ---------------------------------------------------------------- backfill

update public.belief_updates b
   set episode_id = found.episode_id,
       meta = coalesce(b.meta, '{}'::jsonb)
         || pg_catalog.jsonb_build_object('episode_id', found.episode_id)
  from (
    select b2.id, private.belief_episode_id(b2.meta) as episode_id
    from public.belief_updates b2
    where b2.episode_id is null
  ) found
 where b.id = found.id
   and found.episode_id is not null;

update public.research_lessons l
   set episode_id = linked.episode_id
  from (
    select (b.meta->>'research_lesson_id')::bigint as lesson_id,
           (array_agg(distinct b.episode_id))[1] as episode_id
    from public.belief_updates b
    where b.episode_id is not null
      and coalesce(b.meta->>'research_lesson_id', '') ~ '^[0-9]+$'
    group by (b.meta->>'research_lesson_id')::bigint
    having count(distinct b.episode_id) = 1
  ) linked
 where l.id = linked.lesson_id
   and l.episode_id is null;

-- ---------------------------------------------------------------- no-lesson disposition

create or replace function private.record_clip_no_lesson(
  p_episode_id uuid,
  p_reason text,
  p_lesson_id bigint default null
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
  v_episode public.position_episodes%rowtype;
  v_recorded timestamptz;
  v_replayed boolean := false;
  v_lesson bigint;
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

  if p_episode_id is null then
    raise exception 'episode_required' using errcode = '22023';
  end if;

  v_reason := lower(pg_catalog.btrim(coalesce(p_reason, '')));
  if v_reason not in ('no_new_fact', 'scratch', 'already_covered') then
    raise exception 'disposition_reason_invalid' using errcode = '22023';
  end if;

  if v_reason = 'already_covered' then
    if p_lesson_id is null or p_lesson_id <= 0 then
      raise exception 'lesson_required' using errcode = '22023';
    end if;
    if not exists (select 1 from public.research_lessons where id = p_lesson_id) then
      raise exception 'lesson_not_found' using errcode = 'P0002';
    end if;
    v_lesson := p_lesson_id;
  else
    if p_lesson_id is not null then
      raise exception 'lesson_not_allowed' using errcode = '22023';
    end if;
    v_lesson := null;
  end if;

  select * into v_episode
    from public.position_episodes
   where id = p_episode_id
   for update;
  if not found then
    raise exception 'episode_not_found' using errcode = 'P0002';
  end if;
  if v_episode.status not in ('closed', 'settled', 'resolved', 'expired', 'redeemed') then
    raise exception 'episode_not_closed' using errcode = 'P0001';
  end if;
  if v_reason = 'already_covered'
     and nullif(pg_catalog.btrim(coalesce(v_episode.thesis_id, '')), '') is not null
     and exists (
       select 1
       from public.research_lessons l
       where l.id = v_lesson
         and l.thesis_id is distinct from v_episode.thesis_id
     ) then
    raise exception 'lesson_thesis_mismatch' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.closed_clip_dispositions d
    where d.episode_id = p_episode_id
      and d.reason = v_reason
      and d.lesson_id is not distinct from v_lesson
  ) then
    v_replayed := true;
    select d.recorded_at into v_recorded
      from public.closed_clip_dispositions d
     where d.episode_id = p_episode_id;
  elsif exists (
    select 1 from public.closed_clip_dispositions d where d.episode_id = p_episode_id
  ) then
    raise exception 'already_disposed' using errcode = 'P0001';
  else
    insert into public.closed_clip_dispositions (episode_id, reason, lesson_id)
    values (p_episode_id, v_reason, v_lesson)
    returning recorded_at into v_recorded;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'action', 'no_lesson',
    'episode_id', p_episode_id,
    'replayed', v_replayed,
    'reason', v_reason,
    'lesson_id', v_lesson,
    'recorded_at', v_recorded,
    'thesis_id', v_episode.thesis_id,
    'symbol', v_episode.symbol
  );
end;
$$;

comment on function private.record_clip_no_lesson(uuid, text, bigint) is
  'Record that a closed equity clip has no lesson. reason is no_new_fact, scratch, or already_covered. already_covered names p_lesson_id and does not set that lesson''s episode_id. Idempotent when the same disposition is already stored. Does not write a belief, does not change confidence, and does not change a playbook rule. quantanamo_worker and service_role only.';

revoke all on function private.record_clip_no_lesson(uuid, text, bigint)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.record_clip_no_lesson(uuid, text, bigint)
  to quantanamo_worker, service_role;

create or replace function public.record_clip_no_lesson(
  p_episode_id uuid,
  p_reason text,
  p_lesson_id bigint default null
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
  return private.record_clip_no_lesson(p_episode_id, p_reason, p_lesson_id);
end;
$$;

comment on function public.record_clip_no_lesson(uuid, text, bigint) is
  'Invoker wrapper over private.record_clip_no_lesson. quantanamo_worker and service_role only. Anon, the public desk, and the retired steward roles cannot call this. Does not delete the episode.';

revoke all on function public.record_clip_no_lesson(uuid, text, bigint)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.record_clip_no_lesson(uuid, text, bigint)
  to quantanamo_worker, service_role;

-- ---------------------------------------------------------------- one trading day

-- Due at the close of the next NYSE session after the session that contains
-- the close. A close during Tuesday's session is due at Wednesday's close
-- (13:00 ET on an early close). A close after the bell, or on a weekend or
-- holiday, is due at the next session's close. OLLI, closed Tuesday morning,
-- is not missing until that next close has passed.
create or replace function public.equity_feedback_due_at(p_at timestamptz)
returns timestamptz
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  d date;
  v_same date;
  v_kind text;
  v_close time;
  v_close_at timestamptz;
begin
  if p_at is null then
    return null;
  end if;
  v_same := (p_at at time zone 'America/New_York')::date;
  d := v_same;
  loop
    if d > v_same + 40 then
      return null;
    end if;
    select c.kind,
           case when c.kind = 'early_close' then c.close_et else time '16:00' end
      into v_kind, v_close
    from public.us_equity_market_calendar c
    where c.day = d;
    if not found then
      v_kind := null;
      v_close := time '16:00';
    end if;
    if extract(isodow from d) between 1 and 5 and coalesce(v_kind, '') <> 'holiday' then
      v_close_at := (d::timestamp + v_close) at time zone 'America/New_York';
      if v_close_at > p_at and d is distinct from v_same then
        return v_close_at;
      end if;
    end if;
    d := d + 1;
  end loop;
end;
$$;

comment on function public.equity_feedback_due_at(timestamptz) is
  'When a closed equity clip is old enough to count as missing a lesson. The close of the next NYSE session after the session date of p_at. A timestamp during that session waits for the following session. Weekends and holidays are not sessions. Early closes use close_et. Null within 40 days means no session was found. Does not write.';

revoke all on function public.equity_feedback_due_at(timestamptz)
  from public, anon, oddsborne_worker, bandit_worker;
grant execute on function public.equity_feedback_due_at(timestamptz)
  to authenticated, desk_public_reader, quantanamo_worker, service_role;

create or replace view public.v_closed_equity_clips
with (security_invoker = true)
as
select
  pe.id as episode_id,
  pe.symbol,
  pe.thesis_id,
  pe.closed_at,
  public.equity_feedback_due_at(pe.closed_at) as due_at,
  exists (
    select 1
    from public.research_lessons l
    where l.episode_id = pe.id
  ) as has_lesson,
  exists (
    select 1
    from public.belief_updates b
    where b.episode_id = pe.id
      and coalesce(b.meta->>'kind', '') <> 'outcome_rescore'
  ) as has_belief,
  exists (
    select 1
    from public.closed_clip_dispositions d
    where d.episode_id = pe.id
  ) as disposed
from public.position_episodes pe
where pe.status in ('closed', 'settled', 'resolved', 'expired', 'redeemed')
  and nullif(pg_catalog.btrim(pe.thesis_id), '') is not null
  and pe.closed_at is not null
  and pe.closed_at > pg_catalog.now() - interval '14 days';

comment on view public.v_closed_equity_clips is
  'Closed equity clips from the last 14 days that have a thesis. has_lesson and has_belief are episode-id links. disposed is a no-lesson disposition. due_at is the next session close after the close''s session. A symbol in a summary is not a link.';

grant select on public.v_closed_equity_clips
  to authenticated, quantanamo_worker, desk_public_reader, service_role;

-- Quantanamo gaps are the clips in that view that are past due_at and have
-- neither link nor a disposition. Oddsborne and bandit stay on the thesis
-- window: 18 hours, 7 days, any later lesson or non-rescore belief.
create or replace view public.v_learning_loop_gaps
with (security_invoker = true)
as
select 'quantanamo'::text as steward,
       'position_episodes'::text as lot_table,
       c.episode_id as lot_id,
       c.symbol as instrument,
       c.thesis_id,
       c.closed_at
from public.v_closed_equity_clips c
where c.due_at is not null
  and c.due_at <= pg_catalog.now()
  and not c.has_lesson
  and not c.has_belief
  and not c.disposed
union all
select 'oddsborne', 'pm_positions', p.id,
       coalesce(m.slug, m.question, p.outcome),
       p.thesis_id, p.closed_at
from public.pm_positions p
left join public.pm_markets m on m.id = p.market_id
where p.status in ('closed', 'settled', 'resolved', 'expired', 'redeemed')
  and nullif(pg_catalog.btrim(p.thesis_id), '') is not null
  and p.closed_at is not null
  and p.closed_at <= pg_catalog.now() - interval '18 hours'
  and p.closed_at > pg_catalog.now() - interval '7 days'
  and not exists (
    select 1 from public.research_lessons l
    where l.thesis_id = p.thesis_id
      and l.created_at > p.closed_at
  )
  and not exists (
    select 1 from public.belief_updates b
    where b.thesis_id = p.thesis_id
      and coalesce(b.observed_at, b.created_at) > p.closed_at
      and coalesce(b.meta->>'kind', '') <> 'outcome_rescore'
  )
union all
select 'bandit', 'meme_positions', p.id,
       coalesce(t.symbol, t.mint, p.token_id::text),
       p.thesis_id, p.closed_at
from public.meme_positions p
left join public.meme_tokens t on t.id = p.token_id
where p.status in ('closed', 'settled', 'resolved', 'expired', 'redeemed')
  and nullif(pg_catalog.btrim(p.thesis_id), '') is not null
  and p.closed_at is not null
  and p.closed_at <= pg_catalog.now() - interval '18 hours'
  and p.closed_at > pg_catalog.now() - interval '7 days'
  and not exists (
    select 1 from public.research_lessons l
    where l.thesis_id = p.thesis_id
      and l.created_at > p.closed_at
  )
  and not exists (
    select 1 from public.belief_updates b
    where b.thesis_id = p.thesis_id
      and coalesce(b.observed_at, b.created_at) > p.closed_at
      and coalesce(b.meta->>'kind', '') <> 'outcome_rescore'
  );

comment on view public.v_learning_loop_gaps is
  'Learning-loop gaps, not a trading breach. Quantanamo rows are closed equity clips from the last 14 days, past one NYSE session, with no research_lessons.episode_id, no belief_updates.episode_id (except outcome_rescore), and no closed_clip_dispositions row. Oddsborne and bandit stay on the thesis match: a lesson or non-rescore belief after closed_at, 18 hour grace, 7 day lookback.';

grant select on public.v_learning_loop_gaps
  to authenticated, quantanamo_worker, desk_public_reader, service_role;

-- ---------------------------------------------------------------- watchdog columns

create or replace function private.apply_closed_clip_watchdog()
returns void
language plpgsql
security definer
set search_path = pg_catalog, information_schema
as $$
declare
  def text;
  had_base boolean;
  old_join text := 'JOIN research_lessons latest ON latest.id = k.lesson_ids[cardinality(k.lesson_ids)]';
  new_join text := 'JOIN LATERAL ('
    || ' SELECT l.summary FROM research_lessons l'
    || ' WHERE l.id = ANY (k.lesson_ids)'
    || ' AND NOT EXISTS ('
    || ' SELECT 1 FROM kept other'
    || ' WHERE other.root_id <> k.root_id'
    || ' AND l.id = ANY (other.lesson_ids))'
    || ' ORDER BY l.created_at DESC, l.id DESC'
    || ' LIMIT 1) chain_lesson ON true';
  feedback text := '(select pg_catalog.jsonb_build_object('
    || '''closed_14d'', count(*)::integer,'
    || '''with_lesson'', count(*) filter (where c.has_lesson)::integer,'
    || '''with_belief'', count(*) filter (where c.has_belief)::integer,'
    || '''missing_after_1_trading_day'', coalesce(('
    || ' select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('
    || '''symbol'', m.symbol, ''closed_at'', m.closed_at, ''thesis_id'', m.thesis_id'
    || ') order by m.closed_at desc)'
    || ' from public.v_closed_equity_clips m'
    || ' where m.due_at is not null and m.due_at <= pg_catalog.now()'
    || ' and not m.has_lesson and not m.has_belief and not m.disposed'
    || '), ''[]''::jsonb))'
    || ' from public.v_closed_equity_clips c)';
begin
  had_base := to_regclass('public.v_ledger_watchdog_base') is not null;
  if had_base then
    execute 'drop view public.v_ledger_watchdog_base';
  end if;

  def := pg_catalog.btrim(pg_catalog.pg_get_viewdef('public.v_ledger_watchdog'::regclass, true));
  if right(def, 1) = ';' then
    def := pg_catalog.btrim(left(def, length(def) - 1));
  end if;

  if pg_catalog.position('chain_lesson' in def) = 0 then
    if pg_catalog.position(old_join in def) = 0
       or pg_catalog.position('''summary'', latest.summary' in def) = 0 then
      raise exception 'rules_not_taking representative join not found';
    end if;
    def := replace(def, '''summary'', latest.summary', '''summary'', chain_lesson.summary');
    def := replace(def, old_join, new_join);
    execute
      'create or replace view public.v_ledger_watchdog with (security_invoker = true) as '
      || def;
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'v_ledger_watchdog'
      and column_name = 'closed_clip_feedback'
  ) then
    def := pg_catalog.btrim(pg_catalog.pg_get_viewdef('public.v_ledger_watchdog'::regclass, true));
    if right(def, 1) = ';' then
      def := pg_catalog.btrim(left(def, length(def) - 1));
    end if;
    execute
      'create or replace view public.v_ledger_watchdog with (security_invoker = true) as '
      || 'select w.*, ' || feedback || ' as closed_clip_feedback from (' || def || ') w';
  end if;

  if had_base then
    execute 'create or replace view public.v_ledger_watchdog_base with (security_invoker = true) as select * from public.v_ledger_watchdog';
    execute 'comment on view public.v_ledger_watchdog_base is '
      || pg_catalog.quote_literal('Same rows as v_ledger_watchdog. closed_clip_feedback counts equity clips linked by episode id. A shared later lesson is not the rules_not_taking summary. Does not make /api/health not-ok.');
  end if;
end
$$;

revoke all on function private.apply_closed_clip_watchdog() from public, anon, authenticated;
select private.apply_closed_clip_watchdog();
drop function private.apply_closed_clip_watchdog();

comment on column public.v_ledger_watchdog.closed_clip_feedback is
  'Closed equity clips in 14 days. closed_14d is the count. with_lesson and with_belief count episode-id links. missing_after_1_trading_day is symbol, closed_at, and thesis_id for clips past the next NYSE session close with no lesson, no non-rescore belief, and no no-lesson disposition. learning_gaps.quantanamo is that missing count. A close during the session is not missing until the following session has closed. Does not make /api/health not-ok.';

create or replace function private.apply_rules_not_taking_comment()
returns void
language plpgsql
security definer
set search_path = pg_catalog, information_schema
as $$
declare
  c text;
begin
  select pg_catalog.col_description('public.v_ledger_watchdog'::regclass, a.attnum)
    into c
  from pg_catalog.pg_attribute a
  where a.attrelid = 'public.v_ledger_watchdog'::regclass
    and a.attname = 'rules_not_taking'
    and not a.attisdropped;
  if c is not null and pg_catalog.position('newest lesson in the chain' in c) > 0 then
    c := replace(
      c,
      'summary is the newest lesson in the chain',
      'summary is the newest lesson that belongs only to this chain. A later lesson shared with another chain is not the representative'
    );
    execute format('comment on column public.v_ledger_watchdog.rules_not_taking is %L', c);
  end if;
end
$$;

revoke all on function private.apply_rules_not_taking_comment() from public, anon, authenticated;
select private.apply_rules_not_taking_comment();
drop function private.apply_rules_not_taking_comment();

grant select on public.v_ledger_watchdog
  to authenticated, quantanamo_worker, desk_public_reader, service_role;
