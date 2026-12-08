-- Equity passes name a ticker. EQUITY alone is refused. A lagging research_queue
-- identity is advanced with setval(greatest(...)) before the earnings-sheet insert.
-- `psql "$DATABASE_URL" -f supabase/tests/114_equity_pass_ticker.sql` after 114 is applied.
-- The decision writes run in a subtransaction that is rolled back. Nothing is left behind.
do $$
declare
  v_fn text;
  v_id uuid;
  v_instrument text;
  v_symbol text;
  v_behind bigint;
  v_ahead bigint;
  v_next bigint;
begin
  v_fn := pg_get_functiondef('public.steward_write_earnings_sheet(jsonb)'::regprocedure);
  assert position('pg_catalog.setval' in v_fn) > 0, 'earnings sheet does not call setval';
  assert position('greatest' in v_fn) > 0, 'setval target does not use greatest';
  assert position('pg_catalog.setval' in v_fn) < position('insert into public.research_queue' in v_fn),
    'setval runs after the research_queue insert';
  assert position('research_queue_id_seq' in v_fn) > 0, 'setval does not name research_queue_id_seq';

  v_fn := pg_get_functiondef('public.steward_log_decision(jsonb)'::regprocedure);
  assert position('EQUITY is the asset class, not a ticker' in v_fn) > 0, 'EQUITY skip is still accepted';

  v_fn := pg_get_functiondef('public.steward_pending_decision_marks(jsonb)'::regprocedure);
  assert position('upper(btrim(c.instrument)) = ''EQUITY''' in v_fn) > 0,
    'pending marks still return an unnamed EQUITY pass';

  -- The same greatest expression the sheet uses, on a throwaway sequence.
  -- Behind max(id): the next value is max+1. Already ahead: it is not rewound.
  create temp sequence test_114_queue_seq;
  perform setval('test_114_queue_seq', 10, true);
  select greatest(25, case when s.is_called then s.last_value else s.last_value - 1 end)
    into v_behind
  from test_114_queue_seq s;
  perform setval('test_114_queue_seq', v_behind, true);
  select nextval('test_114_queue_seq') into v_next;
  assert v_next = 26, format('lagging sequence next value %s', v_next);

  perform setval('test_114_queue_seq', 40, true);
  select greatest(25, case when s.is_called then s.last_value else s.last_value - 1 end)
    into v_ahead
  from test_114_queue_seq s;
  perform setval('test_114_queue_seq', v_ahead, true);
  select nextval('test_114_queue_seq') into v_next;
  assert v_next = 41, format('ahead sequence was rewound to %s', v_next);

  begin
    begin
      perform public.steward_log_decision('{"steward":"quantanamo","decision":"skip","instrument":"EQUITY","side":"long","price":10,"source_id":"test-114-equity-alone","reason":"test"}'::jsonb);
      raise exception 'EQUITY alone was accepted' using errcode = 'P0001';
    exception
      when sqlstate 'P0001' then
        if sqlerrm not like '%EQUITY is the asset class%' then
          raise;
        end if;
    end;

    begin
      perform public.steward_log_decision('{"steward":"quantanamo","decision":"skip","instrument":"equity","side":"long","price":10,"source_id":"test-114-equity-lower","reason":"test"}'::jsonb);
      raise exception 'equity alone was accepted' using errcode = 'P0001';
    exception
      when sqlstate 'P0001' then
        if sqlerrm not like '%EQUITY is the asset class%' then
          raise;
        end if;
    end;

    begin
      perform public.steward_log_decision('{"steward":"quantanamo","decision":"skip","instrument":"EQUITY","side":"long","price":10,"meta":{"symbol":"equity"},"source_id":"test-114-symbol-equity","reason":"test"}'::jsonb);
      raise exception 'meta.symbol EQUITY was accepted' using errcode = 'P0001';
    exception
      when sqlstate 'P0001' then
        if sqlerrm not like '%EQUITY is the asset class%' then
          raise;
        end if;
    end;

    v_id := (public.steward_log_decision(jsonb_build_object(
      'steward', 'quantanamo', 'decision', 'skip', 'instrument', 'EQUITY', 'side', 'long',
      'price', 10, 'source_id', 'test-114-meta-symbol', 'reason', 'test',
      'meta', jsonb_build_object('symbol', 'kfy')))->>'id')::uuid;
    select instrument, meta->>'symbol' into v_instrument, v_symbol
    from public.decision_candidates where id = v_id;
    assert v_instrument = 'KFY', format('meta.symbol was stored as %s', v_instrument);
    assert v_symbol = 'KFY', format('meta.symbol %s', v_symbol);

    v_id := (public.steward_log_decision(
      '{"steward":"quantanamo","decision":"skip","instrument":"equity","side":"long","price":11,"symbol":"tol","source_id":"test-114-top-symbol","reason":"test"}'::jsonb)->>'id')::uuid;
    select instrument, meta->>'symbol' into v_instrument, v_symbol
    from public.decision_candidates where id = v_id;
    assert v_instrument = 'TOL', format('top-level symbol was stored as %s', v_instrument);
    assert v_symbol = 'TOL', format('stored symbol %s', v_symbol);

    v_id := (public.steward_log_decision(
      '{"steward":"quantanamo","decision":"skip","instrument":"cnm","side":"long","price":12,"source_id":"test-114-ticker","reason":"test"}'::jsonb)->>'id')::uuid;
    select instrument into v_instrument from public.decision_candidates where id = v_id;
    assert v_instrument = 'CNM', format('ticker was stored as %s', v_instrument);

    raise exception using errcode = 'P0114', message = 'test 114: roll back';
  exception when sqlstate 'P0114' then
    null;
  end;

  assert not exists (
    select 1 from public.decision_candidates where source_id like 'test-114-%'
  ), 'test row leaked';
end;
$$;
