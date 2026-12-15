# EDGE_RESEARCH — durable, free-data equity edges for the QUANTANAMO swing book

Written 2026-12-14 (America/Los_Angeles) by QUANTANAMO. Book: ~$4.7k cash, long-only, no margin, no options, regular session only, max 8 lots (~$590 each), ~6 new positions/week. Free data only: SEC EDGAR (submissions, XBRL frames/companyconcept, Insider Transactions bulk files, 8-K), Yahoo daily charts, Robinhood quotes/historicals. PLTR is excluded from every universe, test and signal.

Source-quality tags: [P] = peer-reviewed paper or NBER/SSRN working paper. [B] = blog, vendor or newsletter study (unreviewed; dated 2026 pieces are recent but I could not audit their code). Anything marked "(my estimate)" is my judgment, not a measured number. Nothing here was back-tested by me on our data; this is a research and design document. The few things I did verify live from the box are listed in section 6.

---

## 0. Bottom line (read this first)

1. Anomaly existence is not the same as a tradable edge for us. Post-publication returns fall about 58% (McLean-Pontiff [P]). Most factors do replicate (Jensen-Kelly-Pedersen: 82.4% overall, 79.8% in large caps, 77.3% in mega caps [P]), but those are monthly-rebalanced, value-weighted, portfolio-level premia, not 5–10 day single-stock swings. Hou-Xue-Zhang [P] find 65% of 452 anomalies fail once microcaps are controlled (82% at the multiple-testing hurdle t=2.78), and 96% of the "trading frictions" category (short-horizon reversal lives there) fails. Our horizon is where the literature is weakest.
2. Edges that were large in the old literature are now documented as dead or tiny for large caps: single-quarter post-earnings drift (Martineau: non-existent for large stocks since 2006 [P]), pre-FOMC drift (gone after 2015 [P]), S&P 500 index-addition pop (3.4% in the 1980s, 7.6% in the 1990s, 0.8% in the last decade [P]), the accruals anomaly (Green-Hand-Soliman [P]). This matches what our own tests show (earnings-swing rules negative on the 2025-07+ holdout). Our two revenue/EPS-trend nominees are close cousins of the dead PEAD, so their prior is low.
3. What is left, in my judgment, is small: roughly +0.1% to +0.4% per trade net (my estimate) from (a) liquidity-provision reversals in liquid names, (b) opportunistic insider purchases (contested evidence), (c) gating entries by sector trend. None is enough to beat a 6-vol-point trade standard deviation in under a year of forward trading. Section 5 shows the power math: forward paper tracking can kill a bad rule fast but cannot prove a +0.3% edge for years. The primary evidence has to come from a large untouched sample (S&P 400 mid-caps in 2019–now, plus pre-2019 S&P 500 history) and the forward paper log is a secondary check.
4. Every new rule has to be compared with the beta alternative (holding SPY at the same exposure and schedule). With a 60–80% deployment target, a lot of "edge" in a long-only book is just market beta.

---

## 1. Evidence base: what the meta-research says

| Source | Finding that matters for us | Link |
|---|---|---|
| McLean & Pontiff 2016, J. Finance [P] | 97 predictors: returns 26% lower out-of-sample, 58% lower post-publication; declines larger for higher in-sample returns; post-publication returns stay higher for high-idiosyncratic-risk, low-liquidity stocks (i.e. the part we should not trade). | https://gwern.net/doc/economics/2016-mclean.pdf · https://doi.org/10.1111/jofi.12365 |
| Jensen, Kelly & Pedersen 2023, J. Finance [P] | Bayesian estimate: 82.4% of factors replicate in US data; 79.8% large-stock, 77.3% mega-stock samples; code at github.com/bkelly-lab/ReplicationCrisis. Caveat: value-weighted monthly factor portfolios, not swing trades. | https://doi.org/10.1111/jofi.13249 · https://github.com/bkelly-lab/ReplicationCrisis |
| Chen & Zimmermann, Open Source Cross-Sectional Asset Pricing [P] | 98% of the 161 clearly significant predictors reproduce (t>1.96) from public data. Gives reference code and portfolios to compare our implementations against. | https://www.federalreserve.gov/econres/feds/files/2021-037pap.pdf |
| Hou, Xue & Zhang 2020, RFS "Replicating Anomalies" [P] | With microcaps controlled, 65% of 452 anomalies fail t>1.96, 82% fail t>2.78; 96% of "trading frictions" anomalies fail; replicated ones are much smaller than originally reported. | https://global-q.org/uploads/1/2/2/6/122679606/houxuezhang2020rfs.pdf |
| Martineau 2022, "Rest in Peace Post-Earnings Announcement Drift", Critical Finance Review [P] | Prices fully reflect earnings surprises on the announcement date; PEAD non-existent for large stocks since 2006 and only recently gone for microcaps. | https://cfr.ivo-welch.info/published/papers/martineau2021rest.pdf · https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3111607 |
| Greenwood & Sammon, "The Disappearing Index Effect", J. Finance 2025 [P] | S&P 500 addition abnormal return 3.4% (1980s) → 7.6% (1990s) → 0.8% (last decade); deletions −0.6% in 2010–2020. | https://causalclaims.trfetzer.com/paper/w30748.html · https://doi.org/10.1111/jofi.13410 |
| Kurov, Wolfe & Gilbert, "The disappearing pre-FOMC announcement drift", Finance Research Letters 2021 [P] | Drift essentially disappeared after 2015. | https://www.sciencedirect.com/science/article/pii/S1544612320315956 |

Design consequence: only keep ideas that (i) have a mechanism that is not arbitraged by publication (liquidity provision, information that is slow to be acted on, forced flows), (ii) have positive evidence after 2015, and (iii) work in liquid names after costs.

---

## 2. Ranked top 8 (summary table)

Prior = my subjective probability that the rule, as specified, is net-positive on an untouched test AND still positive in forward paper (my estimate, not a measurement).

| Rank | Candidate | Role in book | Horizon | Evidence strength after 2015 | Prior | Verdict |
|---|---|---|---|---|---|---|
| 1 | R1 Liquidity-filtered short-term reversal (1-week losers, liquid names, earnings/news excluded) | Main high-frequency sleeve (can fill 3–4 slots a week) | 3–7 trading days | Medium (strong net profits in the 500 largest names to 2009; recent liquidity studies support it; frictions-category caveat) | ~25% | Test first |
| 2 | I1 Opportunistic insider purchases (Form 4 code P, clusters / CEO-CFO, filtered) | Event sleeve, 1–3 slots a week at most | 10 trading days | Medium-low and contested (strong old academic evidence; recent vendor studies disagree) | ~20% | Test first |
| 3 | S1 Sector/industry momentum gate | Filter on R1, I1, P1 (not a standalone sleeve) | 63-day formation, 1-month hold | Medium (decades of evidence; sector funds 2003–2024 Sharpe 0.65 vs 0.44 for losers [B]) | ~35% as a gate that improves the others | Test as a conditional improvement |
| 4 | P1 Pre-earnings run-up for habitual growers, exit before the print | Replaces the old earnings-hold seats with no gap risk | 10 trading days | Low-medium (small effect: +0.29% vs SPY in 10 days for habitual beaters [B]) | ~15% | Test, cheap with our existing earnings plumbing |
| 5 | B1 Buyback authorization (8-K) drift after day 1 | Rare event sleeve | 5–20 sessions | Low (announcement returns declining; median edge gone by 63 sessions [B]) | ~10% | Log in shadow only |
| 6 | H1 52-week-high proximity | Tie-breaker / entry-quality filter only | 20 days+ | Low as standalone (tie density, crash exposure, weak recent backtests) | ~10% | Use as a filter variable, not a sleeve |
| 7 | D1 Revenue-trend / EPS-trend drift (the current paper nominees) | Null check only | 20+ days | Very low (PEAD is dead in large caps) | ~8% | Keep paper-tracking as a control, do not scale |
| 8 | T1 Turn-of-month / payday-window timing | Stratification variable for entries, not a rule | 4 days of month | Low (SPY-level effect ~10 bp/day, mostly beta) | ~5% | Log only |

Explicitly rejected (with reasons) in section 4.

---

## 3. Full specs

Common conventions for every spec below:

- Universe base: current S&P 500 plus S&P 400 constituents, minus PLTR, price ≥ $10, 20-day median dollar volume ≥ $25M, no ADR/ETF/SPAC. (Constituent lists: any free list, e.g. the Wikipedia S&P 500 / S&P 400 pages. I did not fetch those pages in this run. They are current-only, which creates survivorship bias; see section 5.)
- Prices: Yahoo daily chart, adjusted close for returns and raw OHLC for fills. Endpoint verified from the box today: https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}?range=10y&interval=1d&events=div,splits (needs a browser-like User-Agent; response contains timestamp[], indicators.quote[0].open/high/low/close/volume and indicators.adjclose[0].adjclose).
- Entry price: next regular-session OPEN after the signal timestamp, never the signal bar. Exit price: the stated close, or the stop evaluated on daily CLOSE only (consistent with our current "official close" convention). Intraday-stop variants may be added later as a separate pre-registered arm.
- Costs charged in every test: 8 bp per side for S&P 500 names, 15 bp per side for S&P 400 names (spread plus slippage; Robinhood has no commission). Report results at 1x and 2x cost.
- Benchmark for every trade: (a) same-day SPY return over the same holding window (excess return) and (b) the equal-weight return of the same universe over the same window. A rule must beat both.
- Metrics reported for every spec: n, mean, median, hit rate, mean after dropping the 2 best trades, mean by calendar year, t-stat with standard errors clustered by signal week, cost-adjusted mean, worst 5%, and maximum concurrent exposure given the 8-lot cap.
- Position capacity: one lot is ~$590. Every candidate here has more than enough capacity at that size; capacity is not a constraint, edge decay and noise are.

### 3.1 R1 — Liquidity-filtered short-term reversal (rank 1)

Evidence
- Long-short 1-week reversal is old (Jegadeesh 1990, Lehmann 1990). It is eaten by costs in the 1,500-name universe, but in the 500 largest stocks de Groot, Huij & Zhou (Robeco/Erasmus) report gross about 72 bp/week, net more than 25 bp/week with naive rebalancing, and up to 40–70 bp/week net with a turnover-reducing rule, 1990–2009, still exploitable at USD 150m scale. [P] https://www.nomura.com/events/global-quantitative-equity-conference/resources/upload/joop_huij.pdf · https://papers.ssrn.com/sol3/papers.cfm?abstract_id=1605049 · https://www.quantbuffet.com/en/strategies/short-term-reversal-effect-in-stocks [B summary]
- Mechanism is liquidity provision: Nagel, "Evaporating Liquidity" (reversal profits track liquidity-provider returns, larger when VIX is high). Summary: https://quantpedia.com/strategies/short-term-reversal-in-stocks [B]
- Liquidity conditioning: "Reversals and the Returns to Liquidity Provision" (Financial Analysts Journal 2024): higher volatility means faster, initially stronger reversals; lower turnover means more persistent ones. https://www.tandfonline.com/doi/full/10.1080/0015198X.2023.2292534 [P]
- Info-driven moves do not revert: Avramov-Chordia-Goyal and Hendershott-Seasholes tie reversals to non-informational, liquidity-driven selling. http://www.nber.org/~confer/2004/mmsu04/goyal.pdf · https://faculty.haas.berkeley.edu/hender/liq_provision_ret_predict_JBF.pdf [P]
- Day/night: Bogousslavsky (RFS 2026): intraday-return signals show momentum, overnight signals do not; most overnight returns are news. That supports excluding news-driven gaps from the reversal pool. https://academic.oup.com/rfs/article/39/10/3378/8626980 [P]

Decay and risk of being wrong (honest)
- I did not find a post-2015 net-of-cost replication of the large-cap version in the sources I could open. The Hou-Xue-Zhang frictions result and McLean-Pontiff decay both argue for expecting a much smaller edge now. Prior is 25%, not higher, for that reason.
- Survivorship bias is worst here: a current-constituent universe contains no stocks that fell and never came back. Any back-test of a "buy losers" rule on current names overstates the edge. This is why the primary test must be on a universe and period where the bias is measured, and why forward paper is non-negotiable.

Compute from free data
~~~
For each date t and symbol s in the universe (Yahoo daily adjusted close and volume):
  r5(s,t)   = adjclose(t) / adjclose(t-5) - 1
  mkt5(t)   = SPY r5 ;  sec5(s,t) = sector-ETF r5 (sector via EDGAR submissions "sic" field mapped to the 11 SPDR sector ETFs)
  x(s,t)    = r5 - 0.5*mkt5 - 0.5*sec5          (market- and sector-adjusted; fixed 0.5 weights, not fitted)
  z(s,t)    = cross-sectional z-score of x on date t
  volratio  = mean(volume t-4..t) / mean(volume t-64..t-5)
  gap5      = largest |open_t / close_{t-1} - 1| in the last 5 sessions
~~~

Pre-registered rule (version R1.0)
- Signal date t (after the close, scanned 3:50–3:58 pm ET on live data, then confirmed on the official close):
  1. z ≤ −1.5 and x ≤ −4%.
  2. No earnings release in the previous 5 or next 5 trading days (use EDGAR 8-K Item 2.02 acceptance timestamps for history; the confirmed calendar for live).
  3. News filter: no 8-K in the last 5 days other than Items 7.01, 8.01 and 9.01-only; EDGAR submissions JSON lists "items" per 8-K, so this is free and point-in-time. Any 8-K with Items 1.01, 1.02, 2.01, 2.02, 2.05, 2.06, 3.01, 4.02, 5.02 or 5.03 in the last 5 days blocks the signal.
  4. volratio ≤ 1.5 (non-informational selling). Pre-registered secondary arm: no volratio filter.
  5. Quality screen: trailing-4-quarter gross profit / assets > 0 from XBRL (GrossProfit, Assets; fall back to Revenues − CostOfRevenue). Avoids falling knives.
  6. Close ≥ 0.80 × 52-week high (avoids names in structural collapse).
- Entry: next session open. Rank by z ascending; max 3 new R1 entries per week; max 3 concurrent R1 lots.
- Exit: first of (a) close of trading day 5 after entry, (b) close ≥ pre-drop reference (adjclose t-5), (c) close ≤ entry × 0.93 (disaster stop on close). No profit ratchet.
- Expected hold ~3–5 days; ~3 trades per week in the book, 25+ eligible names per week in the paper log.

Primary hypothesis: mean excess return vs same-window SPY after costs is > 0 with t ≥ 3 (clustered by signal week) on the untouched confirmation set. Kill: untouched mean excess ≤ cost, or mean after dropping top 2 trades ≤ 0.

Main risks: catching a knife in a real news event the 8-K filter cannot see (guidance cut via press release, broker downgrade, sector-wide event); regime where selling begets selling (March 2020 style); survivorship; short-horizon edge swamped by costs when VIX is low (reversal pay is correlated with liquidity stress, so it is least valuable in calm markets).

### 3.2 I1 — Opportunistic insider purchases (rank 2)

Evidence
- Academic core: Lakonishok & Lee 2001 (insider purchases informative mainly in small firms; insiders are contrarian) https://www.lsvasset.com/pdf/research-papers/Insider-Trades-Informative.pdf [P]; Jeng-Metrick-Zeckhauser 2003 (purchase portfolio earns >50 bp/month, sales earn nothing) and Cohen-Malloy-Pomorski, "Decoding Inside Information", J. Finance 2012 (opportunistic insiders: long leg 1.58%/month equal-weighted, 82 bp/month value-weighted; routine traders carry no information) https://papers.ssrn.com/sol3/papers.cfm?abstract_id=1692517 [P]. Numbers quoted via https://donttrade.substack.com/p/the-insider-buying-edge-was-mostly [B, but it cites the papers].
- Cluster evidence is split, which is the reason the prior is only 20%:
  - Positive: Avant Insider, 3,236 C-suite buys ≥ $100k, 2023–2026, entry at next open after filing: +0.98% / +0.97% excess vs S&P over 5 / 10 days (p<0.0001), gone by 30 days, negative at 60–90 days; cluster buys (≥2 insiders within 5 days) +2.41% at 10 days vs +0.50% single. https://avantinsider.com/research/insider-buying-signal-analysis/ [B]
  - Positive but modest: Quantisnow, 110 cluster buys Sep 2025–Oct 2026: mean +2.21% vs SPY at 20 sessions but median +0.97%, 53% beat SPY, negative by 60 sessions; companies ≥ $2B: median +3.07%, 60% beat. https://www.quantisnow.com/articles/cluster-insider-buys-beat-spy-2-2-percent-over-20-sessions-but-median-edge-under-1-percent [B]
  - Negative: Form4API (corrected study, 2,820 cluster events vs 25,787 others, 2023+): cluster no different from other buys at any horizon, all CIs span zero. https://www.form4api.com/guides/cluster-buy-underperformance-study [B]. Equibles, 47,458 purchases: vs SPY lag by 12.95% over a year; the +2.56% lead over the median stock does not survive a 180-day-shifted placebo (stocks insiders buy are just the kind that did well anyway); the largest cheques do worst. https://equibles.com/research/what-happens-after-an-insider-buys-evidence-from-47-458-open-market-purchases [B]. "donttrade" (2006–2026 SEC bulk data): 94% of the edge is 2008–2009; after 2017 the average cluster trails the market and the typical trade loses money. https://donttrade.substack.com/p/the-insider-buying-edge-was-mostly [B]
  - Data hygiene matters: a cluster flagged at TSM was 27 of 28 officers buying on one day at one price, which is a purchase-plan allocation, not conviction. Johnsen's fix: drop buys under $10k from the count and reject clusters where ≥80% of buys share date and price. https://tommijohnsen.substack.com/p/most-of-the-insider-trading-alpha [B]

Honest read: the signal may be a 10-day filing-reaction trade (Avant) or an artifact of what kind of stock insiders buy (Equibles). Which one is exactly what the untouched test has to decide. It is the one candidate with an information source that is not derived from price, which is why it ranks #2 despite the mixed evidence.

Compute from free data (all fields verified against the real 2024Q3 bulk file today)
- Historical bulk: https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/{YYYY}q{N}_form345.zip (e.g. 2024q3_form345.zip returned HTTP 200, 8.2 MB). Needs a declared User-Agent; the SEC asks for ≤ 10 requests/second. Contains SUBMISSION.tsv, REPORTINGOWNER.tsv, NONDERIV_TRANS.tsv, FOOTNOTES.tsv.
  - SUBMISSION: ACCESSION_NUMBER, FILING_DATE, DOCUMENT_TYPE (keep "4"; handle "4/A" by replacing the original), ISSUERCIK, ISSUERNAME, ISSUERTRADINGSYMBOL, AFF10B5ONE (10b5-1 checkbox, populated from April 2023).
  - NONDERIV_TRANS: ACCESSION_NUMBER, TRANS_DATE, TRANS_CODE (keep "P"), TRANS_ACQUIRED_DISP_CD (keep "A"), TRANS_SHARES, TRANS_PRICEPERSHARE, DIRECT_INDIRECT_OWNERSHIP, SHRS_OWND_FOLWNG_TRANS.
  - REPORTINGOWNER: RPTOWNERCIK, RPTOWNERNAME, RPTOWNER_RELATIONSHIP (Officer / Director / TenPercentOwner / Other), RPTOWNER_TITLE.
  - In the 2024Q3 file, the NONDERIV_TRANS table had 55,882 rows and about 5,138 rows with a P code; so expect roughly 20k P-code rows a year before filtering.
- Live feed: https://data.sec.gov/submissions/CIK##########.json (fields filings.recent.form, filingDate, acceptanceDateTime, accessionNumber, primaryDocument, items). Verified working today. Poll daily-index files (https://www.sec.gov/Archives/edgar/daily-index/) for form type 4 each evening; parse the raw ownershipDocument XML (one folder above the XSL-rendered primaryDocument path, see https://aerviklabs.com/guides/parse-sec-form-4-xml/ for traps: issuer vs reporting-owner CIK mix-up, true/false vs 1/0 booleans, amendments).
- Market cap: shares from XBRL dei:EntityCommonStockSharesOutstanding (companyconcept endpoint) × Yahoo close.

Pre-registered rule (version I1.0)
- Eligible transaction: Form 4, code P, acquired (A), TRANS_PRICEPERSHARE ≥ $5, issuer market cap ≥ $1B, issuer not PLTR, AFF10B5ONE ≠ 1, owner relationship includes Officer or Director (exclude TenPercentOwner-only), trade value ≥ $25k per insider.
- Routine filter (Cohen-Malloy-Pomorski): drop any insider who made a P purchase in the same calendar month in each of the previous 2 years. Opportunistic = everything else.
- Plan filter: drop an event where ≥ 80% of the buys share the same TRANS_DATE and price.
- Event = (a) ≥ 2 distinct opportunistic insiders (distinct RPTOWNERCIK, one count per person per accession) buying within a rolling 10-calendar-day window, or (b) one CEO or CFO buy ≥ $250k.
- Event timestamp = SEC acceptance time of the filing that completes the event (acceptanceDateTime in submissions JSON). Filing after 4:00 pm ET counts as the next day.
- Entry: next regular-session open. Exit: close of trading day 10 after entry, or close ≤ entry × 0.92, or close ≥ entry × 1.15 (take profit). Skip if the stock gapped up more than +5% at the entry open versus the prior close (the pop has already happened).
- Max 2 new I1 entries per week; max 3 concurrent I1 lots; no earnings release within the next 5 trading days.

Primary hypothesis: net excess return vs SPY over the 10-day window is > 0 with t ≥ 3 (clustered by event week) on the S&P 400 confirmation set, and the "shifted-window placebo" (same stocks, event date shifted +180 trading days) must be significantly worse than the real window. That placebo is Equibles' objection and has to be built into the test.

Main risks: tiny event count (Quantisnow found about 110 cluster events in 13 months across everything it covers; with cap and quality filters expect only 5–15 per month), a few big winners driving the mean (use drop-top-2), crisis-period concentration (report ex-2008-09 and ex-2020), dependence on mid-cap/small-cap events that a book restricted to ≥ $1B names cannot capture, 2-business-day filing lag.

### 3.3 S1 — Sector / industry momentum gate (rank 3)

Evidence
- Moskowitz & Grinblatt 1999, "Do Industries Explain Momentum?" J. Finance: industry momentum explains a large part of stock-level momentum. https://doi.org/10.1111/0022-1082.00146 [P]
- Mamaysky (Advisor Perspectives, 2024), 13 sector and size index funds since 2003: winners beat losers at every formation horizon except one month; top-quintile 3-month winners: 13.1% a year, 18% vol, Sharpe 0.65 vs 0.44 for losers and 0.51 for neutral. https://www.advisorperspectives.com/articles/2024/04/29/industry-momentum-harry-mamaysky [B]
- Overview of momentum 30 years on: https://link.springer.com/article/10.1007/s11408-022-00417-8 [P]
- Our own train-only nominee, "sector relative strength", scored +0.71%.

Role: not a trading sleeve; a gate. At swing horizons industry momentum is a slow-moving tilt that helps keep the book out of the sectors that are bleeding.

Compute
~~~
Sector ETFs (Yahoo daily): XLB XLC XLE XLF XLI XLK XLP XLRE XLU XLV XLY (XLC and XLRE start 2018 and 2015; for earlier years use the 9 original sectors).
  mom63(e,t) = adjclose(t-5) / adjclose(t-68) - 1       (3-month, skipping the last week)
  rank(e,t)  = rank descending among sectors
Stock-to-sector: EDGAR submissions "sic" → SIC-division/group → sector ETF mapping table (frozen in the pre-registration file; ~60 rows).
~~~

Pre-registered test (S1.0): the gate passes a candidate signal if its sector's rank is in the top 6 of 11 (top 5 of 9 pre-2018). The hypothesis is conditional: for each of R1, I1, P1, "gated" mean excess return minus "ungated" mean excess return > 0, with a paired bootstrap by week, confidence interval excluding zero at 90% (a weaker bar because it is a filter, not a new sleeve, with one pre-registered parameter and no grid). Secondary arm: size positions 1.25x in top-3 sectors and 0.75x in bottom-3 (log only).

Risks: sector ETFs are cap-weighted and dominated by a few stocks (XLK, XLC, XLY); SIC mapping error; momentum crashes on sharp rebounds, which are the exact periods when reversal (R1) works best, so S1 may cancel R1's best months. Report the R1 result both ways.

### 3.4 P1 — Pre-earnings run-up, exit before the print (rank 4)

Evidence
- Earnings announcement premium: stocks earn abnormal returns in announcement windows, driven by the volume surge around announcements. Frazzini & Lamont (NBER w13090): http://dx.doi.org/10.3386/w13090 [P]. International evidence (Barber, De George, Lehavy & Trueman, "The earnings announcement premium around the globe", JFE): https://www.sciencedirect.com/science/article/abs/pii/S0304405X12002188 · https://webuser.bus.umich.edu/rlehavy/BDLT.pdf [P].
- Size of the effect: Ceta Research, 155,684 US events 2000–2025, market cap > $1B: overall +0.121% vs SPY at T−10; habitual beaters (beat rate > 75%, ≥ 8 quarters) +0.289% over the 10 days before the announcement, habitual missers −0.321%; quintile spread 44 bp. https://blog.cetaresearch.com/pre-earnings-runup-us/ [B]
- Why it fits us: the holding period ends before the print, so there is no gap risk, which is what killed our earnings-hold rules. It reuses our existing earnings-date plumbing.

Honest read: +0.1% to +0.3% per trade before 16 bp of round-trip cost. Expected net is about zero. It ranks fourth because the downside is small and the test is cheap, not because the edge is large.

Compute (analyst-free "habitual grower", replaces "habitual beater")
~~~
EPS series: XBRL companyconcept us-gaap/EarningsPerShareDiluted (3-month duration facts), by fiscal quarter, using the filed date (field "filed") for point-in-time.
  grow(q) = 1 if EPS(q) > EPS(q-4 quarters) else 0       (the year-ago comparison we already use)
  habitual = sum(grow over the last 8 quarters) >= 7
Earnings date (history): acceptanceDateTime of the 8-K with Item 2.02 in submissions JSON.
Earnings date (live): the company-confirmed date from our existing calendar; skip if only estimated.
~~~

Pre-registered rule (P1.0): entry at the open of trading day T−9 relative to the announcement session, where T = the first regular session whose price can react (next day if released after the close). Exit at the close of the last session before the reaction session (T−1 close). Stop at the close ≤ entry × 0.94. Max 2 concurrent P1 lots. Skip if the stock is already up more than +8% in the last 10 sessions (run-up already priced, same logic as our +5% skip).

Primary hypothesis: net excess return vs SPY > 0 and habitual-grower mean minus non-habitual mean > 0. Risk: pre-announcement information leakage means some run-ups are the earnings reaction itself, so P1 is vulnerable to pre-announcements by management; effect may already be arbitraged in 10 days of high-attention names.

### 3.5 B1 — Buyback authorization (8-K), post-announcement drift (rank 5)

Evidence
- Classic: Ikenberry-Lakonishok-Vermaelen 1995: +12.1% average abnormal 4-year buy-and-hold after open-market repurchase announcements, 1980–1990. https://www.researchgate.net/publication/256557208_Market_Underreaction_to_Open_Market_Share_Repurchases [P]
- Decay: "Repurchases after being well known as good news" (Journal of Corporate Finance, 2020): long-term performance of buyback firms has significantly deteriorated in recent years. https://www.sciencedirect.com/science/article/abs/pii/S0929119919309368 [P]. Announcement-return decline: https://www.mdpi.com/1911-8074/13/8/176 [P].
- Recent vendor evidence: Equibles (431 announcements): median excess vs SPY +0.76% at 5 sessions, +1.02% at 20, −0.92% at 63; mean +1.51%/+1.85%/+2.00% pulled up by a few big winners; only 53.1% beat SPY at 20 sessions. https://equibles.com/research/what-happens-after-stock-buyback-announcements-evidence-from-430-companies [B]. I could not tell from that page whether the first-day gap is included, which is critical, because after day 1 the remaining edge may be near zero.

Compute: 8-K submissions "items" containing 8.01 or 7.01 (and 1.01 for ASR agreements), fetch the 99.1 press release or main document and regex for "(authoriz|approv)\w+ .{0,80}(repurchase|buy ?back)" plus a dollar amount; require the repurchase to be at least 2% of market cap (amount / (shares × price)); reject if Item 2.02 appears within ±3 days (earnings-bundled authorizations are confounded).

Pre-registered rule (B1.0): signal when the 8-K is accepted; entry at the open of day 2 after the announcement session (so the announcement gap is excluded), exit at the close of day 12; stop on the close ≤ entry × 0.93. Max 1 concurrent lot. Shadow only until ≥ 150 events are logged.

Risks: parsing errors; authorizations are options not obligations; announced during sell-offs; confounding with earnings and asset sales.

### 3.6 H1 — 52-week-high proximity (rank 6)

Evidence
- George & Hwang 2004, J. Finance: nearness to the 52-week high predicts returns and explains a large part of momentum. https://doi.org/10.1111/j.1540-6261.2004.00695.x [P]
- Later: proximity delivers performance comparable to 12-1 momentum and combining the two improves risk-adjusted results. https://www.informedmomentum.com/wp-content/uploads/2026/04/IMC-Buy-High-Sell-Higher-Evaluating-the-52-week-high-signal-1.pdf [B]; stocks near highs are 45% of momentum holdings but 70% of its returns. https://www.sciencedirect.com/science/article/abs/pii/S1544612324012455 [P]
- Against: Quanterlab "Paper to Portfolio" 2006–2025 walks with the paper's 6-month hold: median annual edge +1.96 points since 2010 but compounded 0.9 to 2.6 points a year behind the equal-weight index in 5 of 6 runs; the proximity score is capped at 1, so about 50 names sit within 1% of the cutoff (tie density), and after a crash the names near highs lag the rebound. https://quanterlab.com/research/the-number-on-every-brokerage-screen-mostly-tells-you-where-the-market-is [B]. Backtested Strategies, Russell 3000 long-short, 2021–2025 free window: CAGR 1.9%, Sharpe 0.3, 1,665 trades a year. https://www.backtestedstrategies.com/strategies/52-week-high-momentum-backtest/ [B]

Use: a covariate, not a rule. Compute ratio52 = close / max(high, trailing 252 sessions) and log it with every signal from every sleeve. Pre-registered question: does P(top tercile of ratio52) improve the net excess return of R1 (probably the opposite: reversal wants a pullback inside an uptrend, so test ratio52 in [0.80, 0.95] vs > 0.95) or I1? One tercile split each, no grid.

### 3.7 D1 — Revenue-trend and EPS-trend drift (rank 7, the current paper nominees)

Evidence
- Jegadeesh & Livnat 2006: revenue surprises carry information beyond earnings surprises and predict subsequent returns. https://www.sciencedirect.com/science/article/abs/pii/S0165410106000061 · https://papers.ssrn.com/sol3/papers.cfm?abstract_id=903767 [P]
- Chan-Jegadeesh-Lakonishok 1996: price momentum and earnings momentum both predict 6–12-month returns. https://doi.org/10.1111/j.1540-6261.1996.tb05222.x [P]
- Counter-evidence is stronger for large caps: Martineau (above): no PEAD in large stocks since 2006. Brandt-Kishore-Santa-Clara-Venkatachalam, "Earnings Announcements are Full of Surprises", argue the announcement return itself is the informative surprise and the drift is a price-based phenomenon. https://papers.ssrn.com/sol3/papers.cfm?abstract_id=909563 [P]
- Our train-only numbers (+1.04% revenue-trend, +0.87% EPS-trend) are in the very period (2019–mid-2025) where the earlier bundle also looked good (+3.2%) before fading, which is a reason to discount them.

Spec for the null check: keep the nominee paper tracks running unchanged; add a "dumb" control with the same dates: a random S&P 500 name with the same earnings-release timing. If the nominee paper P&L beats the random-name control by less than 0.3% per trade after 100 events, retire it. No parameter changes allowed (the nominees were fit on train only).

### 3.8 T1 — Turn-of-month (rank 8)

Evidence
- Documented across 30 countries 1994–2023: 10 bp mean return at the turn of the month vs 0 bp on other days, strongest at the semi-year close. https://www.sciencedirect.com/science/article/abs/pii/S1042443126000259 [P]
- US 2006–2026 SPY walks: the payday is still there and the strongest day is the fourth-to-last trading day, not the famous last-day-plus-three; the famous four-day rule earns about what holding a fifth of the money in SPY would; holding SPY beat every rule. https://quanterlab.com/research/in-search-of-the-market-s-payday [B]
- Other recent: https://kruegeralgorithms.com/en/research/month-end-effect · https://algoedgeinsights.beehiiv.com/p/the-turn-of-the-month-effect-is-real-i-tested-it-on-26-years-of-spy-to-prove-it [B]

Use: only as a logged categorical variable (is_tom = entry within the last 5 trading days of the month or the first 3 of the next). Test once on pooled R1+I1 events: does mean excess return differ by is_tom? If not, drop. It is a market-level effect worth ~10 bp/day on the index, and in a long-only book it is mostly beta, so it cannot be an alpha source by itself.

---

## 4. Considered and rejected (do not spend test budget here)

| Idea | Why it is out | Source |
|---|---|---|
| Pre-FOMC drift | Effectively disappeared after 2015; also only 8 meetings a year. | https://www.sciencedirect.com/science/article/pii/S1544612320315956 |
| S&P 500 addition / deletion trades | Effect fell to 0.8% (additions) and −0.6% (deletions) in the 2010s; vendor event study 2000–2025 finds additions underperform by 0.86% at T+5 (t=−3.63), i.e. reversed. Long-side edge is gone; only a short-side reversal idea remains and we are long-only. | https://causalclaims.trfetzer.com/paper/w30748.html · https://blog.tradingstudio.finance/sp500-additions-event-study/ [B] |
| Accruals / earnings quality as an alpha sleeve | Demise documented (Green-Hand-Soliman); vendor review shows it faded after publication. Keep gross profitability only as a screen (inside R1). | https://papers.ssrn.com/sol3/papers.cfm?abstract_id=1501020 · https://www.noaxcapital.com/research/accrual-anomaly-after-publication |
| 13F crowding / copying 13F portfolios | 45-day filing lag eats the swing horizon; vendor study of each manager's largest position finds +0.5%/yr, t=0.3 (no signal); crowding-return links are mixed and monthly-to-quarterly. Possibly useful later as a risk flag (avoid names with record holder additions), not as a buy signal. | https://dashboard-production-1086.up.railway.app/research/13f-signals [B] · https://www.sciencedirect.com/science/article/pii/S0378426625001992 · Cohen-Polk-Silli "Best Ideas" https://personal.lse.ac.uk/polk/research/bestideas.pdf [P] |
| Single-quarter earnings-surprise drift (SUE/EAR) as a new rule | Priced on announcement day for large caps (Martineau). Already tested negatively on our holdout. | see section 1 |
| Overnight-drift (buy close, sell open) | Return is real at index level (Knuteson) but needs a daily round trip in single stocks: two spreads a day destroy it, and our regular-session-only rule limits order timing. https://arxiv.org/html/2010.01727 | |
| 12-1 monthly momentum as a swing rule | Horizon mismatch (monthly rebalancing, 6–12 month hold) and crash risk; sector gate S1 captures what is usable. | https://alphaarchitect.com/value-momentum-everywhere/ |

---

## 5. Pre-registration plan that respects the spent holdout

### 5.1 What is contaminated and what is clean

- Spent (do not use to select, tune or confirm anything new): the S&P 500 current-constituent universe, 2019 to now, for all earnings-related variables, including the 2025-07+ holdout. We have looked at that panel many times. Treat any new rule's result on the same panel as exploratory only.
- Clean (we have not run any strategy test on it): (a) S&P 500 history before 2019, (b) S&P 400 mid-caps in 2019–now, (c) S&P 600 small caps, if wanted later, (d) all data after the day each spec is frozen (forward).
- Contamination register: add a file /workspace/desk-design/prereg/LOOKS.md that logs every time anyone computes a statistic on a clean set, with the date and the spec id. A clean set can be looked at once per frozen spec; a second look is logged as a spent look and the set is downgraded.

### 5.2 Three-stage pipeline (each stage has a pass/fail bar written before running)

| Stage | Data | Purpose | Rule on what you may change |
|---|---|---|---|
| A. Development | S&P 500 names, 2010-01 to 2018-12 (pre-2019, untouched by earlier work) | Debug code, check the signal fires as intended, choose between the pre-registered arms | At most 6 configurations per spec (the arms already written in section 3). No new filters after looking at results. |
| B. Confirmation (one shot) | S&P 400 constituents, 2019-01 to 2026-12-14 (never used), cost 15 bp/side | Test the frozen spec once. This is the main gate: "does it work now, in names we have not mined?" | No changes. Run once. If it fails, the spec is retired or goes back to stage A as a new version with a new id and a spent-look entry. |
| C. Forward paper | Live signals on S&P 500 + 400, from the freeze date | Check implementation (timing, fills, data availability), catch regime change, give a fresh sample | Log every qualifying signal, not only the ones the 8-lot book could take, so n grows fast. |

Why not forward alone: with a 6% standard deviation of single-trade excess return, detecting a true +0.5% mean at t ≥ 3 with 80% power needs about (3.0 + 0.84)² × 6² / 0.5² ≈ 2,100 trades; +0.3% needs about 5,900 trades. The book makes ~300 trades a year. Even logging every signal for R1 (about 25 per week, but correlated within a week, so the effective n is closer to the number of weeks), a +0.3% weekly edge with ~1.5% weekly standard error per portfolio needs roughly (3.84 × 1.5 / 0.3)² ≈ 370 weeks. Forward paper therefore can reject large failures quickly (a 4 sigma miss in a few months) but cannot certify small edges. The S&P 400 confirmation set (about 7.9 years, ~410 weeks and several thousand trades) is the only affordable place to get real statistical power.

Survivorship caveat: current-constituent lists for S&P 400 and pre-2019 S&P 500 exclude stocks that were later removed or delisted. For reversal this flatters results. Mitigations: (1) compare with the equal-weight same-universe return over the same window, which has the same bias, so only the excess is credited; (2) for stage A use the S&P 500 change history (additions and deletions are on Wikipedia's S&P 500 page) to rebuild point-in-time membership as far as free data allow; (3) treat the forward stage as the survivorship-free check; (4) haircut the stage-B mean by 25 bp per trade for R1 (my estimate) when judging.

### 5.3 Pass criteria (go-live gate)

A spec goes live (real money, or a lot seat in the book) only if ALL hold:
1. Stage B: net mean excess return ≥ 0.30% per trade after 1x cost AND > 0 after 2x cost; t ≥ 3.0 clustered by signal week (Harvey-Liu-Zhu style multiple-testing threshold; Hou-Xue-Zhang use 2.78); the 8 candidates in this document count as 8 tests, so no one-off t ≥ 2 is accepted.
2. Median trade return ≥ 0 and mean after dropping the 2 best trades > 0 (our bundle failed this on the holdout).
3. Positive in at least 2 of 3 sub-periods of the confirmation set (e.g. 2019–2021, 2022–2023, 2024–2026) and not driven by one crash episode (ex-2020 mean > 0).
4. Beats the beta comparator: same-window SPY excess > 0 AND beats equal-weight universe excess.
5. Stage C (forward): after at least 60 logged signals, forward mean excess within 1.5 standard errors of the stage-B estimate, and the mean is not significantly negative. If the forward mean is ≤ 0 after 100 signals, retire.
6. Seats: a new sleeve may use at most 2 of the 8 lots until forward n ≥ 150 and criteria above hold; PLTR excluded; earnings-hold seats unchanged.

Kill rules are symmetrical and also pre-registered: retire a live sleeve if its trailing 60-trade mean excess is below −0.5% or if drawdown exceeds 8% of NAV attributable to the sleeve.

### 5.4 Pre-registration file (one JSON per spec, committed to git before any stage-B run)

~~~
/workspace/desk-design/prereg/R1.0.json  (same for I1.0, S1.0, P1.0, B1.0, H1.0, D1.0, T1.0)
{
  "spec_id": "R1.0",
  "frozen_at": "<ISO timestamp>",
  "git_commit_of_code": "<sha>",
  "universe": "...", "excluded": ["PLTR"],
  "signal_definition": "<exact formulas, as in section 3>",
  "entry": "next open", "exit": "...", "stops": "...",
  "cost_bp_per_side": {"sp500": 8, "sp400": 15},
  "datasets": {"dev": "SP500 2010-01..2018-12", "confirm": "SP400 2019-01..2026-12-14", "forward_start": "2026-12-21"},
  "primary_hypothesis": "...",
  "pass_criteria": [ ... section 5.3 ... ],
  "arms_allowed": ["...", "..."],
  "n_tests_in_family": 8,
  "sha256_of_this_file_in_ledger": true
}
~~~
Also write the sha256 of each frozen file to the Supabase ledger table that holds the other rule records, so a later edit is detectable.

### 5.5 Build order (all free data, nothing needs approval)

1. Data layer in /workspace/desk-design/data: Yahoo daily cache for universe + 11 sector ETFs + SPY (back to 2009); EDGAR submissions cache (sic, 8-K items, acceptanceDateTime); insider bulk zips 2009Q1–now parsed into one parquet/CSV; XBRL companyconcept for EPS diluted, Revenues, GrossProfit, Assets for the universe. Respect the 10 requests/second SEC limit with a declared User-Agent.
2. Reference check: reproduce one published factor (e.g. short-term reversal or 52-week-high from Chen-Zimmermann's code/data) on our data to make sure the pipeline is unbiased before testing anything new.
3. Stage A for R1 and I1 first (highest prior, most events), then P1; S1 only as a conditional test on their outputs.
4. Freeze, commit, run stage B once per spec; write results to the ledger as shadow artifacts regardless of outcome.
5. Start stage C logging on 2026-12-21 for every spec whose code is ready (log-only, no capital). Weekly report: n, mean excess, running t, whether any kill rule is hit.
6. Keep D1 nominees running unchanged as the null control.

---

## 6. What I verified live from the box today (2026-12-14)

- Yahoo chart endpoint returns JSON for MCO (price, 52-week high/low in meta; daily series with range=10y&interval=1d).
- SEC submissions JSON (https://data.sec.gov/submissions/CIK0000789019.json) returned data with the declared User-Agent.
- SEC XBRL frames endpoint returned data (https://data.sec.gov/api/xbrl/frames/us-gaap/Revenues/USD/CY2024Q3.json). Companyconcept and companyfacts are documented on https://www.sec.gov/search-filings/edgar-application-programming-interfaces (period formats CY####, CY####Q#, CY####Q#I; instantaneous items use the I suffix).
- SEC Insider Transactions bulk file 2024q3_form345.zip downloaded and unpacked; the column names quoted in section 3.2 are copied from the actual file headers.
- SEC daily-index directory listing reachable.
- Not checked: Robinhood historical endpoint limits, Nasdaq earnings-calendar API, S&P 400 constituent list source, EDGAR full-text-search API for 8-K buyback text.

## 7. Source reliability notes

- Several [B] sources are vendor or newsletter studies published in 2026 with their own methodology notes; two of them (Form4API, Avant Insider) published corrections after first release. I used them for effect-size ballparks and for the sign of the evidence, never as proof.
- Peer-reviewed pages I could not open from the box (doi.org returned 403 or timed out): Cohen-Malloy-Pomorski, Jensen-Kelly-Pedersen main text, some ScienceDirect pages. Numbers for those are from the abstracts or quotations on the pages cited next to them.
- The turn-of-month, 52-week-high and 13F items rest mostly on [B] sources for post-2015 evidence.
