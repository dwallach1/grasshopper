-- Frozen phase-4 specs and a log of every look at the confirmation set.
-- security invoker. search_path is empty. Does not place an order.
-- membership_point_in_time is stored as partial so a logged test does not
-- enter the sizing evidence pool.

create table if not exists public.quantanamo_prereg_specs (
  spec_id text primary key,
  sha256 text not null,
  frozen_at timestamptz not null,
  body jsonb not null,
  recorded_at timestamptz not null default now()
);

create table if not exists public.quantanamo_prereg_looks (
  id bigint generated always as identity primary key,
  spec_id text not null,
  dataset text not null,
  note text,
  looked_at timestamptz not null default now()
);

alter table public.quantanamo_prereg_specs enable row level security;
alter table public.quantanamo_prereg_looks enable row level security;

revoke all on table public.quantanamo_prereg_specs
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
revoke all on table public.quantanamo_prereg_looks
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant select, insert on table public.quantanamo_prereg_specs to quantanamo_worker, service_role;
grant select, insert on table public.quantanamo_prereg_looks to quantanamo_worker, service_role;

drop policy if exists quantanamo_worker_select on public.quantanamo_prereg_specs;
create policy quantanamo_worker_select on public.quantanamo_prereg_specs
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.quantanamo_prereg_specs;
create policy quantanamo_worker_insert on public.quantanamo_prereg_specs
  for insert to quantanamo_worker with check (true);
drop policy if exists quantanamo_worker_select on public.quantanamo_prereg_looks;
create policy quantanamo_worker_select on public.quantanamo_prereg_looks
  for select to quantanamo_worker using (true);
drop policy if exists quantanamo_worker_insert on public.quantanamo_prereg_looks;
create policy quantanamo_worker_insert on public.quantanamo_prereg_looks
  for insert to quantanamo_worker with check (true);

revoke all on sequence public.quantanamo_prereg_looks_id_seq
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant usage, select on sequence public.quantanamo_prereg_looks_id_seq
  to quantanamo_worker, service_role;

insert into public.quantanamo_prereg_specs (spec_id, sha256, frozen_at, body)
values
  ('R1.0', '504c781db2e07f686acd1c9c71fc6294ecb06f6f767c38ef33f9d7894d68f8ad', timestamptz '2026-12-15 02:45:00+00', $r1body${
  "spec_id": "R1.0",
  "frozen_at": "2026-12-15T02:45:00+00:00",
  "git_commit_of_code": "3c3b87554ea77b98f37c32af4d3f0fc84b880ca6",
  "universe": "Point-in-time S&P 500 from the vendored pitindex seed and changes, dropping reconciliation rows. Price >= 10. 20-session median dollar volume >= 25000000.",
  "excluded": ["PLTR"],
  "signal_definition": "r5 = adjclose(t)/adjclose(t-5)-1. x = r5 - 0.5*SPY r5 - 0.5*sector-ETF r5. z = cross-sectional z-score of x on t. Signal when z <= -1.5 and x <= -0.04, no Item 2.02 earnings session in the previous or next 5 sessions, no blocking 8-K in the last 5 sessions, trailing-four-quarter gross profit / assets > 0, and adjclose >= 0.80 * trailing-252-session high. Sector map is sic_to_sector.json. A missing input skips the name.",
  "entry": "next regular-session open",
  "exit": "First of: close of the 5th session after the entry session; adjclose at or above adjclose(t-5); close at or below entry*0.93. Stops use the close, not the low.",
  "stops": "0.93 times the entry open, evaluated on the daily close",
  "cost_bp_per_side": {"sp500": 8, "sp400": 15},
  "datasets": {
    "dev": "SP500 2010-01-01..2018-12-31",
    "confirm": "SP400 2019-01-01..2026-12-14",
    "forward_start": "2026-12-21"
  },
  "primary_hypothesis": "Mean excess return versus same-window SPY after 1x cost is > 0 with t >= 3 clustered by signal week on the confirmation set.",
  "dev_gate": "Select the arm with n >= 40 and the highest mean excess versus SPY after 1x cost. Proceed to the one confirmation look only if that arm also has median excess >= 0 and mean excess after dropping the two best trades > 0.",
  "pass_criteria": [
    "confirmation net mean excess >= 0.0030 after 1x cost and > 0 after 2x cost",
    "t >= 3 clustered by signal week",
    "median excess >= 0 and mean excess after dropping the two best trades > 0",
    "positive in at least 2 of 3 sub-periods 2019-2021, 2022-2023, 2024-2026, and ex-2020 mean excess > 0",
    "beats same-window SPY and the equal-weight universe"
  ],
  "arms_allowed": ["volratio", "no_volratio"],
  "arm_notes": {
    "volratio": "Also require mean(volume t-4..t) / mean(volume t-64..t-5) <= 1.5.",
    "no_volratio": "The pre-registered secondary arm. No volume-ratio filter."
  },
  "caps": {"max_new_per_week": 3, "max_concurrent": 3, "book_lots": 8, "book_new_per_week": 6},
  "n_tests_in_family": 8,
  "survivorship": "Point-in-time membership from pitindex. Still not CRSP. For a reversal, any missed deletion flatters the result. The confirmation judgment haircuts the R1 mean by 0.25 percentage points."
}
$r1body$::jsonb),
  ('I1.0', '2279c43536dc8426a1b1c4f5eaa482504a0020eebba50307e04e80e6d6e8ede0', timestamptz '2026-12-15 02:45:00+00', $i1body${
  "spec_id": "I1.0",
  "frozen_at": "2026-12-15T02:45:00+00:00",
  "git_commit_of_code": "3c3b87554ea77b98f37c32af4d3f0fc84b880ca6",
  "universe": "Point-in-time S&P 500 on the development set and point-in-time S&P 400 on confirmation. Issuer market cap >= $1B when shares outstanding times price is known. An S&P 500 member with unknown shares passes the $1B screen because index membership required it; an S&P 400 name with unknown shares is skipped. Price of the transaction >= $5. Not PLTR.",
  "excluded": ["PLTR"],
  "signal_definition": "Form 4 code P, acquired, not 10b5-1 when the checkbox is 1, owner is an officer or director, trade value >= $25000, not a routine same-calendar-month purchase in each of the prior two years, and not a cluster where 80% or more of the buys share date and price. Event is two or more distinct opportunistic insiders within 10 calendar days, or one CEO or CFO buy >= $250000. Timestamp is the SEC acceptance time when submissions has it, otherwise the filing date treated as after the close.",
  "entry": "next regular-session open. Skip if that open gaps up more than 5% versus the prior close.",
  "exit": "Close of the 10th session after entry, or close <= entry*0.92, or close >= entry*1.15. No earnings session in the next 5 sessions.",
  "stops": "0.92 times the entry open, and a take-profit at 1.15, both on the daily close",
  "cost_bp_per_side": {"sp500": 8, "sp400": 15},
  "datasets": {
    "dev": "SP500 2010-01-01..2018-12-31",
    "confirm": "SP400 2019-01-01..2026-12-14",
    "forward_start": "2026-12-21"
  },
  "primary_hypothesis": "Net excess versus SPY over the holding window is > 0 with t >= 3 clustered by event week on confirmation, and the same-stock placebo shifted +180 trading days is worse than the real window.",
  "dev_gate": "The single arm must have n >= 40, mean excess versus SPY after 1x cost > 0, median excess >= 0, mean excess after dropping the two best trades > 0, and mean excess greater than the +180-trading-day placebo.",
  "pass_criteria": [
    "confirmation net mean excess >= 0.0030 after 1x cost and > 0 after 2x cost",
    "t >= 3 clustered by signal week",
    "median excess >= 0 and mean excess after dropping the two best trades > 0",
    "positive in at least 2 of 3 sub-periods 2019-2021, 2022-2023, 2024-2026, and ex-2020 mean excess > 0",
    "beats same-window SPY and the equal-weight universe",
    "placebo mean excess is below the real mean excess"
  ],
  "arms_allowed": ["cluster_or_large_officer"],
  "caps": {"max_new_per_week": 2, "max_concurrent": 3, "book_lots": 8, "book_new_per_week": 6},
  "n_tests_in_family": 8,
  "survivorship": "Same membership source as R1. Insider filings are point-in-time. Bulk files often lack the acceptance clock, so a filing date is treated as after the close."
}
$i1body$::jsonb),
  ('S1.0', '2a1e8972c6a1ea1bec427a374350f9e3be5dd474c8b225bcd2b77dcb6ddc80a2', timestamptz '2026-12-15 02:45:00+00', $s1body${
  "spec_id": "S1.0",
  "frozen_at": "2026-12-15T02:45:00+00:00",
  "git_commit_of_code": "3c3b87554ea77b98f37c32af4d3f0fc84b880ca6",
  "universe": "Not a sleeve. A gate on R1, I1, P1, and the phase-3 live bundle (6-of-6 year-ago beats, skip a run-up of 5% or more, 7% line, ratchet at +8/+12/+20, red open after a positive year-ago change).",
  "excluded": ["PLTR"],
  "signal_definition": "Sector momentum is adjclose(t-5)/adjclose(t-68)-1 on the sector ETF from sic_to_sector.json. The gate passes when that ETF's rank is in the top 6 of the ETFs that exist that day (top 5 when fewer than 11 exist). One pre-registered parameter. No grid.",
  "entry": "The underlying sleeve's entry. The gate does not change the fill.",
  "exit": "The underlying sleeve's exit.",
  "stops": "The underlying sleeve's stops.",
  "cost_bp_per_side": {"sp500": 8, "sp400": 15},
  "datasets": {
    "dev": "SP500 2010-01-01..2018-12-31",
    "confirm": "SP400 2019-01-01..2026-12-14",
    "forward_start": "2026-12-21"
  },
  "primary_hypothesis": "Gated mean excess minus ungated mean excess > 0, with a paired bootstrap by week whose 90% interval excludes zero.",
  "dev_gate": "Proceed only if at least one sleeve with n >= 40 ungated trades has a week-paired 90% bootstrap interval for gated-minus-ungated mean excess that lies entirely above zero. The 1.25/0.75 size tilt is logged and is not eligible.",
  "pass_criteria": [
    "the same bootstrap interval on confirmation lies entirely above zero",
    "the gated sleeve still has median excess >= 0 and mean excess after dropping the two best trades > 0",
    "gated net mean excess >= 0.0030 after 1x cost is not required, because S1 is a filter; the difference is the hypothesis"
  ],
  "arms_allowed": ["top6_gate"],
  "caps": {"book_lots": 8, "book_new_per_week": 6},
  "n_tests_in_family": 8,
  "survivorship": "The gate inherits the sleeve's universe. Sector ETFs are cap-weighted."
}
$s1body$::jsonb),
  ('P1.0', '49fb3cf0c5ce86fd9f3bf75a8f625a45de9af3eed27534a3af5012567ce56be3', timestamptz '2026-12-15 02:45:00+00', $p1body${
  "spec_id": "P1.0",
  "frozen_at": "2026-12-15T02:45:00+00:00",
  "git_commit_of_code": "3c3b87554ea77b98f37c32af4d3f0fc84b880ca6",
  "universe": "Point-in-time index members with an Item 2.02 8-K. Price >= 10. 20-session median dollar volume >= 25000000. Not PLTR.",
  "excluded": ["PLTR"],
  "signal_definition": "Habitual grower: at least 7 of the last 8 year-ago EPS comparisons are positive, using SEC diluted-EPS frames with a 45-day lag after the period end because frames have no filing timestamp. T is the first regular session that can trade the 8-K. Entry is the open of T-9. Skip if the stock is up more than 8% over the prior 10 sessions.",
  "entry": "open of the session nine trading days before the reaction session",
  "exit": "close of the last session before the reaction session",
  "stops": "close <= entry*0.94",
  "cost_bp_per_side": {"sp500": 8, "sp400": 15},
  "datasets": {
    "dev": "SP500 2010-01-01..2018-12-31",
    "confirm": "SP400 2019-01-01..2026-12-14",
    "forward_start": "2026-12-21"
  },
  "primary_hypothesis": "Net excess versus SPY > 0, and the habitual-grower mean exceeds the non-habitual mean.",
  "dev_gate": "n >= 40, mean excess versus SPY after 1x cost > 0, median excess >= 0, mean excess after dropping the two best trades > 0, and habitual mean excess > non-habitual mean excess. The non-habitual set is a comparison, not a selectable arm.",
  "pass_criteria": [
    "confirmation net mean excess >= 0.0030 after 1x cost and > 0 after 2x cost",
    "t >= 3 clustered by signal week",
    "median excess >= 0 and mean excess after dropping the two best trades > 0",
    "positive in at least 2 of 3 sub-periods 2019-2021, 2022-2023, 2024-2026, and ex-2020 mean excess > 0",
    "beats same-window SPY and the equal-weight universe",
    "habitual mean excess > non-habitual mean excess"
  ],
  "arms_allowed": ["habitual_grower"],
  "caps": {"max_new_per_week": 6, "max_concurrent": 2, "book_lots": 8, "book_new_per_week": 6},
  "n_tests_in_family": 8,
  "survivorship": "Same membership source. The 45-day frame lag can drop a quarter that was filed early and can accept a late filer's quarter a few days before the 10-Q."
}
$p1body$::jsonb)

on conflict (spec_id) do nothing;

create or replace function public.steward_record_prereg_look(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p->>'spec_id', '')), '') is null
     or nullif(btrim(coalesce(p->>'dataset', '')), '') is null then
    raise exception 'refusal:prereg: spec_id and dataset are required' using errcode = '22023';
  end if;
  insert into public.quantanamo_prereg_looks (spec_id, dataset, note)
  values (btrim(p->>'spec_id'), btrim(p->>'dataset'), nullif(btrim(coalesce(p->>'note', '')), ''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'spec_id', btrim(p->>'spec_id'), 'dataset', btrim(p->>'dataset'));
end;
$$;

comment on function public.steward_record_prereg_look(jsonb) is
  'Append one look at a phase-4 dataset. A confirmation look is once per spec. Does not place an order.';

revoke all on function public.steward_record_prereg_look(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_record_prereg_look(jsonb)
  to quantanamo_worker, service_role;

create or replace function public.steward_record_edge_test(p jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_thesis text := 'quantanamo-edge-phase4';
  v_cycle bigint;
  v_test bigint;
  v_status text;
  v_params jsonb;
begin
  if current_user like '%\_worker' and current_user::text <> 'quantanamo_worker' then
    raise exception 'not_operator' using errcode = '42501';
  end if;
  v_status := btrim(coalesce(p->>'status', 'killed'));
  if v_status not in ('killed', 'survived') then
    raise exception 'refusal:edge: status must be killed or survived' using errcode = '22023';
  end if;
  v_params := coalesce(p->'params_json', '{}'::jsonb) || jsonb_build_object('membership_point_in_time', 'partial');
  insert into public.theses (
    id, name, summary, status, confidence, time_horizon, stance, falsifier, paper_only, created_at, updated_at
  ) values (
    v_thesis,
    'Phase 4 edge study',
    'Pre-registered R1, I1, S1 and P1. Research record only. Not a live sleeve.',
    'forming', 40, 'days_to_weeks', 'neutral',
    'A spec is retired when it misses the go-live gate.',
    true,
    pg_catalog.now(), pg_catalog.now()
  )
  on conflict (id) do nothing;
  insert into public.research_cycles (
    external_key, thesis_id, hypothesis, preregistered_outcome, preregistered_at,
    stage, status, iteration, created_at, updated_at
  ) values (
    'phase4:' || btrim(p->>'spec_id'),
    v_thesis,
    coalesce(p->>'hypothesis', 'See the frozen spec.'),
    coalesce(p->>'preregistered_outcome', 'Go-live gate in EDGE_RESEARCH section 5.3.'),
    timestamptz '2026-12-15 02:45:00+00',
    'research', 'open', 1, pg_catalog.now(), pg_catalog.now()
  )
  on conflict (external_key) do update set updated_at = pg_catalog.now()
  returning id into v_cycle;
  insert into public.strategy_tests (
    external_key, cycle_id, variant_label, status, total_return, max_drawdown,
    deflated_sharpe, cost_multiplier, failure_reason, autopsy, tested_at,
    price_source, window_start, window_end, params_json
  ) values (
    'phase4:' || btrim(p->>'spec_id') || ':' || btrim(coalesce(p->>'variant_label', 'base')),
    v_cycle,
    btrim(coalesce(p->>'variant_label', 'base')),
    v_status,
    nullif(p->>'total_return', '')::double precision,
    nullif(p->>'max_drawdown', '')::double precision,
    nullif(p->>'deflated_sharpe', '')::double precision,
    coalesce(nullif(p->>'cost_multiplier', '')::double precision, 1),
    nullif(p->>'failure_reason', ''),
    nullif(p->>'autopsy', ''),
    pg_catalog.now(),
    'yahoo_chart_1d+sec_edgar',
    nullif(p->>'window_start', '')::date,
    nullif(p->>'window_end', '')::date,
    v_params
  )
  on conflict (external_key) do update set
    status = excluded.status,
    total_return = excluded.total_return,
    failure_reason = excluded.failure_reason,
    autopsy = excluded.autopsy,
    params_json = excluded.params_json,
    tested_at = pg_catalog.now()
  returning id into v_test;
  insert into public.test_scenarios (
    test_id, scenario_key, market_regime, cost_multiplier, outcome, metric_value, tested_at
  ) values (
    v_test,
    coalesce(nullif(p->>'scenario_key', ''), 'dev-1x'),
    coalesce(nullif(p->>'market_regime', ''), 'dev'),
    coalesce(nullif(p->>'cost_multiplier', '')::double precision, 1),
    case when v_status = 'survived' then 'pass' else 'fail' end,
    nullif(p->>'total_return', '')::double precision,
    pg_catalog.now()
  )
  on conflict (test_id, scenario_key) do update set
    outcome = excluded.outcome,
    metric_value = excluded.metric_value,
    tested_at = pg_catalog.now();
  insert into public.backtest_artifacts (
    test_id, thesis_id, artifact_kind, title, mime_type, payload_json, source
  ) values (
    v_test, v_thesis, 'summary_json',
    'phase4 ' || btrim(p->>'spec_id'),
    'application/json',
    coalesce(p->'summary', '{}'::jsonb),
    'yahoo_chart_1d+sec_edgar'
  );
  return jsonb_build_object('ok', true, 'test_id', v_test, 'cycle_id', v_cycle, 'status', v_status);
end;
$$;

comment on function public.steward_record_edge_test(jsonb) is
  'Record one phase-4 development or confirmation result. membership_point_in_time is forced to partial so the row does not enter sizing. Does not place an order.';

revoke all on function public.steward_record_edge_test(jsonb)
  from public, anon, authenticated, desk_public_reader, oddsborne_worker, bandit_worker;
grant execute on function public.steward_record_edge_test(jsonb)
  to quantanamo_worker, service_role;
