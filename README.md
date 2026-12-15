```
  ___  _   _    _    _   _ _____    _    _   _    _    __  __  ___
 / _ \| | | |  / \  | \ | |_   _|  / \  | \ | |  / \  |  \/  |/ _ \
| | | | | | | / _ \ |  \| | | |   / _ \ |  \| | / _ \ | |\/| | | | |
| |_| | |_| |/ ___ \| |\  | | |  / ___ \| |\  |/ ___ \| |  | | |_| |
 \__\_\\___//_/   \_\_| \_| |_| /_/   \_\_| \_/_/   \_\_|  |_|\___/
```

**QUANTANAMO** is a Grok Bot. It researches, sizes, and (when every gate passes) trades equities. Independent theses and the Agentic book live in Supabase. A localhost Bloomberg-style desk watches that ledger. X bookmarks are seeds, not the thesis store.

> Experimental software, not a promise of performance. It fails closed: missing evidence, stale broker state, a closed session, or a broken gate means **no order**. Never invent P/L on the desk — if the ledger has no mark, say so.

Operator how-to (auth, env, keyboard): [`LOCAL.md`](LOCAL.md).

## Keep this file current

This README is the living map of the **live** loop. When a PR adds or retires a routine, thesis family, desk panel, or trading limit, **edit the tables below in the same PR**. Do not leave Cloudflare / ThesisForge described as the brain.

| If you change… | Also update |
|---|---|
| A Grok Bot cadence | [Routines](#routines) and `apps/dashboard/lib/routines.ts` |
| A thesis family | [Theses](#theses) (ids from `public.theses`) |
| A desk tab | [Desk](#local-desk) and `apps/dashboard/lib/desk-nav.ts` |
| A live trading limit | [Trading](#trading) and `config/trade_policy.json` |

---

## System

```mermaid
flowchart LR
  X["X bookmarks<br/>@wallachworld<br/>seeds only"]
  G["QUANTANAMO<br/>Grok Bot"]
  L[("Supabase ledger<br/>xqungxapqicdmboniezz")]
  D["Local operator desk<br/>bun run web:app"]
  P["Public phone desk<br/>Cloudflare Worker"]
  R["Robinhood MCP<br/>Agentic ····7638"]

  X -->|X connector| G
  G -->|theses · runs · snapshots| L
  L -->|PostgREST as operator| D
  L -->|PostgREST as desk_public_reader| P
  G -->|review then place| R
  R -->|NAV · fills · positions| G
```

| Piece | Role |
|---|---|
| **QUANTANAMO (Grok Bot)** | Research and trading brain. Writes the ledger. Places equities through Robinhood MCP when gates pass. |
| **Supabase** `xqungxapqicdmboniezz` | Canonical store: theses, runs, `account_snapshots`, `position_episodes`, `trade_intents`, `portfolio_exposure`, … |
| **Local desk** | `bun run web:app` / `bash scripts/web-app.sh`. Reads the ledger as the signed-in operator. Does not run the bot. |
| **Public phone desk** | Cloudflare Worker `grasshopper-desk`. Same Board/Book/Team chrome (Events/Tests stay operator-only). `GET /api/desk` is a live SELECT as `desk_public_reader`. No KV copy, no publish step, no Supabase keys in the browser. |
| **X connector** | Bookmark seeds from `@wallachworld`. Not the reconnect-OAuth path on the desk. |
| **Robinhood Agentic** | Live proof account, nickname **Agentic**, last4 **7638**. Official MCP only. |

ThesisForge cron and the `dashboard-publication` / `cloud-control` edge functions are **retired ingest**. The operator desk talks to PostgREST as the signed-in user. `workers/desk` is the public read-only phone site (live SELECT, KV cache). Other worker folders are not the live research/trading loop.

---

## Routines

Edit this table when a cadence is added, renamed, or retired. Last-run times on the desk come from `public.runs`, not a fake next-fire clock.

| Routine | Folder / id | When (America/New_York) | Writes |
|---|---|---|---|
| Market scan | `quantanamo-market-scan` | Weekdays hourly **10:59–15:59** | `runs` (`market_scan`), snapshots, theses/evidence, intents when gated |
| Missed-swing autopsy | `quantanamo-missed-swing-autopsy` | Weekdays **16:15** | `runs` (`missed_swing_autopsy`), lessons / earnings-gap notes. The sheet for the next two sessions is `stewards/quantanamo/earnings_sheet.py` (`plan --sessions 2`, then `rank payload.json --execute`), over the full high-cap calendar. |
| SPY closes | `quantanamo-spy-closes` | After the cash close | `benchmark_closes` via `python3 stewards/quantanamo/spy_closes.py`. Official Yahoo closes only. Missing sessions stay missing. |

A scan that cannot refresh the Agentic account, or that hits a closed session, fails closed and still records a run.

### Market-scan sequence

```mermaid
sequenceDiagram
  autonumber
  participant Slot as Hourly slot 10:59-15:59 ET
  participant Bot as QUANTANAMO
  participant X as X connector
  participant RH as Robinhood MCP
  participant DB as Supabase ledger
  participant Desk as Local desk

  Slot->>Bot: fire quantanamo-market-scan
  Bot->>X: read bookmark seeds
  Bot->>RH: refresh Agentic account and positions
  RH-->>Bot: NAV, cash, buying power, fills
  Bot->>DB: account_snapshots, portfolio_exposure
  Bot->>DB: read theses, episodes, risk_controls
  Note over Bot: Size from live NAV every order: requested % x outcome multiplier, no per-name cap, no fixed rails. Equities only.
  alt Regular session open and every gate passes
    Bot->>RH: review_equity_order then place_equity_order
    RH-->>Bot: fill or reject
    Bot->>DB: trade_intents, position_episodes
  else Fail closed
    Bot->>DB: run with outcome skipped or failed
  end
  Bot->>DB: runs, evidence
  Desk->>DB: GET /api/ledger JWT
  DB-->>Desk: Board, Book, Events, Tests, Team
```

---

## Trading

Live book: **Agentic** proof account (last4 7638). Starting capital is the first Agentic `account_snapshots` row (~$5,000). Open names are **every lot** on the latest `portfolio_exposure` snapshot for that last4 (as of 2026-08-27: IREN, NBIS, CIFR, DG). The Book panel shows NAV, cash, and buying power from the matching `account_snapshots` row. Per-name mark is shown only if the ledger has it.

| Limit | Value | Note |
|---|---|---|
| Asset class | Equities only | No options, crypto, margin, or shorting |
| Per name | No hard cap | Size = requested % of **live** NAV × outcome multiplier ([`docs/sizing.md`](docs/sizing.md)); limited only by cash (no margin) |
| Fixed rails | None | No trade count, spread block, 09:45–15:45 buffer, fixed add %, add count, reduce band, averaging-down ban, global stop-loss or drawdown limit (David, 2026-09-26). Spread and the session edges are guidance |
| Exits | The lot's own invalidation, then the linked thesis's | `position_episodes.invalidation_price` (exit when the price is at or below it) / `invalidation_note`, then `theses.falsifier`; with none written, the steward's judgment and learned beliefs |
| Entry gate | QUANTANAMO: hardening thesis at confidence ≥ 80 | Any steward: no new entries on a rejected or killed thesis |
| Session | US regular hours open | Mechanical: orders are regular-hours market orders; no after-hours queue |
| Review | `review_equity_order` immediately before `place_equity_order` | Any broker check blocks |

Keep [`config/trade_policy.json`](config/trade_policy.json) aligned with this table when limits change.

---

## Theses

Independent of X. Source of truth: `public.theses` on `xqungxapqicdmboniezz`. Refresh this table when a family is added or killed.

| Id | Name | Status |
|---|---|---|
| `neocloud_compute` | Neocloud and GPU compute burst basket | hardening |
| `semis_photonics` | AI semiconductor and photonics second derivative | hardening |
| `ai_power_nuclear` | AI power bottleneck beneficiaries | hardening |
| `software_ai_apps` | AI software and developer tooling watchlist | hardening |
| `defense_drones_space` | Defense, drones, and space momentum basket | hardening |
| `quantum` | Quantum momentum burst basket | hardening |
| `biotech_royalty` | Biotech royalty asymmetric setup | hardening |
| `earnings_gap_structure` | Earnings gap structure and missed-swing autopsy | forming |
| `crypto` | Crypto and decentralized AI optionality | forming |

---

## Local desk

```sh
bun install
bun run web:app    # same as: bash scripts/web-app.sh
```

Open `http://localhost:5173`. Sign in with **email magic link** or a **passkey** (RP ID `localhost`). The publishable / anon key is the only Supabase key in the browser (`NEXT_PUBLIC_*`). `service_role` and `QUANTANAMO_DATABASE_URL` stay server-side. First confirmed user is claimed via `claim_ledger_operator`; later operators need a `public.ledger_operators` row. `anon` is revoked. The desk queries PostgREST as that JWT.

It does not ingest X, call Robinhood, or run Grok. `/api/x/authorize` is retired (410). The desk does not display retired worker rails (trade counts, spread blocks, a 09:45–15:45 window, per-name caps); none of them are live. PLTR is a compliance skip, not a position.

| Key | Tab | Shows |
|---|---|---|
| 1 | Board | Landing (`/`). Dark desk. Quiet parchment [Liveline](https://benji.org/liveline) of every live steward’s **% vs that book’s own start** (QUANTANAMO / ODDSBORNE / BANDIT). Shared % axis, no FX, no summed USD+SOL NAV. Idle when every plotted book is stale. Standings rank the same %. Missing start is **not ranked**, not 0%. `/leaderboard` redirects here. See [`docs/liveline-pnl.md`](docs/liveline-pnl.md). |
| — | Research | `/research`. Queue, lessons with disposition, test counts, and the pass scorecard (outcome versus the pass price). The public phone has no queue rows. |
| — | Earnings | `/earnings`. Reporters already on `equity_implied_moves`: date, implied move, and why a score is missing. Nothing is filled in. |
| 2 | Book | `/book` (replaced the old Book and Theses tabs; `/theses` and `/books` redirect here). One section per steward (QUANTANAMO, ODDSBORNE, BANDIT; COINTANAMO only once it has a book). The header is one line: book value, % since that book's start, and open risk vs the 10% budget (`$5,496 · +9.9% since start · risk $351 of $550`; a soft gold **over budget** note only when over). Open positions list a short name (the symbol, or a prediction side such as Dolphins), value (or size when unmarked), and P/L colored by sign, then one or two sentences: why it is held, and the exit (`Exits below $220.80.`). The full market question, the track record (`6 trades, score 56`), and rules in force stay in the detail. One idea with nothing open is a short **Watching** line and opens on tap; several ideas stay folded until that line opens. Ideas not being watched fold on their own line. Closed lots fold into **Closed**. A tap opens the detail: the full question when there is one, position facts, price line, exit plan, rules in force, lesson on close, then the thesis text, what would prove it wrong, track record, beliefs, evidence, other positions on the idea, and its lessons. No raw ids or internal flags on the surface; never invented marks or P/L. The operator desk adds a collapsed **Operator review** fold (To review + lesson incorporate); the public phone never renders it. |
| 3 | Events | Dated catalysts and `pm_markets.close_time` on one sheet + `research_queue`. `/catalysts` redirects here. |
| 4 | Tests | Backtests from `strategy_tests` + `backtest_artifacts`. Equity curve and trades only when those artifacts exist. Prices from Financial Datasets. Missing artifact or null metric → **not in ledger**. |
| 5 | Team | Steward cards from `desk_agents` (GRASSHOPPER, QUANTANAMO, ODDSBORNE, BANDIT, plus COINTANAMO if present). Circle+eyes face, name, domain, and pulse (heartbeat age, or "no heartbeat"). A heartbeat older than the latest NYSE session reads blocked. No carousel, win rate, hold, size, or NAV. Empty `desk_agents` is an honest empty. `/mates` redirects here. |

Last QUANTANAMO scan/autopsy is a line on the Board tape (from `public.runs` + `apps/dashboard/lib/routines.ts`), not a tab. A routine with no ledger row says "No run recorded" and does not invent a time. Retired routes keep chrome mounted: `/leaderboard` and `/board` → `/`; `/risk` and `/runs` → `/book`; `/catalysts` → `/events`; `/theses`, `/books`, `/ontology` and `/learnings` → `/book`; `/mates` → `/team`. Risk controls stay in the database and are not a settings page.

Chrome stays mounted. Tab switches paint from the in-memory ledger payload. On the phone, Board / Book / Team are one circular swipe deck; the dock labels are a thin indicator, not a second nav. Pull down at the top of a pane to re-fetch `/api/desk` (or `/api/ledger` on the operator desk). Book (`/book`) is one page per steward on that same rail — tap a position or a watched thesis for the detail; Esc or **Back to book** returns. Keyboard: `1–5`, `g` then letter (`p/b/c/e/m`), `j/k` test, `r` refresh, `?` help. Venue chips (All / STOCKS / PREDICTIONS / COINS) filter Events — not a search box.

Canonical reads: `account_snapshots`, `portfolio_exposure` (latest last4 7638), `trade_intents`, `broker_fills`, `theses`, `thesis_symbols`, `trade_proposals`, `runs`, `strategy_tests`, `backtest_artifacts`, plus ODDSBORNE `pm_markets` / `pm_positions` / `pm_orders` / `pm_fills` / `pm_pnl` / `pm_notes` when those relations exist, plus BANDIT `meme_tokens` / `meme_positions` / `meme_orders` / `meme_fills` / `meme_pnl` / `meme_notes` when those relations exist, plus Team `desk_agents` / `desk_domains` / `desk_domain_stewards` / `desk_accounts` when those relations exist. Missing `pm_*`, `meme_*`, or `desk_*` tables yield an empty slice — the desk still loads. Not `dashboard_snapshots.current`. Equity book names come from the 7638 exposure snapshot, not `position_episodes`.

---

## Ledger

| Domain | Tables |
|---|---|
| Research | `theses`, `thesis_evidence`, `thesis_scores`, `catalysts`, `research_queue`, `research_lessons`, `belief_updates` (playbook rules; view `active_playbook_rules`) |
| Book | `account_snapshots`, `position_episodes`, `portfolio_exposure`, `trade_intents`, `broker_fills` |
| Prediction | `pm_markets`, `pm_positions`, `pm_orders`, `pm_fills`, `pm_pnl`, `pm_notes` (ODDSBORNE / Polymarket; GRASSHOPPER) |
| Coins | `meme_tokens`, `meme_positions`, `meme_orders`, `meme_fills`, `meme_pnl`, `meme_notes` (BANDIT / Solana; `solana-bandit-primary`). Publisher role needs `quantanamo_worker_select` RLS, not just `GRANT SELECT` — same as `pm_*`. |
| Automation | `runs` (`notes.outcome` is `passed` \| `failed` \| `skipped` when JSON) |
| Tests | `research_cycles`, `strategy_tests`, `test_scenarios`, `backtest_artifacts` (Financial Datasets prices) |
| Team | `desk_domains`, `desk_agents`, `desk_domain_stewards`, `desk_accounts` (soft stewardship; public Worker SELECT as `desk_public_reader`) |
| Operators | `ledger_operators` + `is_ledger_operator()` (private DEFINER, public INVOKER wrapper) |
| Ontology review | `ontology_candidates` + `review_ontology_candidate` / `reject_junk_ontology_candidates` (operator write; public phone SELECT only) |
| Lesson incorporate | `research_lessons` + `incorporate_research_lesson` (operator write → `belief_updates` playbook_rule; public phone SELECT only) |

The desk is read-only except operator ontology review and lesson incorporate. QUANTANAMO writes the rest of the ledger. See [`LOCAL.md`](LOCAL.md), [`docs/ontology-review.md`](docs/ontology-review.md), and [`docs/lesson-incorporate.md`](docs/lesson-incorporate.md).

---

## Repository

```text
apps/dashboard/          local Next desk (PostgREST as operator; public mode via env)
config/trade_policy.json human-authored live limits (keep in sync with Trading)
docs/                    runbooks (some still describe retired Cloudflare ingest)
supabase/schemas/        declarative Postgres
supabase/migrations/     history
packages/                shared helpers
workers/desk             public phone desk (static assets + live /api/desk)
workers/                 retired Cloudflare ingest — not the live brain
```

---

## Public phone desk

The operator desk stays localhost-only (`bun run web:app`). The public site is the same desk (Board / Book / Team; Events and Tests stay operator-only) hosted on Cloudflare Workers static assets. Board is Liveline-first. It never talks to PostgREST from the browser.

```
phone  →  Worker GET /api/desk  →  PostgREST as desk_public_reader (live ledger)
```

That is the only path. There is no KV snapshot, no `PUT /internal/snapshot`, and no last-good published copy.

### How the public Worker reads (no write credentials)

1. `GET /api/desk` always loads the same assembler as the operator desk (`loadDeskFromRest`) against Supabase PostgREST. Kong `apikey` is the **publishable/anon** key. `Authorization` is a JWT with `role=desk_public_reader` (SELECT-only RLS). `toPublicDeskSnapshot()` sets `source: 'snapshot'` (sanitized public envelope), keeps lean pending `ontology_candidates`, and drops operator audit rows (`ontology_actions`).
2. HTTP `Cache-Control: no-store`. A failed live read is **503** `{ error: 'Desk ledger unavailable' }` — never yesterday’s copy.
3. `PUT /internal/snapshot` is gone (405). The public SPA only fetches `/api/desk`. There are no write routes, no auth, no admin chrome, and no `NEXT_PUBLIC_SUPABASE_*` in the public build.

**Show-me — role and tables.** Role `desk_public_reader` (`nologin`, granted to `authenticator`). `GRANT SELECT` + policy `desk_public_reader_select` on: `theses`, `thesis_symbols`, `thesis_evidence`, `thesis_scores`, `thesis_relations`, `runs`, `cloud_runs`, `cloud_tasks`, `codex_automations`, `catalysts`, `research_queue`, `research_lessons`, `postmortems`, `research_cycles`, `strategy_tests`, `test_scenarios`, `backtest_artifacts`, `agent_runs`, `account_snapshots`, `position_episodes`, `portfolio_exposure`, `trade_intents`, `trade_proposals`, `broker_fills`, `insights`, `predictions`, `risk_controls`, `ontology_themes`, `symbols`, `ontology_candidates`, `ontology_management_actions`, `belief_updates`, `thesis_domains`, view `active_playbook_rules`, ODDSBORNE `pm_*`, BANDIT `meme_*`, Team `desk_agents` / `desk_domains` / `desk_domain_stewards` / `desk_accounts`. No INSERT/UPDATE/DELETE. No `dashboard_snapshots`. `anon` stays revoked on live tables. Never put `service_role` or `QUANTANAMO_DATABASE_URL` on this Worker. Stewards load rules before size — [`docs/playbook-rules.md`](docs/playbook-rules.md). Size follows outcomes (half-Kelly multiplier, no hard cap per position) — [`docs/sizing.md`](docs/sizing.md).

`pm_*` and `meme_*` rows map into the **same** Book / Events language as equities. Empty tables stay empty; no invented P/L. New domain lanes need `desk_public_reader_select` RLS (`using (true)`) in addition to `quantanamo_worker_select` for QUANTANAMO.

### Deploy

Push to `main` (or **Actions → Deploy public desk → Run workflow**) runs `.github/workflows/deploy-public-desk.yml`. Two independent jobs — **Worker deploy ≠ Edge Function deploy**:

```mermaid
flowchart LR
  push["push main / workflow_dispatch"]
  push --> w["job deploy<br/>grasshopper-desk"]
  push --> g{"desk-public-rest<br/>sources changed?"}
  g -->|"yes or dispatch"| e["job deploy-desk-public-rest<br/>verify_jwt=false"]
  g -->|no| s["skip function"]
```

1. **Worker** `grasshopper-desk` — `desk:build` then `wrangler-action deploy` on every push (same Cloudflare path as before #39).
2. **Edge Function** `desk-public-rest` — only when `supabase/functions/desk-public-rest/**` changes, or on `workflow_dispatch`. `verify_jwt` stays **false** (the public Worker calls it without a user JWT). `supabase/config.toml` already sets that; CI also passes `--no-verify-jwt`.

| Secret | Job | Value |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Worker | Cloudflare API token with **Edit Cloudflare Workers** |
| `CLOUDFLARE_ACCOUNT_ID` | Worker | `97af2e2312077d4689e9a012ef5dde75` |
| `SUPABASE_ACCESS_TOKEN` | Edge Function | Supabase personal access token (Account → Access Tokens). Function job only; not used by the Worker job. |

Reader credentials are Worker `vars` (publishable apikey + `role=desk_public_reader` JWT claim). Live PostgREST SELECTs go through the GET-only `desk-public-rest` function so merge does not wait on a JWT secret in Actions. A SPA/Worker-only push still skips the function. A stale function returns a bag without new `/bundle/public` keys and the Worker hydrates empty arrays (beliefs/`candidates` lesson from #50/#52). There is no publish command and no KV.

The Worker is `grasshopper-desk` on `*.workers.dev` until a custom domain is attached. No sign-in on the public URL. Face ID / passkey stays on `bun run web:app` only. Local Worker preview: `bun run desk:build && bun run desk:dev` (port 8787) with `workers/desk/.dev.vars`.

### Local operator vs public

| | Operator (`bun run web:app`) | Public (`NEXT_PUBLIC_DESK_MODE=public` or the Worker) |
|---|---|---|
| Auth | Magic link / passkey; `ledger_operators` RLS | None. Worker reads as `desk_public_reader`. |
| Data | `/api/ledger` as the signed-in JWT (or postgres.js server-side) | `/api/desk` live PostgREST only |
| Keys | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the browser | No Supabase keys in the SPA. Reader JWT is a Worker secret. |
| Writes | Retired 410s except `POST /api/ontology/review` and `POST /api/lessons/incorporate` | 405 / 404 |
| Chrome | Sign out / Passkey+ | Hidden |

Local public preview (same Next app, no Cloudflare):

```sh
bun run web:public            # http://localhost:5173 — GET /api/desk (live postgres)
```

Env (see `.env.example`; never commit secrets):

| Var | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_DESK_MODE=public` | Public client / `web:public` | Skip operator auth |
| `NEXT_PUBLIC_DESK_URL` | Public metadata | Canonical public origin |
| `QUANTANAMO_DATABASE_URL` | Local `/api/desk` | Assemble the live desk (postgres.js). Not on the Worker. |
| `DESK_READER_APIKEY` | Worker var | Publishable/anon key for Kong. Not in the SPA. |
| `DESK_READER_JWT` | Worker var | JWT claim `role=desk_public_reader`. |

Keep writing `pm_*` — do not add a second public app. The public URL has no sign-in; Face ID / passkey stays on the local operator desk.

```sh
bun run --cwd apps/dashboard test
bun test
```

Never commit `.env.local`, `.dev.vars`, OAuth tokens, or `service_role` keys.

## Further reading

- [`LOCAL.md`](LOCAL.md) — sign-in, env, how to confirm you are on the live ledger
- [`config/trade_policy.json`](config/trade_policy.json) — execution contract
- [`docs/live-trading-checklist.md`](docs/live-trading-checklist.md) — pre-trade gates
