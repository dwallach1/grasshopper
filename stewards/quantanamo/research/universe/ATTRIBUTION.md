# Point-in-time index membership

Copied from [pitindex](https://github.com/arielNacamulli/pitindex) (MIT, Copyright 2026 Ariel Nacamulli). Files: `sp500_seed.csv`, `sp500_changes.csv`, `sp500_current.csv`, `sp400_seed.csv`, `sp400_changes.csv`, `sp400_current.csv`, `sp600_seed.csv`, `sp600_changes.csv`, `sp600_current.csv`. S&P 600 history in this file starts at the 2021-03-31 seed. There is no free point-in-time membership before that date.

S&P 500 membership is reconstructed from a 2004-12-30 seed plus change events. Most events through 2019 are diffs of the fja05680 daily snapshots. S&P 400 membership starts at a 2011-11-20 seed. Later events come from Wikipedia change tables and Wikipedia revision diffs, which date some changes to the revision day rather than the effective day and miss some removals. The upstream build log measured a 3.75% difference versus the current S&P 400 roster.

Rows whose reason starts with `reconciliation:` are dropped. Those rows force today's roster to match by inserting or deleting names on the seed date or on the build date, which is not point-in-time.

This is not CRSP. Names that were never captured by the seed or the change log are absent. Current-constituent survivorship is reduced, not eliminated.
