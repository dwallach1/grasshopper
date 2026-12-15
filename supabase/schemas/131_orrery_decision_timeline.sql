-- Scrubber tape: lot entries, lot exits, passes with horizon and +1/+5/+20
-- closes, and lessons. Every column is a stored value or null.
-- security invoker. The public bundle reads this as service_role.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

create or replace view public.v_decision_timeline
with (security_invoker = true) as
select
  event.kind,
  event.action,
  event.at,
  event.steward,
  event.symbol,
  event.detail,
  event.ref_table,
  event.ref_id,
  event.lot_id,
  event.pass_reason,
  event.horizon_price,
  event.horizon_at,
  event.mark_1,
  event.mark_5,
  event.mark_20
from (
  select
    'entry'::text as kind,
    'buy'::text as action,
    pe.opened_at as at,
    'quantanamo'::text as steward,
    pe.symbol,
    left('Opened ' || pe.symbol || case
      when pe.average_cost is not null and pe.average_cost > 0
        then ' at ' || trim(trailing '.' from trim(trailing '0' from pe.average_cost::text))
      else ''
    end || '.', 280) as detail,
    'position_episodes'::text as ref_table,
    pe.id::text as ref_id,
    pe.id as lot_id,
    null::text as pass_reason,
    null::numeric as horizon_price,
    null::timestamptz as horizon_at,
    null::numeric as mark_1,
    null::numeric as mark_5,
    null::numeric as mark_20
  from public.position_episodes pe
  where pe.opened_at is not null
    and pe.status in ('open', 'closing', 'closed')

  union all

  select
    'exit',
    'exit',
    pe.closed_at,
    'quantanamo',
    pe.symbol,
    left('Closed ' || pe.symbol || case
      when o.realized_pnl is not null
        then '. Realized ' || trim(trailing '.' from trim(trailing '0' from o.realized_pnl::text)) || ' ' || o.unit
      else ''
    end || '.', 280),
    'position_episodes',
    pe.id::text,
    pe.id,
    null::text,
    null::numeric,
    null::timestamptz,
    null::numeric,
    null::numeric,
    null::numeric
  from public.position_episodes pe
  left join public.trade_outcomes o
    on o.source_table = 'position_episodes' and o.source_id = pe.id::text
  where pe.closed_at is not null
    and pe.status = 'closed'

  union all

  select
    'entry',
    'buy',
    pos.opened_at,
    'oddsborne',
    m.slug,
    left('Opened ' || coalesce(m.slug, 'a market') || '.', 280),
    'pm_positions',
    pos.id::text,
    pos.id,
    null::text,
    null::numeric,
    null::timestamptz,
    null::numeric,
    null::numeric,
    null::numeric
  from public.pm_positions pos
  left join public.pm_markets m on m.id = pos.market_id
  where pos.opened_at is not null
    and pos.status in ('open', 'closed')

  union all

  select
    'exit',
    'exit',
    pos.closed_at,
    'oddsborne',
    m.slug,
    left('Closed ' || coalesce(m.slug, 'a market') || case
      when o.realized_pnl is not null
        then '. Realized ' || trim(trailing '.' from trim(trailing '0' from o.realized_pnl::text)) || ' ' || o.unit
      else ''
    end || '.', 280),
    'pm_positions',
    pos.id::text,
    pos.id,
    null::text,
    null::numeric,
    null::timestamptz,
    null::numeric,
    null::numeric,
    null::numeric
  from public.pm_positions pos
  left join public.pm_markets m on m.id = pos.market_id
  left join public.trade_outcomes o
    on o.source_table = 'pm_positions' and o.source_id = pos.id::text
  where pos.closed_at is not null
    and pos.status = 'closed'

  union all

  select
    'entry',
    'buy',
    pos.opened_at,
    'bandit',
    tok.symbol,
    left('Opened ' || coalesce(tok.symbol, 'a coin') || '.', 280),
    'meme_positions',
    pos.id::text,
    pos.id,
    null::text,
    null::numeric,
    null::timestamptz,
    null::numeric,
    null::numeric,
    null::numeric
  from public.meme_positions pos
  left join public.meme_tokens tok on tok.id = pos.token_id
  where pos.opened_at is not null
    and pos.status in ('open', 'closed')

  union all

  select
    'exit',
    'exit',
    pos.closed_at,
    'bandit',
    tok.symbol,
    left('Closed ' || coalesce(tok.symbol, 'a coin') || case
      when o.realized_pnl is not null
        then '. Realized ' || trim(trailing '.' from trim(trailing '0' from o.realized_pnl::text)) || ' ' || o.unit
      else ''
    end || '.', 280),
    'meme_positions',
    pos.id::text,
    pos.id,
    null::text,
    null::numeric,
    null::timestamptz,
    null::numeric,
    null::numeric,
    null::numeric
  from public.meme_positions pos
  left join public.meme_tokens tok on tok.id = pos.token_id
  left join public.trade_outcomes o
    on o.source_table = 'meme_positions' and o.source_id = pos.id::text
  where pos.closed_at is not null
    and pos.status = 'closed'

  union all

  select
    'pass',
    'pass',
    c.decided_at,
    c.steward,
    nullif(upper(btrim(c.instrument)), ''),
    left(coalesce(
      c.pass_reason,
      nullif(btrim(c.reason), ''),
      case
        when nullif(btrim(c.instrument), '') is not null
          then 'Passed on ' || upper(btrim(c.instrument)) || '.'
        else 'Passed.'
      end
    ), 280),
    'decision_candidates',
    c.id::text,
    null::uuid,
    c.pass_reason,
    hm.price,
    hm.horizon_at,
    m1.close,
    m5.close,
    m20.close
  from public.decision_candidates c
  left join public.decision_marks hm
    on hm.decision_id = c.id and hm.mark_kind = 'horizon'
  left join public.decision_session_marks m1
    on m1.decision_id = c.id and m1.sessions = 1
  left join public.decision_session_marks m5
    on m5.decision_id = c.id and m5.sessions = 5
  left join public.decision_session_marks m20
    on m20.decision_id = c.id and m20.sessions = 20
  where c.decision = 'skip'

  union all

  select
    'lesson',
    'lesson',
    lesson.created_at,
    coalesce(bel.meta->>'steward', case when lesson.episode_id is not null then 'quantanamo' else null end),
    coalesce(pe.symbol, nullif(btrim(bel.meta->>'symbol'), '')),
    left(btrim(lesson.summary), 280),
    'research_lessons',
    lesson.id::text,
    lesson.episode_id,
    null::text,
    null::numeric,
    null::timestamptz,
    null::numeric,
    null::numeric,
    null::numeric
  from public.research_lessons lesson
  left join public.position_episodes pe on pe.id = lesson.episode_id
  left join lateral (
    select b.meta
    from public.belief_updates b
    where b.meta->>'research_lesson_id' = lesson.id::text
      and b.meta->>'steward' in ('quantanamo', 'oddsborne', 'bandit')
    order by b.observed_at desc
    limit 1
  ) bel on true
  where nullif(btrim(lesson.summary), '') is not null
) event
where event.at is not null;

comment on view public.v_decision_timeline is
  'Entries, exits, passes, and lessons with timestamps. Pass rows carry the horizon mark and the +1/+5/+20 official closes when those rows exist. Missing marks are null.';

revoke all on table public.v_decision_timeline
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select on table public.v_decision_timeline to service_role, quantanamo_worker, authenticated;
