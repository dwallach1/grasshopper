-- A buy does not silently reverse a recent pass.
--
-- The equity buy is an insert into position_episodes (there is no entry RPC).
-- A before-insert trigger looks for a quantanamo skip on that ticker in the
-- setup window. The window is the same New York day, or, when the lot names a
-- report still ahead (meta.next_report, "YYYY-MM-DD am|pm"), the two NYSE
-- sessions before that report date through the entry. A holiday is not a
-- session. Friday 11/27 is inside the window for a Monday 11/30 pm print.
--
-- The insert is never refused. A missing fact is stamped on the lot and
-- counted by the watchdog. A non-empty meta.new_fact (500 characters or
-- fewer) names the reversal on the way in.
--
-- The call that names it after the buy is public.steward_name_pass_reversal
-- (new_fact required). A standup pass that has no quote yet is
-- steward_log_decision with decision skip, no_price_reason set, and no price.
-- That row is not scored. It still counts as a pass. One row per ticker.
--
-- oddsborne_worker and bandit_worker are not granted the new functions.
-- Nothing here changes a size, a gate, or a price.

create or replace function private.nyse_sessions_before(p_day date, p_n integer)
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive walk as (
    select p_day as day, 0 as n
    where p_day is not null and p_n is not null and p_n >= 0
    union all
    select (walk.day - 1)::date,
           walk.n + case
             when extract(isodow from (walk.day - 1)) between 1 and 5
              and not exists (
                select 1
                from public.us_equity_market_calendar c
                where c.day = (walk.day - 1)
                  and c.kind = 'holiday'
              )
             then 1 else 0
           end
    from walk
    where walk.n < p_n
      and walk.day > p_day - 60
  )
  select w.day
  from walk w
  where w.n = p_n
  order by w.day
  limit 1
$$;

comment on function private.nyse_sessions_before(date, integer) is
  'The NYSE session date that is p_n sessions before p_day. Weekends and full holidays are not sessions. Early closes are sessions. Null when the lookback cannot be found. Does not write a row.';

revoke all on function private.nyse_sessions_before(date, integer) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.nyse_sessions_before(date, integer) to quantanamo_worker, service_role;

create or replace function private.et_day_label(p_at timestamptz)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case extract(isodow from (p_at at time zone 'America/New_York'))::integer
    when 1 then 'Mon'
    when 2 then 'Tue'
    when 3 then 'Wed'
    when 4 then 'Thu'
    when 5 then 'Fri'
    when 6 then 'Sat'
    else 'Sun'
  end
  || ' '
  || to_char(p_at at time zone 'America/New_York', 'MM/DD')
$$;

comment on function private.et_day_label(timestamptz) is
  'New York calendar label such as Fri 11/27. Does not write a row.';

revoke all on function private.et_day_label(timestamptz) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.et_day_label(timestamptz) to quantanamo_worker, service_role;

create or replace function private.equity_pass_window(p_at timestamptz, p_next_report text)
returns table (open_day date, kind text)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_entry_day date;
  v_report text;
  v_report_day date;
  v_timing text;
  v_earnings boolean := false;
  v_open date;
begin
  if p_at is null then
    return;
  end if;
  v_entry_day := (p_at at time zone 'America/New_York')::date;
  v_report := substring(coalesce(p_next_report, '') from '^([0-9]{4}-[0-9]{2}-[0-9]{2})');
  v_timing := lower(substring(coalesce(p_next_report, '') from '(am|pm)[[:space:]]*$'));
  if v_report is not null then
    begin
      v_report_day := v_report::date;
    exception when others then
      v_report_day := null;
    end;
  end if;
  if v_report_day is not null then
    if v_timing = 'am' then
      v_earnings := v_entry_day < v_report_day
        or (
          v_entry_day = v_report_day
          and (p_at at time zone 'America/New_York')::time < time '09:30'
        );
    else
      v_earnings := v_entry_day <= v_report_day;
    end if;
  end if;
  if v_earnings then
    v_open := private.nyse_sessions_before(v_report_day, 2);
    if v_open is null then
      v_open := v_entry_day;
    end if;
    open_day := v_open;
    kind := 'earnings_setup';
  else
    open_day := v_entry_day;
    kind := 'same_day';
  end if;
  return next;
end;
$$;

comment on function private.equity_pass_window(timestamptz, text) is
  'How far back a pass still covers this entry. same_day is that New York date. earnings_setup opens two NYSE sessions before the report date when meta.next_report is still ahead of the entry (a pm print includes the report date; an am print includes the report date only before 09:30 ET). Does not write a row.';

revoke all on function private.equity_pass_window(timestamptz, text) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.equity_pass_window(timestamptz, text) to quantanamo_worker, service_role;

create or replace function private.latest_equity_pass(
  p_symbol text,
  p_at timestamptz,
  p_next_report text
)
returns table (id uuid, decided_at timestamptz, window_kind text)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.decided_at, w.kind
  from private.equity_pass_window(p_at, p_next_report) w
  join public.decision_candidates c
    on c.steward = 'quantanamo'
   and c.decision = 'skip'
   and upper(c.instrument) = upper(btrim(p_symbol))
   and c.decided_at < p_at
   and (c.decided_at at time zone 'America/New_York')::date >= w.open_day
   and coalesce(c.meta->>'superseded', '') <> 'true'
   and coalesce(c.meta->>'resolve_status', '') <> 'void'
  where nullif(btrim(coalesce(p_symbol, '')), '') is not null
    and w.open_day is not null
  order by c.decided_at desc
  limit 1
$$;

comment on function private.latest_equity_pass(text, timestamptz, text) is
  'The newest quantanamo skip on this ticker inside the pass window, including a skip stored with no price. A void or a superseded row is not a pass. Does not write a row.';

revoke all on function private.latest_equity_pass(text, timestamptz, text) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.latest_equity_pass(text, timestamptz, text) to quantanamo_worker, service_role;

create or replace function private.equity_pass_reversal_named(
  p_meta jsonb,
  p_symbol text,
  p_prior uuid,
  p_prior_at timestamptz,
  p_opened timestamptz
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    nullif(btrim(coalesce(p_meta->>'new_fact', '')), '') is not null
    or nullif(btrim(coalesce(p_meta #>> '{pass_reversal,new_fact}', '')), '') is not null
    or exists (
      select 1
      from public.decision_candidates e
      where e.steward = 'quantanamo'
        and e.decision = 'enter'
        and upper(e.instrument) = upper(btrim(p_symbol))
        and e.decided_at >= p_prior_at
        and e.decided_at <= p_opened + interval '36 hours'
        and nullif(btrim(coalesce(e.meta->>'new_fact', '')), '') is not null
        and coalesce(e.meta->>'superseded', '') <> 'true'
        and (
          nullif(btrim(coalesce(e.meta->>'reverses_decision_id', '')), '') is null
          or e.meta->>'reverses_decision_id' = p_prior::text
        )
    )
$$;

comment on function private.equity_pass_reversal_named(jsonb, text, uuid, timestamptz, timestamptz) is
  'True when the lot or a later enter decision stores a non-empty new_fact for this pass. A gate note or a blank string is not a fact. Does not write a row.';

revoke all on function private.equity_pass_reversal_named(jsonb, text, uuid, timestamptz, timestamptz) from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.equity_pass_reversal_named(jsonb, text, uuid, timestamptz, timestamptz) to quantanamo_worker, service_role;

create or replace function public.unnamed_pass_reversal_watch()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with hits as (
    select
      pe.id as lot_id,
      pe.symbol,
      coalesce(pe.opened_at, pe.created_at) as opened_at,
      pass.id as prior_decision_id,
      pass.decided_at as prior_decided_at,
      format(
        '%s was bought %s after a pass on %s, and no new fact was named.',
        pe.symbol,
        private.et_day_label(coalesce(pe.opened_at, pe.created_at)),
        private.et_day_label(pass.decided_at)
      ) as line
    from public.position_episodes pe
    cross join lateral private.latest_equity_pass(
      pe.symbol,
      coalesce(pe.opened_at, pe.created_at),
      pe.meta->>'next_report'
    ) pass
    where pe.status in ('open', 'closing', 'closed', 'proposed')
      and coalesce(pe.opened_at, pe.created_at) >= now() - interval '7 days'
      and not private.equity_pass_reversal_named(
        pe.meta,
        pe.symbol,
        pass.id,
        pass.decided_at,
        coalesce(pe.opened_at, pe.created_at)
      )
  )
  select jsonb_build_object(
    'n', (select count(*)::integer from hits),
    'lines', coalesce((
      select jsonb_agg(h.line order by h.opened_at desc)
      from (select line, opened_at from hits order by opened_at desc limit 8) h
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'symbol', h.symbol,
          'lot_id', h.lot_id,
          'prior_decision_id', h.prior_decision_id,
          'passed_on', (h.prior_decided_at at time zone 'America/New_York')::date,
          'bought_on', (h.opened_at at time zone 'America/New_York')::date
        )
        order by h.opened_at desc
      )
      from (select * from hits order by opened_at desc limit 8) h
    ), '[]'::jsonb)
  )
$$;

comment on function public.unnamed_pass_reversal_watch() is
  'Buys in the last 7 days that reversed a recent quantanamo pass with no new fact. n is the count. lines are the sentences. rows name the lot and the prior pass. Does not invent a price. Does not make /api/health not-ok.';

-- service_role reads the security-invoker watchdog for the public bundle.
-- quantanamo_worker can call this too. desk_public_reader is not granted it.
revoke all on function public.unnamed_pass_reversal_watch() from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.unnamed_pass_reversal_watch() to quantanamo_worker, service_role;

create or replace function private.note_equity_pass_reversal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_at timestamptz;
  v_pass record;
  v_fact text;
begin
  if tg_op <> 'INSERT' then
    return new;
  end if;
  if new.status is distinct from 'open' and new.status is distinct from 'proposed' then
    return new;
  end if;
  if nullif(btrim(coalesce(new.symbol, '')), '') is null then
    return new;
  end if;
  v_at := coalesce(new.opened_at, now());
  select p.id, p.decided_at, p.window_kind
    into v_pass
  from private.latest_equity_pass(new.symbol, v_at, new.meta->>'next_report') p;
  if v_pass.id is null then
    return new;
  end if;
  v_fact := nullif(left(btrim(coalesce(new.meta->>'new_fact', '')), 500), '');
  new.meta := coalesce(new.meta, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'new_fact', v_fact,
    'pass_reversal', jsonb_strip_nulls(jsonb_build_object(
      'prior_decision_id', v_pass.id,
      'prior_decided_at', v_pass.decided_at,
      'window', v_pass.window_kind,
      'named', v_fact is not null,
      'new_fact', v_fact
    ))
  ));
  return new;
exception when others then
  -- A missed stamp must not stop the buy. The watchdog still counts an unnamed reversal.
  return new;
end;
$$;

comment on function private.note_equity_pass_reversal() is
  'On a new equity lot, link the newest pass in the setup window. A non-empty meta.new_fact names it. A missing fact is stored as unnamed and the insert still commits. Does not change quantity, price, or status.';

revoke all on function private.note_equity_pass_reversal() from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.note_equity_pass_reversal() to quantanamo_worker, service_role;

drop trigger if exists note_equity_pass_reversal on public.position_episodes;
create trigger note_equity_pass_reversal
  before insert on public.position_episodes
  for each row execute function private.note_equity_pass_reversal();

create or replace function public.steward_name_pass_reversal(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_fact text := nullif(btrim(coalesce(p->>'new_fact', '')), '');
  v_symbol text := nullif(btrim(coalesce(p->>'instrument', p->>'symbol', '')), '');
  v_lot uuid;
  v_prior uuid;
  v_prior_at timestamptz;
  v_kind text;
  v_row public.position_episodes%rowtype;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'refusal:auth: % may not name an equity pass reversal', current_user
      using errcode = '42501';
  end if;
  if v_fact is null then
    raise exception 'refusal:new_fact: name the new fact that changed the pass'
      using errcode = 'P0001';
  end if;
  if char_length(v_fact) > 500 then
    raise exception 'refusal:new_fact: the new fact has to be 500 characters or fewer'
      using errcode = 'P0001';
  end if;
  begin
    v_lot := nullif(btrim(coalesce(p->>'lot_id', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'refusal:lot: lot_id is not a uuid'
      using errcode = 'P0001';
  end;
  if v_lot is null then
    if v_symbol is null then
      raise exception 'refusal:lot: name the lot or the ticker'
        using errcode = 'P0001';
    end if;
    select pe.id into v_lot
    from public.position_episodes pe
    where upper(pe.symbol) = upper(v_symbol)
      and pe.status in ('open', 'closing', 'closed', 'proposed')
      and coalesce(pe.opened_at, pe.created_at) >= now() - interval '7 days'
    order by coalesce(pe.opened_at, pe.created_at) desc
    limit 1;
  end if;
  if v_lot is null then
    raise exception 'refusal:lot: no equity lot to attach this fact to'
      using errcode = 'P0001';
  end if;
  select * into v_row from public.position_episodes where id = v_lot;
  if v_row.id is null then
    raise exception 'refusal:lot: no equity lot to attach this fact to'
      using errcode = 'P0001';
  end if;
  begin
    v_prior := nullif(btrim(coalesce(p->>'prior_decision_id', '')), '')::uuid;
  exception when invalid_text_representation then
    v_prior := null;
  end;
  if v_prior is not null and not exists (
    select 1
    from public.decision_candidates c
    where c.id = v_prior
      and c.steward = 'quantanamo'
      and c.decision = 'skip'
      and upper(c.instrument) = upper(v_row.symbol)
  ) then
    v_prior := null;
  end if;
  if v_prior is null then
    select pass.id, pass.decided_at, pass.window_kind
      into v_prior, v_prior_at, v_kind
    from private.latest_equity_pass(
      v_row.symbol,
      coalesce(v_row.opened_at, v_row.created_at, now()),
      v_row.meta->>'next_report'
    ) pass;
  else
    select c.decided_at into v_prior_at
    from public.decision_candidates c
    where c.id = v_prior;
    v_kind := 'named';
  end if;
  update public.position_episodes
  set meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object(
        'new_fact', v_fact,
        'pass_reversal', jsonb_strip_nulls(jsonb_build_object(
          'prior_decision_id', v_prior,
          'prior_decided_at', v_prior_at,
          'window', v_kind,
          'named', true,
          'new_fact', v_fact,
          'named_at', now()
        ))
      ),
      updated_at = now()
  where id = v_row.id;
  return jsonb_strip_nulls(jsonb_build_object(
    'ok', true,
    'lot_id', v_row.id,
    'symbol', v_row.symbol,
    'new_fact', v_fact,
    'prior_decision_id', v_prior,
    'matched_pass', v_prior is not null
  ));
end;
$$;

comment on function public.steward_name_pass_reversal(jsonb) is
  'Name the fact that reverses a recent pass on an equity lot. new_fact is required and is stored on the lot. A blank fact is refused (refusal:new_fact). The buy itself is the position_episodes insert and is not blocked. Does not change quantity, price, or status. quantanamo_worker and service_role only.';

revoke all on function public.steward_name_pass_reversal(jsonb) from public, anon, authenticated, oddsborne_worker, bandit_worker;
grant execute on function public.steward_name_pass_reversal(jsonb) to quantanamo_worker, service_role;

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
  'Log one enter or skip that can be scored later. Refuses (refusal:unscoreable) when the market, side, price, or (for prediction) probability is missing, except a meme or equity SKIP that omits the price and gives no_price_reason: it is stored unscoreable (resolve_status no_price) and never scored. An equity skip with no price still counts as a pass for a later buy. Pass new_fact (or meta.new_fact) on an enter to name the fact that reverses that pass; it is stored on the decision and linked when a pass is in the setup window. A meme skip with blocked_by paper_void_stale is a void, not a decision: stored unscoreable (resolve_status void), so it is never marked or scored; an enter carrying that tag is refused (refusal:void). An enter tagged with a paper-only thesis (theses.paper_only) is refused (refusal:paper_only); skips on it are logged and scored as before. Does not size a trade. Equity resolves after 5 regular sessions, memes after 4 hours, prediction markets at resolution. Prediction: price and probability are the named side''s own (meta.price_terms = ''side''; pass meta.price_terms = ''yes'' for YES terms); a slug with no pm_markets row gets a ''watch'' stub so it can resolve (optional question, close_time). No price is invented.';

revoke all on function public.steward_log_decision(jsonb) from public, anon, authenticated;
grant execute on function public.steward_log_decision(jsonb)
  to quantanamo_worker, oddsborne_worker, bandit_worker, service_role;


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
  core.unclassified_repeats,
  core.unnamed_pass_reversals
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
  lineage.unclassified_repeats,
  public.unnamed_pass_reversal_watch() as unnamed_pass_reversals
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
  'Read-only ledger counts. breaches_escalated and escalated are actionable breaches past the next check or the 15-minute window. learning_gaps, unscoreable_decisions, equity_implied_move_gaps, stale_queued_tests, learning_stalls, unlinked_named_lessons, ontology_freshness, and research_id_sequences are not trading breaches and do not make /api/health not-ok. Escalation does not make /api/health not-ok either: it is the sell-now line. stale_queued_tests counts queued strategy tests that have waited at least five NYSE sessions, by steward and thesis. learning_stalls is that list in plain sentences, with retired stewards left out, plus one sentence when the ontology grind has gone quiet. grasshopper_touch_heartbeat returns that same list beside escalated, and sector_gaps with the tickers when the caller can already read symbol_sectors. unlinked_named_lessons counts open lessons whose summary names a preregistered test and whose test_id is still null. ontology_freshness is the proposer run: last_run_at, evidence_through, considered, proposed, skipped, and lagging only when that run is missing, older than eight hours, or newer notes arrived after evidence_through. A run that proposed nothing is not lagging. learning_loop is true when last_first_seen_at is null or older than 72 hours and a bookmark or lesson is newer than that first-seen. It is the learning-loop flag for a starved ontology grind. sector_gaps is how many names on a recent lot or earnings sheet have no sector row, the window in days, and those tickers sorted, at most 30, only when the caller can already read symbol_sectors. The published desk carries the count and the window. Tickers stay on the row only for a role that can already read symbol_sectors.  learning_loop_reason is sector_gaps when that flag is true and the count is above zero, no_new_keys when that flag is true, the count is zero, and the last pass proposed nothing, and null otherwise. When that flag is true, learning_stalls adds one sentence that says why. Queued-test sentences still leave out retired stewards. The grind sentence is not a steward. It does not make /api/health not-ok. research_id_sequences is max(id), identity last_value, is_called, and lagging for research_cycles and research_lessons. lagging is true when last_value is behind max(id), or the sequence has not been called and last_value is not past max(id). It does not call setval. rules_not_taking lists an incorporated lesson that later lessons cite again, directly or through the ones in between, when that chain is at least 3 lessons long. A lesson already inside a longer chain is not listed on its own. lesson_ids run oldest first. summary is the newest lesson in the chain. came_back is how many lessons followed the first. violations is how many later lessons have role violation. A null or unknown lineage_role on a repeat is unclassified. It is not counted in violations, and it is left out of the status choice, so it cannot by itself set not_taking or fix_failed. unclassified counts those lessons on the chain. unclassified_repeats is that count across the chains. rule_cost means the rule was obeyed and the pass left a qualified winner behind. It is not a violation. rule_costs counts those lessons. cost_summaries are their texts. fix_ref and shipped_at are the newest research_lesson_fixes row whose lesson is in the chain. came_back still counts every later lesson. status is costing when every classified lesson after the latest incorporated lesson in the chain, and after a shipped fix when there is one, is rule_cost. An unclassified lesson does not change that. status is not_taking when a later lesson broke the rule and no later lesson says it held, holding when the later lessons say the rule held, and refining when they only narrow it. fix_shipped_watching stays when a fix is recorded and no classified lesson citing the chain was created after shipped_at. An unclassified lesson does not end that watch. fix_failed is a later lesson that broke the rule after shipped_at. failed_lesson_id is that lesson. A confirmation after the fix does not fail it. A rule_cost after the fix does not fail it. Only not_taking and fix_failed are the alarm. costing is a review, not the alarm. lesson_came_back is that count for every lesson cited at least once, including a single repeat. rules_not_taking and lesson_came_back do not make /api/health not-ok. earnings_sheet_stale is stale, last_sheet_at, sessions_missed, and latest_entry_session. stale is true when no research_queue row with source earnings_sheet covers the latest NYSE entry session. A row written before that session close is for that session. A row written after the close, or on a day that is not a session, is for the next session. sessions_missed counts NYSE sessions after the last covered entry session through the latest one, and is null when no sheet has covered a session up to that day. Holidays in us_equity_market_calendar are not sessions. It does not make /api/health not-ok. unnamed_pass_reversals counts equity lots opened in the last 7 days that reverse a quantanamo skip from the same New York day, or from the earnings setup still ahead of the print, when no new fact is stored. lines are the sentences. It does not block the buy. It does not make /api/health not-ok.';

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

comment on column public.v_ledger_watchdog.unnamed_pass_reversals is
  'Equity lots opened in the last 7 days whose buy reversed a quantanamo pass on the same New York day, or during the earnings setup still ahead of the print, with no new fact named. n is the count. lines are the sentences. rows name the lot and the prior pass. Does not block the buy. Does not invent a price. Does not make /api/health not-ok.';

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
  v_reversals jsonb;
begin
  update public.desk_agents set heartbeat_at = now(), updated_at = now()
   where slug = 'grasshopper' returning heartbeat_at into v_at;
  perform public.note_actionable_breaches(jsonb_build_object(
    'check_key', 'heartbeat:grasshopper:' || to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI')));
  select coalesce(w.learning_stalls, '[]'::jsonb),
         w.ontology_freshness->'sector_gaps',
         w.unnamed_pass_reversals
    into v_stalls, v_gaps, v_reversals
  from public.v_ledger_watchdog w;
  return jsonb_build_object(
    'heartbeat_at', v_at,
    'escalated', public.escalated_breaches('{}'::jsonb),
    'learning_stalls', coalesce(v_stalls, '[]'::jsonb),
    'sector_gaps', coalesce(v_gaps, jsonb_build_object('n', 0, 'window_days', 45)),
    'unnamed_pass_reversals', coalesce(
      v_reversals,
      jsonb_build_object('n', 0, 'lines', '[]'::jsonb, 'rows', '[]'::jsonb)
    )
  );
end;
$$;

comment on function public.grasshopper_touch_heartbeat(jsonb) is
  'Ledger steward heartbeat. select public.grasshopper_touch_heartbeat(''{}''::jsonb). Returns heartbeat_at, escalated (sell now), learning_stalls (queued tests waiting at least five trading days, retired stewards excluded, plus one sentence when the ontology grind has gone quiet), sector_gaps (the count, the window, and the tickers when this role can already read symbol_sectors), and unnamed_pass_reversals (buys in the last 7 days that reversed a pass with no new fact). service_role only; no grasshopper_worker login. Does not change a test, a lesson, a sector, or a trade.';

revoke all on function public.grasshopper_touch_heartbeat(jsonb) from public, anon, authenticated;
grant execute on function public.grasshopper_touch_heartbeat(jsonb) to service_role;
