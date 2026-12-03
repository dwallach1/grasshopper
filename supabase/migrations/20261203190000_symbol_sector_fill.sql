-- Sector gaps fill themselves.
--
-- symbol_sector_gaps already lists a new earnings-sheet name. The sheet
-- insert does not fetch a sector, and the only cron is
-- propose_ontology_candidates. symbol_sectors.py is a box command. On
-- 2026-12-03 every symbol_sectors row was source robinhood_fundamentals,
-- written by hand. This file does not invent a sector.
--
-- A non-null sector owns the row at any age, so a Robinhood taxonomy is not
-- listed again after 30 days and the other source cannot be asked to replace
-- it. A missing row is a gap. A no_sector row is tried again after 30 days.
-- oldest_at is the earliest lot or sheet time for the oldest gap.
-- oldest_age_hours is that age. line is set only when that age is more than
-- 24 hours, and it names no ticker. The public desk can read the line. It
-- still cannot read the ticker list.
--
-- pg_cron symbol_sector_fill runs at minute 5 of every sixth hour, before
-- propose_ontology_candidates at minute 15. The job calls edge function
-- symbol-sector-fill. It does nothing until Vault holds project_url and
-- secret_key (the project default secret key, sent as the apikey header).
-- The function reads FINANCIAL_DATASETS_API_KEY from its own environment.
-- Those two Vault rows and that key are set after deploy. They are not in
-- this file. Retired roles get no grant.

create schema if not exists extensions;

create extension if not exists pg_net with schema extensions;

create or replace function public.symbol_sector_gaps(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_symbols jsonb;
  v_oldest timestamptz;
  v_age numeric;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;

  -- A non-null sector is filled. A recent no_sector row is left alone for
  -- 30 days. Anything else on the desk is a gap. oldest_at is when that
  -- name first showed up on a lot or a sheet in the window.
  select
    coalesce(jsonb_agg(s.symbol order by s.symbol), '[]'::jsonb),
    min(s.first_on_desk)
  into v_symbols, v_oldest
  from (
    select d.symbol, min(d.observed_at) as first_on_desk
    from private.sector_desk_symbols() d
    where exists (select 1 from public.symbols y where y.symbol = d.symbol)
      and not exists (
        select 1
        from public.symbol_sectors ss
        where ss.symbol = d.symbol
          and (
            ss.sector is not null
            or ss.fetched_at >= now() - interval '30 days'
          )
      )
    group by d.symbol
  ) s;

  if v_oldest is null then
    v_age := null;
  else
    v_age := round((extract(epoch from (now() - v_oldest)) / 3600.0)::numeric, 1);
  end if;

  return jsonb_build_object(
    'symbols', v_symbols,
    'window_days', 45,
    'oldest_at', v_oldest,
    'oldest_age_hours', v_age
  );
end;
$$;

comment on function public.symbol_sector_gaps(jsonb) is
  'Tickers on a recent lot or earnings sheet with no owned sector and no sector row in the last 30 days. oldest_at and oldest_age_hours describe the oldest such name. Does not assign a sector.';

revoke all on function public.symbol_sector_gaps(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.symbol_sector_gaps(jsonb) to quantanamo_worker, service_role;

-- Same gap rule as symbol_sector_gaps. A stored company.facts row is written
-- before another request is bought. A payload with no sector is not invented.
create or replace function public.symbol_sector_vault(p jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'symbol', g.symbol,
           'sector', nullif(btrim(coalesce(
             f.payload_json->>'sector',
             f.payload_json->'company_facts'->>'sector',
             ''
           )), ''),
           'industry', nullif(btrim(coalesce(
             f.payload_json->>'industry',
             f.payload_json->'company_facts'->>'industry',
             ''
           )), ''),
           'source', 'financialdatasets_company_facts'
         ) order by g.symbol), '[]'::jsonb)
    into v_rows
  from (
    select distinct d.symbol
    from private.sector_desk_symbols() d
    where exists (select 1 from public.symbols y where y.symbol = d.symbol)
      and not exists (
        select 1
        from public.symbol_sectors ss
        where ss.symbol = d.symbol
          and (
            ss.sector is not null
            or ss.fetched_at >= now() - interval '30 days'
          )
      )
  ) g
  join lateral (
    select r.payload_json
    from public.financial_records r
    where r.dataset = 'company.facts'
      and upper(r.ticker) = g.symbol
    order by r.fetched_at desc
    limit 1
  ) f on true;

  return jsonb_build_object('rows', v_rows);
end;
$$;

comment on function public.symbol_sector_vault(jsonb) is
  'Stored Financial Datasets company.facts sector and industry for tickers that still need a symbol_sectors row. A non-null sector is not a gap. Does not call the network and does not invent a sector when the payload has none.';

revoke all on function public.symbol_sector_vault(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.symbol_sector_vault(jsonb) to quantanamo_worker, service_role;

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
  v_age numeric;
  v_oldest timestamptz;
  v_line text;
begin
  if v_actor is null or v_actor in ('', 'none') then
    v_actor := session_user;
  end if;

  -- Same names as symbol_sector_gaps. The owner runs that function. The
  -- ticker list is returned only for a role that can already select the table.
  -- The age and the sentence do not name a ticker, so the public desk gets them.
  v_gaps := public.symbol_sector_gaps('{}'::jsonb);
  v_symbols := coalesce(v_gaps->'symbols', '[]'::jsonb);
  if jsonb_typeof(v_symbols) is distinct from 'array' then
    v_symbols := '[]'::jsonb;
  end if;
  v_n := coalesce(jsonb_array_length(v_symbols), 0);
  v_window := coalesce((v_gaps->>'window_days')::integer, 45);
  v_oldest := nullif(v_gaps->>'oldest_at', '')::timestamptz;
  v_age := (v_gaps->>'oldest_age_hours')::numeric;

  if v_n > 0 and v_oldest is not null and v_oldest < now() - interval '24 hours' then
    v_line := format(
      '%s earnings %s no sector. The oldest gap is %s hours.',
      v_n,
      case when v_n = 1 then 'name has' else 'names have' end,
      trim(to_char(v_age, 'FM999990.0'))
    );
  else
    v_line := null;
  end if;

  if not has_table_privilege(v_actor, 'public.symbol_sectors', 'select') then
    return jsonb_build_object(
      'n', v_n,
      'window_days', v_window,
      'oldest_at', v_oldest,
      'oldest_age_hours', v_age,
      'line', v_line
    );
  end if;

  select coalesce(jsonb_agg(elem.symbol order by elem.ord), '[]'::jsonb)
    into v_listed
  from jsonb_array_elements_text(v_symbols) with ordinality as elem(symbol, ord)
  where elem.ord <= 30;

  return jsonb_build_object(
    'n', v_n,
    'symbols', coalesce(v_listed, '[]'::jsonb),
    'window_days', v_window,
    'oldest_at', v_oldest,
    'oldest_age_hours', v_age,
    'line', v_line
  );
end;
$$;

comment on function private.watchdog_sector_gaps() is
  'Count of names on a recent lot or earnings sheet with no owned sector, the 45-day window, and up to 30 tickers sorted. oldest_at and oldest_age_hours are the oldest gap. line is set when that gap is more than 24 hours old and names no ticker. Tickers are omitted when the caller cannot select symbol_sectors. Does not assign a sector.';

revoke all on function private.watchdog_sector_gaps()
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function private.watchdog_sector_gaps()
  to quantanamo_worker, service_role;

-- Re-schedule in place. A missing Vault row makes the select match nothing,
-- so the job stays quiet until project_url and secret_key exist.
do $unschedule$
declare
  v_jobid bigint;
begin
  select j.jobid into v_jobid
  from cron.job j
  where j.jobname = 'symbol_sector_fill';
  if v_jobid is not null then
    perform cron.unschedule(v_jobid);
  end if;
end
$unschedule$;

select cron.schedule(
  'symbol_sector_fill',
  '5 */6 * * *',
  $job$
  select net.http_post(
    url := s.project_url || '/functions/v1/symbol-sector-fill',
    body := '{"source":"pg_cron"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', s.secret_key
    ),
    timeout_milliseconds := 5000
  )
  from (
    select
      (select decrypted_secret from vault.decrypted_secrets where name = 'project_url' limit 1) as project_url,
      (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key' limit 1) as secret_key
  ) s
  where s.project_url is not null
    and s.secret_key is not null;
  $job$
);
