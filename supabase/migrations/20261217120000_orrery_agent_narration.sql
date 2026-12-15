-- Short log of what QUANTANAMO records. Text is at most 280 characters.
-- Full-text search is the generated tsvector on that stored text.
-- security invoker. search_path is empty.
-- desk_public_reader, oddsborne_worker, and bandit_worker are not granted.

create table if not exists public.agent_narration (
  id uuid primary key default gen_random_uuid(),
  ts timestamptz not null default pg_catalog.now(),
  steward text not null,
  kind text not null,
  text text not null,
  symbol text,
  related_ids jsonb not null default '[]'::jsonb,
  refs jsonb not null default '{}'::jsonb,
  severity text,
  run_id text,
  published boolean not null default true,
  source_table text,
  source_id text,
  created_at timestamptz not null default pg_catalog.now(),
  search tsvector generated always as (to_tsvector('english', text)) stored,
  constraint agent_narration_steward_check check (steward = 'quantanamo'),
  constraint agent_narration_kind_check check (kind in (
    'thought', 'decision', 'lesson', 'fill', 'alert',
    'observation', 'hypothesis', 'mistake', 'test_result', 'blocker'
  )),
  constraint agent_narration_text_check check (char_length(text) between 1 and 280),
  constraint agent_narration_symbol_check check (symbol is null or symbol ~ '^[A-Z][A-Z0-9.]{0,9}$'),
  constraint agent_narration_ids_check check (jsonb_typeof(related_ids) = 'array'),
  constraint agent_narration_refs_check check (jsonb_typeof(refs) = 'object'),
  constraint agent_narration_severity_check check (severity is null or severity in ('info', 'watch', 'breach')),
  constraint agent_narration_source_check check (
    source_table is null or source_table in ('decision_candidates', 'research_lessons', 'broker_fills')
  ),
  constraint agent_narration_source_pair_check check ((source_table is null) = (source_id is null))
);

comment on table public.agent_narration is
  'Stored sentences. Backfill text is taken from a ledger reason, lesson summary, or fill. search is that text, not a generated answer.';

create unique index if not exists agent_narration_source_key
  on public.agent_narration (source_table, source_id)
  where source_table is not null;
create index if not exists agent_narration_ts_idx on public.agent_narration (ts desc);
create index if not exists agent_narration_search_idx on public.agent_narration using gin (search);

alter table public.agent_narration enable row level security;

revoke all on table public.agent_narration
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select on table public.agent_narration to quantanamo_worker, service_role, authenticated;
grant insert, update on table public.agent_narration to quantanamo_worker, service_role;

drop policy if exists quantanamo_worker_select on public.agent_narration;
create policy quantanamo_worker_select on public.agent_narration
  for select to quantanamo_worker using (steward = 'quantanamo');
drop policy if exists quantanamo_worker_insert on public.agent_narration;
create policy quantanamo_worker_insert on public.agent_narration
  for insert to quantanamo_worker with check (steward = 'quantanamo');
drop policy if exists quantanamo_worker_update on public.agent_narration;
create policy quantanamo_worker_update on public.agent_narration
  for update to quantanamo_worker
  using (steward = 'quantanamo')
  with check (steward = 'quantanamo');
drop policy if exists ledger_operator_select on public.agent_narration;
create policy ledger_operator_select on public.agent_narration
  for select to authenticated using ((select public.is_ledger_operator()));

create or replace function public.append_agent_narration(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_seen integer := 0;
  v_written integer := 0;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  if jsonb_typeof(p->'rows') = 'array' then
    v_rows := p->'rows';
  elsif nullif(btrim(coalesce(p->>'text', '')), '') is not null then
    v_rows := jsonb_build_array(p);
  else
    raise exception 'refusal:narration: text or rows is required' using errcode = '22023';
  end if;

  with incoming as (
    select
      nullif(btrim(r.ts), '') as ts,
      coalesce(nullif(btrim(r.steward), ''), 'quantanamo') as steward,
      btrim(r.kind) as kind,
      btrim(r.text) as text,
      nullif(upper(btrim(r.symbol)), '') as symbol,
      case when jsonb_typeof(r.related_ids) = 'array' then r.related_ids else '[]'::jsonb end as related_ids,
      case when jsonb_typeof(r.refs) = 'object' then r.refs else '{}'::jsonb end as refs,
      nullif(btrim(r.severity), '') as severity,
      nullif(btrim(r.run_id), '') as run_id,
      coalesce(nullif(btrim(r.published), ''), 'true') as published,
      nullif(btrim(r.source_table), '') as source_table,
      nullif(btrim(r.source_id), '') as source_id
    from jsonb_to_recordset(v_rows) as r(
      ts text, steward text, kind text, text text, symbol text, related_ids jsonb, refs jsonb,
      severity text, run_id text, published text, source_table text, source_id text
    )
  ),
  clean as (
    select
      coalesce(ts::timestamptz, pg_catalog.now()) as ts,
      steward,
      kind,
      text,
      symbol,
      related_ids,
      refs,
      severity,
      run_id,
      published = 'true' as published,
      source_table,
      source_id
    from incoming
    where steward = 'quantanamo'
      and kind in (
        'thought', 'decision', 'lesson', 'fill', 'alert',
        'observation', 'hypothesis', 'mistake', 'test_result', 'blocker'
      )
      and char_length(text) between 1 and 280
      and (symbol is null or symbol ~ '^[A-Z][A-Z0-9.]{0,9}$')
      and (severity is null or severity in ('info', 'watch', 'breach'))
      and (source_table is null or source_table in ('decision_candidates', 'research_lessons', 'broker_fills'))
      and ((source_table is null and source_id is null) or (source_table is not null and source_id is not null))
      and (ts is null or ts ~ '^\d{4}-\d{2}-\d{2}')
  ),
  upserted as (
    insert into public.agent_narration as n (
      ts, steward, kind, text, symbol, related_ids, refs, severity, run_id, published, source_table, source_id
    )
    select
      c.ts, c.steward, c.kind, c.text, c.symbol, c.related_ids, c.refs, c.severity, c.run_id,
      c.published, c.source_table, c.source_id
    from clean c
    on conflict (source_table, source_id) where source_table is not null do update
      set ts = excluded.ts,
          kind = excluded.kind,
          text = excluded.text,
          symbol = excluded.symbol,
          related_ids = excluded.related_ids,
          refs = excluded.refs,
          severity = excluded.severity,
          run_id = excluded.run_id,
          published = excluded.published
      where n.text is distinct from excluded.text
         or n.kind is distinct from excluded.kind
         or n.symbol is distinct from excluded.symbol
         or n.related_ids is distinct from excluded.related_ids
    returning 1
  )
  select
    (select count(*)::integer from clean),
    (select count(*)::integer from upserted)
  into v_seen, v_written;

  return jsonb_build_object('seen', v_seen, 'written', v_written);
end;
$$;

comment on function public.append_agent_narration(jsonb) is
  'Append one sentence or a batch. A ledger source is rewritten only when the text changed. Text longer than 280 characters is skipped, not clipped here.';

revoke all on function public.append_agent_narration(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.append_agent_narration(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.steward_narration_sources(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_limit integer := least(coalesce((p->>'limit')::integer, 200), 400);
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'decisions', coalesce((
      select jsonb_agg(to_jsonb(d))
      from (
        select c.id, c.decided_at, c.decision, c.instrument, c.book_price, c.reason
        from public.decision_candidates c
        where c.steward = 'quantanamo'
          and c.decision in ('enter', 'skip')
          and nullif(btrim(coalesce(c.instrument, '')), '') is not null
          and not exists (
            select 1 from public.agent_narration n
            where n.source_table = 'decision_candidates' and n.source_id = c.id::text
          )
        order by c.decided_at, c.id
        limit v_limit
      ) d
    ), '[]'::jsonb),
    'lessons', coalesce((
      select jsonb_agg(to_jsonb(l))
      from (
        select
          lesson.id,
          lesson.created_at,
          lesson.summary,
          coalesce(pe.symbol, nullif(btrim(bel.meta->>'symbol'), '')) as symbol
        from public.research_lessons lesson
        left join public.position_episodes pe on pe.id = lesson.episode_id
        left join lateral (
          select b.meta
          from public.belief_updates b
          where b.meta->>'research_lesson_id' = lesson.id::text
            and coalesce(b.meta->>'steward', 'quantanamo') = 'quantanamo'
          order by b.observed_at desc
          limit 1
        ) bel on true
        where nullif(btrim(lesson.summary), '') is not null
          and not exists (
            select 1 from public.belief_updates other
            where other.meta->>'research_lesson_id' = lesson.id::text
              and other.meta->>'steward' in ('oddsborne', 'bandit')
          )
          and not exists (
            select 1 from public.agent_narration n
            where n.source_table = 'research_lessons' and n.source_id = lesson.id::text
          )
        order by lesson.created_at, lesson.id
        limit v_limit
      ) l
    ), '[]'::jsonb),
    'fills', coalesce((
      select jsonb_agg(to_jsonb(f))
      from (
        select fill.id, fill.executed_at, fill.quantity, fill.price, i.side, i.symbol, i.position_episode_id
        from public.broker_fills fill
        join public.trade_intents i on i.id = fill.trade_intent_id
        where i.position_episode_id is not null
          and i.side in ('buy', 'sell')
          and fill.quantity > 0
          and fill.price > 0
          and not exists (
            select 1 from public.agent_narration n
            where n.source_table = 'broker_fills' and n.source_id = fill.id::text
          )
        order by fill.executed_at, fill.id
        limit v_limit
      ) f
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.steward_narration_sources(jsonb) is
  'QUANTANAMO decisions, lessons, and equity fills that do not yet have a narration row. Read-only.';

revoke all on function public.steward_narration_sources(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_narration_sources(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.desk_text_search(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_q text := left(btrim(coalesce(p->>'q', '')), 80);
  v_limit integer := least(coalesce((p->>'limit')::integer, 20), 40);
  v_query tsquery;
begin
  if v_q = '' or char_length(v_q) < 2 then
    return '[]'::jsonb;
  end if;
  v_query := plainto_tsquery('english', v_q);
  if v_query is null or v_query = ''::tsquery then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'source', hit.source,
      'row_id', hit.row_id,
      'as_of', hit.as_of,
      'text', hit.text,
      'symbol', hit.symbol
    ) order by hit.rank desc, hit.as_of desc)
    from (
      select
        'agent_narration'::text as source,
        n.id::text as row_id,
        n.ts as as_of,
        n.text,
        n.symbol,
        ts_rank(n.search, v_query) as rank
      from public.agent_narration n
      where n.published
        and n.search @@ v_query
      order by rank desc, n.ts desc
      limit v_limit
    ) hit
  ), '[]'::jsonb);
end;
$$;

comment on function public.desk_text_search(jsonb) is
  'Full-text search over stored narration text. Returns no row when nothing matches. Does not compose an answer.';

revoke all on function public.desk_text_search(jsonb)
  from public, anon, authenticated, desk_public_reader, quantanamo_worker, oddsborne_worker, bandit_worker;
grant execute on function public.desk_text_search(jsonb) to service_role;
