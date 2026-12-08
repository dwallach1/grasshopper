-- Equity passes must name a ticker, and the earnings-sheet insert must not
-- collide with research_queue_pkey.
--
-- QUANTANAMO's open-bell and afternoon skips were logged through
-- public.steward_log_decision (steward-rpc action steward_log_decision) with
-- instrument EQUITY, the asset class, and no meta.symbol. pass_marks.py prices
-- instrument. EQUITY or equity alone is refused. meta.symbol, or a top-level
-- symbol, is stored on instrument.
--
-- One existing row names its ticker in its own reason ("a KFY pre-print
-- starter"): d2a3846d-7cf1-45b4-ac7d-a026f656ba24. The other EQUITY rows do
-- not. Their tickers are not in another column, meta, or a linked intent,
-- episode, or research cycle, and a price is not used to guess one. Those
-- rows are left alone:
--   26989a6c-64b7-461f-9c63-6977b6c26aaa
--   13238da6-312c-4ddb-a33a-896e8415ffde
--   c6699381-4b34-4b58-9c12-e1c007e17a43
--   829983da-40ca-42f6-8ddd-c716379b0495
--   99a6acaf-dda6-4c01-bfff-7a4fc851b0e8
--
-- steward_write_earnings_sheet is the only steward function that inserts into
-- public.research_queue. Before that insert, setval moves research_queue_id_seq
-- up to at least max(id), using greatest so a sequence that is already ahead
-- is not rewound. No new grant: quantanamo_worker already has update on the
-- sequence. desk_public_reader is not granted. oddsborne_worker and
-- bandit_worker are not granted anything new (their existing execute on
-- steward_log_decision and steward_pending_decision_marks is unchanged).

create or replace function public.steward_log_decision(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_steward text := lower(btrim(coalesce(p->>'steward', '')));
  v_decision text := lower(btrim(coalesce(p->>'decision', '')));
  v_instrument text := nullif(btrim(coalesce(p->>'instrument', '')), '');
  v_side text := lower(btrim(coalesce(p->>'side', '')));
  v_price numeric := private.try_numeric(p->>'price');
  v_prob numeric := private.try_numeric(p->>'probability');
  v_move numeric := private.try_numeric(p->>'expected_move');
  v_venue text;
  v_horizon text;
  v_status text;
  v_market uuid;
  v_source text := nullif(btrim(coalesce(p->>'source_id', '')), '');
  v_at timestamptz;
  v_id uuid;
  v_owner text;
  v_replayed boolean := false;
  v_edge numeric;
  v_close timestamptz;
  v_terms text;
  -- a priceless SKIP record (meme only): price omitted with an explicit no_price_reason (e.g. a voided paper
  -- entry whose coin has no quote). Stored unscoreable, so it is never marked, scored, or counted as a pass.
  v_no_price text := nullif(btrim(coalesce(p->>'no_price_reason', '')), '');
  v_priceless boolean := false;
  -- a void is not a decision: a paper entry that was never logged in time (blocked_by paper_void_stale). Only a
  -- meme skip with that tag is a void; it is tagged unscoreable here, from blocked_by, so the caller can't forget
  -- and the horizon marks never score it as a skip. An enter carrying the tag is refused.
  v_void_tag boolean := lower(btrim(coalesce(p->>'blocked_by', ''))) = 'paper_void_stale';
  v_void boolean := false;
  -- paper only: an enter tagged with a theses.paper_only thesis is refused (refusal:paper_only). Skips (paper
  -- logging) are unchanged and stay scoreable.
  v_thesis text := nullif(btrim(coalesce(p->>'thesis_id', '')), '');
  v_paper_only boolean := false;
  v_extra jsonb := case
    when jsonb_typeof(p->'meta') = 'object' then p->'meta'
    else '{}'::jsonb
  end;
  v_new_fact text;
  v_reverses text;
  v_symbol text;
begin
  if current_user like '%\_worker' and current_user::text <> v_steward || '_worker' then
    raise exception 'refusal:auth: % may not log a decision for %', current_user, v_steward
      using errcode = '42501';
  end if;
  if v_steward = 'quantanamo' then
    v_venue := 'equity';
  elsif v_steward = 'oddsborne' then
    v_venue := 'prediction';
  elsif v_steward = 'bandit' then
    v_venue := 'meme';
  else
    raise exception 'refusal:unscoreable: steward must be quantanamo, oddsborne, or bandit'
      using errcode = 'P0001';
  end if;
  if v_decision not in ('enter', 'skip') then
    raise exception 'refusal:unscoreable: decision must be enter or skip'
      using errcode = 'P0001';
  end if;
  if v_void_tag and v_decision <> 'skip' then
    raise exception 'refusal:void: blocked_by paper_void_stale marks a void, which is not a decision; only a skip may carry it'
      using errcode = 'P0001';
  end if;
  if v_decision <> 'skip' and v_thesis is not null then
    select coalesce(t.paper_only, false) into v_paper_only from public.theses t where t.id = v_thesis;
    if coalesce(v_paper_only, false) then
      raise exception 'refusal:paper_only: thesis % is paper only; log a skip (blocked_by paper_only), not an enter', v_thesis
        using errcode = 'P0001';
    end if;
  end if;
  v_void := v_void_tag and v_decision = 'skip' and v_venue = 'meme';
  if v_instrument is null then
    raise exception 'refusal:unscoreable: name the market or the ticker'
      using errcode = 'P0001';
  end if;
  if v_venue = 'equity' then
    v_instrument := upper(v_instrument);
    -- EQUITY is the asset class. The horizon mark prices instrument, so a skip
    -- stored as that word cannot be marked. meta.symbol, or a top-level symbol,
    -- is the ticker: store it on instrument. EQUITY alone is refused.
    v_symbol := nullif(upper(btrim(coalesce(v_extra->>'symbol', p->>'symbol', ''))), '');
    if v_instrument = 'EQUITY' then
      if v_symbol is null or v_symbol = 'EQUITY' then
        raise exception 'refusal:unscoreable: EQUITY is the asset class, not a ticker. Name the ticker in instrument or meta.symbol; a skip with neither is refused.'
          using errcode = 'P0001';
      end if;
      v_instrument := v_symbol;
      v_extra := v_extra || jsonb_build_object('symbol', v_symbol);
    end if;
  end if;

  if v_venue = 'prediction' and v_side not in ('yes', 'no') then
    raise exception 'refusal:unscoreable: side must be yes or no'
      using errcode = 'P0001';
  elsif v_venue <> 'prediction' and v_side not in ('long', 'short') then
    raise exception 'refusal:unscoreable: side must be long or short'
      using errcode = 'P0001';
  end if;

  -- A standup pass can name the ticker without a quote. It is stored unscoreable and still counts as a pass.
  if v_price is null and v_decision = 'skip' and v_venue in ('meme', 'equity') and v_no_price is not null then
    v_priceless := true;
  elsif v_price is null or v_price <= 0 or (v_venue = 'prediction' and v_price > 1) then
    raise exception 'refusal:unscoreable: price must be the price at decision time (a prediction price is between 0 and 1, exclusive of 0)'
      using errcode = 'P0001';
  end if;
  if v_venue = 'prediction' and (v_prob is null or v_prob < 0 or v_prob > 1) then
    raise exception 'refusal:unscoreable: a prediction decision needs your probability between 0 and 1'
      using errcode = 'P0001';
  end if;
  if v_venue <> 'prediction'
     and nullif(btrim(coalesce(p->>'probability', '')), '') is not null
     and (v_prob is null or v_prob < 0 or v_prob > 1) then
    raise exception 'refusal:unscoreable: probability must be between 0 and 1'
      using errcode = 'P0001';
  end if;
  if p ? 'expected_move' and nullif(btrim(p->>'expected_move'), '') is not null and v_move is null then
    raise exception 'refusal:unscoreable: expected_move must be a fraction of price, such as 0.08 for +8%%'
      using errcode = 'P0001';
  end if;

  begin
    v_at := nullif(btrim(coalesce(p->>'decided_at', '')), '')::timestamptz;
  exception when others then
    raise exception 'refusal:unscoreable: decided_at is not a timestamp'
      using errcode = 'P0001';
  end;
  v_at := coalesce(v_at, now());
  begin
    v_close := nullif(btrim(coalesce(p->>'close_time', '')), '')::timestamptz;
  exception when others then
    raise exception 'refusal:unscoreable: close_time is not a timestamp'
      using errcode = 'P0001';
  end;

  if v_venue = 'prediction' then
    v_horizon := 'market resolution';
    if nullif(btrim(coalesce(p->>'market_id', '')), '') is not null then
      v_market := (p->>'market_id')::uuid;
    end if;
    if v_market is null then
      -- A pass on a market nobody holds still needs a row to resolve against (59).
      v_market := private.ensure_pm_market(v_instrument, p->>'question', v_close, 'steward_log_decision');
    end if;
    v_status := case when v_market is null then 'no_market' else 'awaiting_resolution' end;
    -- price and probability are the named side's own (Dolphins NO at 0.2375, fair 0.2517)
    -- unless the caller says they are YES terms; the resolver converts before scoring.
    v_terms := case when lower(coalesce(v_extra->>'price_terms', '')) = 'yes' then 'yes' else 'side' end;
    v_edge := v_prob - v_price;
  elsif v_venue = 'equity' then
    v_horizon := '5 equity sessions';
    v_status := case when v_priceless then 'no_price' else 'awaiting_mark' end;
    v_edge := null;
  else
    v_horizon := '4 hours';
    v_status := case when v_void then 'void' when v_priceless then 'no_price' else 'awaiting_mark' end;
    v_edge := null;
  end if;

  if v_source is null then
    v_source := gen_random_uuid()::text;
  end if;

  v_new_fact := nullif(left(btrim(coalesce(p->>'new_fact', v_extra->>'new_fact', '')), 500), '');
  v_reverses := null;
  if v_decision = 'enter' and v_venue = 'equity' and v_new_fact is not null then
    select pass.id::text into v_reverses
    from private.latest_equity_pass(
      v_instrument,
      v_at,
      nullif(btrim(coalesce(p->>'next_report', v_extra->>'next_report', '')), '')
    ) pass;
  end if;

  insert into public.decision_candidates (
    steward, venue, decided_at, decision, market_id, instrument, thesis_id, side,
    my_probability, book_price, edge, expected_move, reason, source_table, source_id, meta
  ) values (
    v_steward, v_venue, v_at, v_decision, v_market, v_instrument,
    v_thesis, v_side,
    v_prob, v_price, v_edge, v_move,
    left(nullif(btrim(coalesce(p->>'reason', '')), ''), 280),
    'direct', v_source,
    jsonb_strip_nulls(
      (v_extra - 'unscoreable' - 'superseded' - 'legacy_probability_absent' - 'new_fact' - 'reverses_decision_id') || jsonb_build_object(
        'origin', 'steward_log_decision',
        'horizon', v_horizon,
        'resolve_status', v_status,
        'price_terms', v_terms,
        'blocked_by', nullif(btrim(coalesce(p->>'blocked_by', '')), ''),
        'new_fact', v_new_fact,
        'reverses_decision_id', v_reverses
      ) || case
        when v_void then jsonb_build_object(
          'unscoreable', 'true', 'unscoreable_reason', 'void: paper_void_stale, not a decision'
            || case when v_priceless then '; no_price: ' || left(v_no_price, 200) else '' end)
        when v_priceless then jsonb_build_object(
          'unscoreable', 'true', 'unscoreable_reason', 'no_price: ' || left(v_no_price, 240))
        else '{}'::jsonb end
    )
  )
  on conflict (source_table, source_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id, steward into v_id, v_owner
    from public.decision_candidates
    where source_table = 'direct' and source_id = v_source;
    if v_owner is distinct from v_steward then
      raise exception 'refusal:unscoreable: source_id already belongs to %', coalesce(v_owner, 'another row')
        using errcode = 'P0001';
    end if;
    v_replayed := true;
  elsif v_venue = 'prediction' and v_market is not null then
    perform private.resolve_decision_candidates(v_market);
  elsif v_venue <> 'prediction' then
    perform private.resolve_marked_decisions();
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'replayed', v_replayed,
    'horizon', v_horizon,
    'resolve_status', v_status,
    'market_id', v_market,
    'price_terms', v_terms
  )
  || case when v_new_fact is not null then jsonb_build_object('new_fact', v_new_fact) else '{}'::jsonb end
  || case when v_reverses is not null then jsonb_build_object('reverses_decision_id', v_reverses) else '{}'::jsonb end;
exception
  when invalid_text_representation then
    raise exception 'refusal:unscoreable: market_id is not a uuid'
      using errcode = 'P0001';
end;
$$;

comment on function public.steward_log_decision(jsonb) is
  'Log one enter or skip that can be scored later. Refuses (refusal:unscoreable) when the market, side, price, or (for prediction) probability is missing, except a meme or equity SKIP that omits the price and gives no_price_reason: it is stored unscoreable (resolve_status no_price) and never scored. An equity skip with no price still counts as a pass for a later buy. Pass new_fact (or meta.new_fact) on an enter to name the fact that reverses that pass; it is stored on the decision and linked when a pass is in the setup window. A meme skip with blocked_by paper_void_stale is a void, not a decision: stored unscoreable (resolve_status void), so it is never marked or scored; an enter carrying that tag is refused (refusal:void). An enter tagged with a paper-only thesis (theses.paper_only) is refused (refusal:paper_only); skips on it are logged and scored as before. Does not size a trade. Equity resolves after 5 regular sessions, memes after 4 hours, prediction markets at resolution. Prediction: price and probability are the named side''s own (meta.price_terms = ''side''; pass meta.price_terms = ''yes'' for YES terms); a slug with no pm_markets row gets a ''watch'' stub so it can resolve (optional question, close_time). No price is invented. An equity instrument of EQUITY or equity is the asset class, not a ticker: meta.symbol (or a top-level symbol) is stored on instrument, and a skip with neither is refused.';

revoke all on function public.steward_log_decision(jsonb) from public, anon, authenticated;
grant execute on function public.steward_log_decision(jsonb)
  to quantanamo_worker, oddsborne_worker, bandit_worker, service_role;


-- The row's own reason names the passed ticker. OLLI in the same sentence is
-- the seat already held, not this pass. No price is consulted. A symbol_source
-- that cites a run note plus a price is not a source, so it is dropped.
update public.decision_candidates
   set instrument = 'KFY',
       meta = (coalesce(meta, '{}'::jsonb) - 'symbol_source') || jsonb_build_object('symbol', 'KFY'),
       updated_at = pg_catalog.now()
 where id = 'd2a3846d-7cf1-45b4-ac7d-a026f656ba24'
   and upper(btrim(instrument)) = 'EQUITY'
   and position('a KFY pre-print starter' in reason) > 0;

-- These two open-bell rows do not name a ticker in the row, in meta that the
-- row already had, or in a linked intent, episode, or research cycle. A later
-- note that paired run 1654's "Skips logged" line with the book price is a
-- price match and is not kept.
update public.decision_candidates
   set meta = meta - 'symbol' - 'symbol_source',
       updated_at = pg_catalog.now()
 where id in (
   '829983da-40ca-42f6-8ddd-c716379b0495',
   '99a6acaf-dda6-4c01-bfff-7a4fc851b0e8'
 )
   and upper(btrim(instrument)) = 'EQUITY'
   and meta->>'symbol_source' = 'runs 1654 notes: Skips logged with ticker and price';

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
    'priority', 1
  );
end;
$$;

comment on function public.steward_write_earnings_sheet(jsonb) is
  'One earnings-sheet research_queue row at priority 1, source earnings_sheet, plus any calendar symbol missing from public.symbols. Closes the previous open earnings_sheet row. Refuses PLTR. Before the insert, setval advances research_queue_id_seq to at least max(id) with greatest, so a lagging identity cannot collide. Does not size or place an order.';

revoke all on function public.steward_write_earnings_sheet(jsonb) from public, anon, authenticated;
revoke all on function public.steward_write_earnings_sheet(jsonb) from oddsborne_worker, bandit_worker;
grant execute on function public.steward_write_earnings_sheet(jsonb) to quantanamo_worker, service_role;

create or replace function public.steward_pending_decision_marks(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_steward text := lower(btrim(coalesce(p->>'steward', '')));
  v_limit integer := least(greatest(coalesce(private.try_numeric(p->>'limit')::integer, 50), 1), 200);
begin
  if current_user like '%\_worker' and current_user::text <> v_steward || '_worker' then
    raise exception 'refusal:auth: % may not read pending marks for %', current_user, v_steward
      using errcode = '42501';
  end if;
  if v_steward not in ('bandit', 'quantanamo') then
    raise exception 'refusal:decision_mark: horizon marks are for bandit and quantanamo'
      using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'decision_id', x.id,
      'decision', x.decision,
      'instrument', case
        when upper(btrim(x.instrument)) = 'EQUITY'
         and nullif(upper(btrim(coalesce(x.meta->>'symbol', ''))), '') is not null
         and upper(btrim(x.meta->>'symbol')) <> 'EQUITY'
        then upper(btrim(x.meta->>'symbol'))
        else x.instrument
      end,
      'symbol', nullif(upper(btrim(coalesce(x.meta->>'symbol', ''))), ''),
      'side', x.side,
      'book_price', x.book_price,
      'decided_at', x.decided_at,
      'horizon_at', x.horizon_at,
      'resolve_status', x.meta->>'resolve_status'
    ) order by x.horizon_at)
    from (
      select y.*
      from (
        select c.*, private.decision_horizon_at(c.venue, c.decided_at) as horizon_at
        from public.decision_candidates c
        where c.steward = v_steward
          and c.venue in ('meme', 'equity')
          and c.counterfactual_pnl is null
          and public.decision_is_scoreable(c.instrument, c.side, c.book_price, c.venue, c.meta)
          and not (
            c.venue = 'equity'
            and upper(btrim(c.instrument)) = 'EQUITY'
            and (
              nullif(upper(btrim(coalesce(c.meta->>'symbol', ''))), '') is null
              or upper(btrim(c.meta->>'symbol')) = 'EQUITY'
            )
          )
          and not exists (
            select 1 from public.decision_marks m where m.decision_id = c.id and m.mark_kind = 'horizon'
          )
      ) y
      where y.horizon_at is not null
        and y.horizon_at <= now()
      order by y.horizon_at
      limit v_limit
    ) x
  ), '[]'::jsonb);
end;
$$;

comment on function public.steward_pending_decision_marks(jsonb) is
  'BANDIT / QUANTANAMO: scoreable decisions whose horizon has passed and that have no price yet (no horizon mark, counterfactual_pnl null). Read-only. Args: steward, limit (default 50). An equity pass stored as instrument EQUITY with no meta.symbol is left out, so the horizon job does not price the asset class. When meta.symbol names the ticker, that ticker is returned as instrument.';

revoke all on function public.steward_pending_decision_marks(jsonb) from public, anon, authenticated;
grant execute on function public.steward_pending_decision_marks(jsonb) to quantanamo_worker, bandit_worker, service_role;
