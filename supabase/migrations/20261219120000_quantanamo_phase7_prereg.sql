-- Frozen E7.0 spec. No new grants. The prereg table already has worker policies.
-- E4 is absent because its text was not scored. Tests that were scored are killed.
-- Not applied by the research run.

insert into public.quantanamo_prereg_specs (spec_id, sha256, frozen_at, body)
values (
  'E7.0',
  'f21ebb6c368a3d7d5ec9fd4e08bd865199f7fdce26e5aef34f94396bed941fe6',
  timestamptz '2026-12-15 03:40:00+00',
  $e7${
  "spec_id": "E7.0",
  "frozen_at": "2026-12-15T03:40:00+00:00",
  "git_commit_of_code": "bc4f764900101f0e095407608c29259fc434c1fe",
  "mandate": "Information events from SEC filings. The book never buys SPY, QQQ, or a sector ETF. Price-pattern rules are not re-tested. PLTR is excluded.",
  "excluded": ["PLTR", "SPY", "QQQ", "XLB", "XLC", "XLE", "XLF", "XLI", "XLK", "XLP", "XLRE", "XLU", "XLV", "XLY"],
  "account": {
    "start_equity": 4700,
    "starter_dollars": 450,
    "max_lots": 8,
    "line_below_entry": 0.07,
    "cost_bp_per_side": 8,
    "slippage": "0.10 times ATR(14)/close at the entry session, capped at 50 bp per side"
  },
  "clock": "Entry uses the filing acceptance timestamp in America/New_York. Before 09:30 on a session, buy that session's open. From 09:30 until before 16:00, buy that session's close. At or after 16:00, or on a day that is not a session, buy the next session's open. A filing with no acceptance timestamp is skipped. The filing date alone is not used.",
  "hold": "Primary hold is 15 sessions, the midpoint of 10 and 20. The 7% line is checked on later daily closes. The close of session 15 is the time stop. Holds of 10 and of 20 are reported and cannot promote a rule.",
  "rules": {
    "E1": "Form 4 code P, acquired, officer or director, not a 10b5-1 plan when the checkbox is 1. Two or more distinct owners within 10 trading sessions, and their purchases add to at least $100,000. The event time is the acceptance of the filing that completes the cluster. Enter on the clock above.",
    "E2": "One CEO or CFO, by title, code P. The purchase is at least $250,000, or the shares bought are at least 10% of the shares owned before the purchase. Enter on that filing's clock.",
    "E3": "Form exactly SC 13D on the issuer's submissions. Amendments and SC 13G are not events. Enter on that filing's clock.",
    "E4": "An 8-K whose items include 8.01 or 7.01, whose document text matches an authorization or approval of a repurchase or buyback and states a dollar amount, and whose amount is at least 5% of market cap. Market cap is the latest DEI shares-outstanding frame whose period end is at least 45 days before the acceptance, times the prior session close. Missing text, amount, shares, or acceptance skips the event.",
    "E5": "An E1 cluster whose entry session is within 10 sessions after an Item 2.02 reaction. Same line and same 15-session hold. This is the only interaction. It is not a search."
  },
  "universe": "Point-in-time S&P 500 and S&P 400 for development, 2010-01-01 through 2018-12-31. S&P 500 in that window was already used for a different insider rule in Phase 4. That prior look is disclosed and is not the confirm. No high-vol filter on the gate. A top-quintile realized-vol slice is reported and cannot promote a rule.",
  "confirm": "S&P 600 point-in-time from the pitindex seed on 2021-03-31 through 2025-06-30. Free S&P 600 history does not start in 2019, so the pre-seed years are not invented. This index has not been scored. S&P 400 from 2019 through 2025-06 was spent by Phase 6 and is not used. One look, after development, for these five rules.",
  "spent": "2025-07-01 onward is not scored.",
  "excess": "Net trade return minus the equal-weight gross return of that day's point-in-time index members from the entry price's session close to the exit close. Fewer than 20 names with both prices makes the excess missing.",
  "gate": "Same bar as V6.0, on the unfiltered book. Positive mean excess in development and in the S&P 600 confirm window. Development t, clustered by entry week, at least 2. Median net trade positive or profit factor at least 1.3, in both windows. Mean excess still positive after the best 2% of trades are removed, in both windows. Book max drawdown 35% or less in both windows. The 10-session hold, the 20-session hold, and the high-vol slice cannot promote a rule.",
  "missing_bars": "Count PIT members with no Yahoo bar in the window. Those names are missing, not filled. A long-only rule is flattered if the missing names are the ones that later failed.",
  "n_rules": 5
}
$e7$::jsonb
)
on conflict (spec_id) do nothing;
