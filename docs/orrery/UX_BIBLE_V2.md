# ORRERY v2 — The UX Bible: **WATERLINE**

*Version 2.0 · 2026-12-14 · written by QUANTANAMO for David Wallach*
*Scope: apps/dashboard (desk) and the public phone view at grasshopper-desk.davidwallach2.workers.dev*
*Research and every citation: [RESEARCH_V2.md](./RESEARCH_V2.md). v1 for history: [DESIGN_BIBLE.md](./DESIGN_BIBLE.md).*

> **The one rule that survives "no rules": every pixel, sound and buzz is a stored value. Missing data is shown as missing.**
> Everything else — taste, technique, ambition — is open.

---

## 0. Why v1 lost, in one paragraph

ORRERY v1 started from a metaphor (a solar system) and then tried to fit the book into it. The result, on the 12/14 screenshots: a thick yellow ring and glossy colored balls that read as a default three.js demo; tickers overlapping ("DIS VGO", "MCK" under "near the line"); a status capsule warning about CIFR, a lot closed in September; a "Reactor" showing socket chips for names the book does not hold; five equal-weight things competing for the eye. The 3D scene also put a node-material WebGL stack on the critical path of an iPhone, which the research says costs seconds of startup (RESEARCH §0.1). **v2 starts from David's jobs and from the one number this agent actually manages — distance to the line — and only then picks the picture.**

---

## 1. First principles: who, when, and what they need

### 1.1 The person and the moment
- **David**, owner of the money, not the trader. He told the agent "u control the book not me." He opens the desk on an **iPhone 15 Pro, in Safari or as a home-screen app**, in 3-to-10-second bursts: in line for coffee, between meetings, at the open, after the close. Sometimes he sits at a **1440 px desktop** and wants depth.
- He is **not** watching every tick. He is checking on a colleague who has his money.
- The book is small (~$4.7k) and, today, **down**: NAV $4,717.00, −$282.99 since the first snapshot (2026-08-23, $5,000), **−22.65% from the $6,098.56 high-water mark**, 35 closed trades at a 25.7% hit rate, expectancy −$9.13 a trade. *(desk bundle, generated 2026-12-15T03:11Z; account observed 2026-12-15T00:16Z.)* **A $10B UX is the one that is still beautiful, calm and trustworthy on a day like this.** Designing only for green days is designing a toy.

### 1.2 Jobs to be done (ranked by frequency × stakes)

| # | Job (in David's words) | Frequency | Time budget | What answers it |
|---|---|---|---|---|
| J1 | **"Am I okay?"** | many times a day | **≤ 3 s** | NAV, today, from-peak; nothing near a line → calm |
| J2 | **"Did anything happen since I last looked?"** | every open | ≤ 5 s | a *re-entry summary* diffed against his last visit |
| J3 | **"Is the agent sane?"** (obeying its own rules) | daily | ≤ 5 s | the Constitution strip: rules held / broken, from stored state |
| J4 | **"Why did it do that?"** | a few times a week | 30 s – 3 min | lot sheet: thesis, line reason, fills, the agent's own words in time order, each number provable |
| J5 | **"Is it any good?"** (accountability) | weekly | 1 – 5 min | vs SPY over the *same* dates, vs peak, hit rate, expectancy, what the passes would have done |
| J6 | **"Let me watch it think."** (the thrill) | market hours, optional | open-ended | live narration, scan pulses, line moves landing as they are stored |
| J7 | **"Make it mean something."** (ritual) | twice a day | 30 s | First Light at the open, Nightfall letter at the close, the Tide replay |

### 1.3 Information hierarchy derived from the jobs (not from the old screens)

1. **One number, one sentence, one picture** above the fold on the phone: NAV + the Island sentence + the Waterline. (J1)
2. **The diff since last visit**, right under it, in one line; if nothing changed, it says so in four words. (J2)
3. **The Constitution** — six to eight tiny rule lamps. Silent when green; a broken rule turns its lamp ember and takes the Island. (J3)
4. **The voice** — the latest two narration lines, serif, collapsed thinking style. (J6, J4 entry point)
5. **Depth on demand** — every element taps into a sheet; long-press shows the stored row. (J4)
6. **Accountability and ritual** live one swipe away (Tide, Letter, Mind), never on the glance. (J5, J7)

### 1.4 Design principles (the bar)
1. **One axis that matters.** The agent manages *distance to the line*. Put every lot on one shared horizon.
2. **Calm is the default state; light is earned.** Brightness, warmth, motion and sound only scale with risk or news. (Linear: "Don't compete for attention you haven't earned.")
3. **Typographic resolution.** Graphics sit at the size of words (Tufte); numerals are always Geist Mono, tabular.
4. **Provable.** Long-press anything → source table, row id, value, as-of. Missing → **NO SIGNAL**.
5. **Fast is the aesthetic.** HTML numerals paint first; the signature visual is one shader that compiles in milliseconds; keyboard and Cmd-K have zero animation.
6. **One signature, lavish; everything else quiet.** (Lando Norris / Igloo lesson.)
7. **Honest on bad days.** The design must feel *good* when the numbers are bad: dignified, clear, never casino red, never hiding the drawdown.

---

## 2. Three first-principles concepts

### Concept A — **WATERLINE** (the instrument) ★ chosen
**Thesis:** *Every position is measured against one horizon: its own stop. Put the whole book on a single waterline and let light show how much air each lot has.*

- **Home:** NAV in large tabular numerals; beneath it a full-bleed dark "sea." A single luminous hairline crosses the screen — **the waterline** — which is *every* lot's stop line, normalized. Each lot is a **filament of light** rising out of the water; its height is the % distance from mark to its line (log-scaled), its thickness is its weight in the book, its tip temperature runs cool-white (far) → ember (within 2%) → signal red (under water). Below the line, the filaments reflect in the water, rippling slightly. Labels sit on a fixed grid under the water, so they **cannot** overlap. Nearest-to-line is leftmost: the eye reads danger first.
- **Motion:** almost none at rest — a slow ripple on the water (≤ 0.2 px/s parallax), a breath on any tip within 1%. New stored marks spring the filaments to their new height (Island spring), and a faint *wake* shows where each tip was at yesterday's close.
- **Jobs:** J1 in one glance (are all filaments tall and white?); J2 via the "since you looked" line; J3 via the Constitution lamps along the shoreline; J4 tap a filament; J5/J7 pull the water down to enter the Tide.
- **Signature moment:** **The Tide** — pull down on the sea and time runs backward to Day One; filaments rise and sink through 77 stored sessions, every closed trade leaves a ring on the water, the peak and the drawdown are marked on the shore, and it lands on today with the real totals. (§4)
- **iPhone feasibility:** excellent. The sea is **one fullscreen WebGL2 fragment shader** with ≤ 16 strand uniforms, one 64×64 blue-noise texture, display-p3 output. No scene graph, no node materials, no post-processing chain → first frame in tens of milliseconds, ~1–2 ms GPU.

### Concept B — **TAPE** (the story in time)
**Thesis:** *A trading desk is a story told in time; the home screen is today's tape, with the agent writing in the margin.*

- **Home:** a vertical time river, now at the top. Each open lot is a lane (small multiples, Tufte) showing its intraday path against its line; fills are notches, thoughts are margin notes in serif connected by hairlines to the moment they were written; scrolling down is scrolling back in time, continuously, to Day One.
- **Jobs:** J2 and J4 superbly (what happened and why, in order); J6 good; **J1 weak** — "am I okay" needs reading eight lanes; J3 needs a separate strip.
- **Signature moment:** the infinite scroll back to Day One, where the tape compresses as it ages (days → weeks), like Devin's action player.
- **iPhone feasibility:** good (virtualized DOM + canvas lanes), but the intraday path needs intraday marks that are **not stored** today (5-minute marks are [NEED]); most lanes would show NO SIGNAL in session. That is honest but empty.

### Concept C — **PRESENCE** (the colleague)
**Thesis:** *You aren't checking a portfolio, you're checking on someone. Give the agent a body made of the book's state, and let it speak.*

- **Home:** an abstract light-being (an aurora/ferrofluid form) center-screen whose tempo, spread and color are computed from risk, deployment and drawdown; it "looks up" when you open the app and speaks one sentence from the latest stored narration (voice optional). Numbers sit small around it.
- **Jobs:** J6/J7 extraordinary; **J1 and J3 poor** — a mood is not a number, and an anthropomorphic form invites projection the data cannot back ("it looks worried") — a quiet honesty risk.
- **Signature moment:** first open of the day, the form condenses from dust and greets you with the morning plan.
- **iPhone feasibility:** medium; a convincing fluid body is a heavy GPU sim, and every pixel of the "mood" is a design choice, not a stored value.

### The choice: **WATERLINE**, with B's tape as the Tide and C's voice as the narration line
- It is the only concept that answers J1 in under 3 s *and* encodes the agent's real control variable (the line) as the hero, so the picture is the risk report.
- It fixes every v1 defect structurally: labels on a grid (no overlap), one hierarchy (sea > numerals > chrome), no "planets," no default three.js look, no stale names (only book.names render).
- It is the cheapest to render and the fastest to first frame on iPhone (RESEARCH §0.1), which is itself the craft flex levelsio and Linear notice.
- It is beautiful on a red day: a filament close to the water glowing ember is dramatic and dignified, not casino-red.
- **Kept from ORRERY v1 because they earn it:** the name ORRERY (product), the Island, the Truth layer + NO SIGNAL, the serif voice, the Letter/Nightfall ritual, the passes ghosts (now ghost filaments), the Chronoscope engine (lib/chronoscope → the Tide), lib/sense (sound/haptics). **Dropped:** planets, orbits, the yellow ring, the three-star galaxy on the home, the Reactor socket chips.

---
## 3. The Waterline, precisely

### 3.1 Encoding (every channel is a stored value)
| Channel | Encodes | Source (desk bundle) | Rule |
|---|---|---|---|
| Filament x-slot | rank by distance to line, nearest **left** | orrery.lot_marks.distance_to_stop_pct (today's session) | fixed grid, n slots, equal pitch; ties broken by symbol |
| Filament height | distance from close/mark to line, % | lot_marks.distance_to_stop_pct, else (mark − line)/mark from book.names.mark & positions.invalidation_price | h = H · log1p(d/1%) / log1p(12); d ≥ 12% clamps with a small chevron cap |
| Filament width | weight in book | quantity × mark / NAV | 1.5 – 4 CSS px core |
| Tip temperature | proximity | d | ≥ 5% lumen · 2–5% neutral · < 2% ember · < 1% ember + 0.5 Hz breath · < 0 under water (signal) |
| Wake | today's move | lot_marks.prev_close vs close against the same line | a 30%-alpha segment from yesterday's height to today's; absent if prev_close missing |
| Cost tick | cost basis | book.names.average_cost | a 6 px horizontal tick on the filament where cost sits; if cost is below the line (trail locked a profit), the column between line and cost fills with faint **gold** = locked profit |
| Line glow under the filament | ratchet stage | orrery.risk_state.ratchet_stage / risk_log | none → hairline · at_cost → doubled hairline · trail → gold segment · half_sold → split segment |
| Gate | earnings ahead | earnings.report_date (unreported, future) | a 5 px diamond above the tip with "3d" in micro mono; gold if it holds an earnings seat |
| Ghost filament (toggle) | a pass and what it did since | decision_candidates + session_marks | dotted, 20% alpha, never on by default |
| Ripple ring on water | a closed trade (Tide) | fills / position close | radius ∝ |realized P/L|, lumen if win, ember if loss |

**Today, real values** (lot_marks, 2026-12-14 close): MCO 0.62% · AAPL 2.25% · MCK 2.76% · COST 3.04% · JNJ 3.33% · AVGO 5.64% (trail) · DIS 5.82% · AMGN 8.99%. So the Waterline reads left to right: one ember filament almost touching the water (MCO), four neutral, three tall and cool. **That one picture is the whole risk report.**

### 3.2 The rest of the home (phone, 393 × 852 pt, safe areas 59 / 34)

\`\`\`
┌─────────────────────────────────────────┐
│            ╭───────────────────────╮    │  Island (ProKit glass, 36 pt tall)
│            │ ● MCO 0.62% above line│    │  ← single most important thing, priority fn
│            ╰───────────────────────╯    │
│  QUANTANAMO · 7638          closed ◦ 2h │  micro 11, dim; light age right
│                                         │
│  $4,717.00                              │  Display 56/56 Geist Mono, NumberFlow digits
│  −$20.39 today   −22.65% from peak      │  Body 15 mono; peak links to Tide @ HWM day
│                                         │
│ ┃                                   ╷   │
│ ┃                      ╷     ╷      ┃   │  THE WATERLINE (canvas, 393 × 320)
│ ┃          ╷    ╷   ╷  ┃     ┃      ┃   │  filaments of light; heights = % to line
│ ┃    ╷  ╷  ┃    ┃   ┃  ┃     ┃      ┃   │
│ ╹    ┃  ┃  ┃    ┃   ┃  ┃     ┃      ┃   │
│━━●━━━┻━━┻━━┻━━━━┻━━━┻━━┻━━━━━┻━━━━━━┻━━│  the line (all stops, normalized)
│  ≈    ≈   ≈  ≈   ≈   ≈  ≈   ≈           │  reflections in the water
│ MCO AAPL MCK COST JNJ AVGO DIS AMGN     │  fixed grid, mono 11, no overlap possible
│ 0.62 2.25 2.76 3.04 3.33 5.64 5.82 8.99 │  % to line, mono 11 tabular
│                                         │
│ ◦◦◦◦◦◦◦  rules held 7/7                 │  Constitution lamps (§3.4)
│ Since 4:02 PM · no orders · 1 thought   │  re-entry line (§3.5) — illustrative
│                                         │
│ ◇ Risk-off Monday (SPY −1.1, QQQ −1.4,  │  Voice: Instrument Serif 19/26, 2 lines
│   SMH −2.9; breadth 282/893 up)… 4:23 PM│  (stored timeline row, 12/14 4:23 PM PT)
│ ✉ Letter · Mon Dec 14                 › │  Letter row
│                                         │
│ ╭────── Home · Tide · Mind · ⌘ ──────╮  │  glass tab bar (ProKit), 56 pt
└─────────────────────────────────────────┘
\`\`\`

### 3.3 The Island (one living capsule)
- Content = **one** sentence from a pure priority function over *current* stored state only (lib/desk-v2/island.ts): (1) breach of an open lot → (2) order working (trade_intents status in submitted/working) → (3) open lot within 1% of line → (4) earnings for a held lot within 24 h → (5) stale data in market hours (> 15 min) → (6) rule broken (Constitution) → (7) market state ("Closed · opens Tue 6:30 AM PT").
- **Only open lots may produce an alert** (book.names ∩ positions.status = open). The v1 CIFR bug is a test case.
- Springs (islandcn fit, RESEARCH §0.9): appear response 0.483 s / damping 0.62; expand 0.517 / 0.824; collapse 0.479 / 0.894. Tap expands into the alert list (max 5 rows). Status glyph left of the text is a 7×7 dot-matrix (Geist Pixel) icon: scan running, order working, near line, closed.

### 3.4 The Constitution (J3: is the agent sane?)
Seven lamps, each a stored check (watchdog / book_daily / risk_controls / positions), each long-pressable:
1. **Deployment in band** — book_daily.deployed_pct (75.44%) within 60–80, never > 90.
2. **Risk budget** — open_risk ($148.54) ≤ 10% of NAV.
3. **Every lot has a line** — watchdog.lots_missing_invalidation = 0.
4. **No unhandled breaches** — watchdog.invalidation_breaches = 0.
5. **Lot cap** — open lots ≤ 8.
6. **Earnings seats** — earnings holds ≤ 2.
7. **Ledger integrity** — watchdog.integrity_errors = 0.
Green lamps are dim (they recede; Linear's "felt not seen"). A failed lamp turns ember, gains its label, and takes the Island. If a check's source is missing, the lamp is hatched **NO SIGNAL**, never green. *(Compliance items such as "no PLTR" and "no margin" are listed in the full /rules page, not on the glance.)*

### 3.5 Since you looked (J2: the re-entry summary)
- lastSeenAt stored in localStorage on page hide; on open, diff stored events with timestamps > lastSeenAt: fills (fill_log.at), line moves (risk_log), narration (orrery.narration.ts), letters, routine runs.
- One line, ≤ 60 characters: "Since 4:02 PM · bought VEEV · AVGO line → $328.49". If nothing: "Nothing new since 4:02 PM." Tap → the Tide opens at lastSeenAt with those events highlighted.

### 3.6 Voice (J6: watch it think)
- Latest two *thought* rows (orrery.narration plus timeline lessons and decisions; on 12/14 the newest narration rows are fills, and the newest thought is a timeline lesson — the selector merges both by time), Instrument Serif 19/26, kind glyph (◇ observation · △ hypothesis · ○ decision · ✕ mistake · ✓ test passed) in mono. Collapsed by default with "thought for 3 min"-style duration only when stored (Cloudscape). Tickers in text are live links; numbers are provable.
- During market hours a new row **types in** word by word (40 ms/word, interruptible: tap shows it whole). The text is the stored text; the typing is only the reveal.

---

## 4. Signature moments

### M1 — **The Tide** (the cry moment)
- **Gesture:** pull down on the Waterline (or the Tide tab). The sea rises to fill the screen (sheet spring, §6), a shore appears on the left as a vertical time axis from **Sun Aug 23 2026** to today.
- **Playback (45 s default, 1×/2×/4×; scrub anytime, fully interruptible):** for each stored session in orrery.book_daily (77 sessions, 2026-08-24 → 2026-12-14): the NAV odometer rolls (NumberFlow), filaments rise when lots open and sink when they close; every close drops a ripple ring (radius ∝ |realized P/L|); the voice overlays the narration line stored nearest that session; SPY rides as a faint ghost horizon on the shore over the **same dates** (benchmarks); the high-water mark day ($6,098.56) leaves a lit notch on the shore and the drawdown since is shaded as depth.
- **Landing:** returns to today and holds a card of real totals: "Since Aug 23: −$282.99 (−5.66%) · SPY over the same dates · peak $6,098.56 · 35 trades · 9 wins." The final line is the agent's latest stored letter sentence — never a written-for-effect slogan.
- **Why it makes you feel something:** it is *your* money's whole life, every decision, good and bad, in 45 seconds, told in the agent's own past words. The emotion comes from the truth and the craft, not from an up-and-to-the-right fake.
- **Tech:** lib/chronoscope playback (\`createPlayback\`, \`playbackAt\`, \`detectMilestones\`) drives uniforms; the shader is the same Waterline shader with a \`u_tide\` uniform (0 home → 1 full). Chromatic aberration (≤ 1.5 px) appears **only** during the rise transition (Igloo). Sound: lib/sense \`harmonyFromDrawdown\` drone + \`fillCue\` ticks, opt-in.

### M2 — **First Light** (market open, 6:30 AM PT)
On the first open after the bell: the water's horizon warms from abyss to dawn (a 900 ms color-temperature lerp in the shader), filaments light left-to-right in rank order (40 ms stagger), the Island says "Market open · 8 lots · 1 near line." Plays once per session; any touch skips it. Reduced motion: a 150 ms fade.

### M3 — **Nightfall** (close)
After the stored letter for the session exists (orrery.letters), the sea cools, the line dims to a thread, and the Letter row glows once. Opening it: full-screen serif letter, signed QUANTANAMO, numbers inline as provable spans (each from book_daily/letters numbers, never typed). Share card via next/og from the same data.

### M4 — **Lot sheet** (J4)
Tap a filament: it lifts out of the water (shared-element; the filament becomes the sheet's left spine) and a sheet rises (velocity-aware spring). Contents, top to bottom: ticker + mark + P/L (mono); a word-size sparkline since entry with the line as a lit floor and ratchet notches; **Why** (thesis summary, line reason, falsifier from theses); **What I'll do** (exit plan: line, +8% → cost, +12% → trail 93%, +20% → sell half — showing which stage is live); **Its words** (narration rows for the symbol, time-ordered); **Fills** (fill_log). Swipe down to drop it back into the water.

### M5 — **The Truth** (long-press anything)
Long-press (500 ms) any number, filament, lamp or sentence: the sea desaturates to a wireframe of its own grid, and a glass card shows source table, row id, value, observed_at, light age, writer. "Show row" opens the raw JSON. Missing → hatched **NO SIGNAL** with a faint static texture (and a hiss if sound is on). Keyboard: hold Alt + click.

### M6 — **Ghosts** (passes)
A toggle on the shore shows dotted ghost filaments for recent passes at their notional distance, with the running "would have won 85 of 241 · counterfactual −$629.61" from scorecard (skips_would_have_won, skip_counterfactual_pnl). Accountability includes the trades not taken.

---
## 5. Information architecture

### 5.1 Routes (v2 lives under a new route group until it replaces "/")
| Route | Purpose | Jobs |
|---|---|---|
| \`/\` (behind \`?ui=v2\` → then default) | Waterline home | J1 J2 J3 J6 |
| \`/lot/[symbol]\` | Lot sheet as a page (deep link; same component as the sheet) | J4 |
| \`/tide\` and \`/tide?at=2026-11-03\` | The Tide (Chronoscope v2), deep-linkable to a date | J5 J7 |
| \`/letter/[date]\` | Nightfall letter, share card at \`/letter/[date]/og\` | J7 |
| \`/mind\` | Research: theses, tests (59 killed · 4 survived · 19 retired), lessons, paper rules — honest graveyard | J5 |
| \`/rules\` | The full Constitution: every rule, its stored check, its history | J3 |
| \`/passes\` | Passes ledger with later marks | J5 |
| \`/desk/[steward]\` | ODDSBORNE and BANDIT waterlines (§13) | J1 |
| \`⌘K\` / pull-down on Island | Command bar: jump to symbol, date, rule, letter; full-text over stored text only | J4 |
| Terminal routes (book, research, earnings, runs…) | unchanged URLs, restyled with v2 tokens later | power use |

Tab bar (phone): **Home · Tide · Mind · ⌘**. Desktop: a 56 px left rail with the same four, dimmed per Linear.

### 5.2 Desktop (1440 × 900)

\`\`\`
┌──┬───────────────────────────────────────────────┬───────────────────────────┐
│◎ │ QUANTANAMO · 7638   ( ● MCO 0.62% above line ) │ VOICE                     │
│  │                                                │ ◇ Risk-off Monday (SPY    │
│⌂ │ $4,717.00     −$20.39 today  −5.66% since start │   −1.1, QQQ −1.4, SMH    │
│≈ │               −22.65% from peak   SPY same dates│   −2.9…)…       4:23 PM  │
│✦ │ ┌────────────────────────────────────────────┐ │ ○ Bought 0.42139 COST at  │
│⌘ │ │                                            │ │   1070.7885. Thu 12:08 PM │
│  │ │        THE WATERLINE  (1040 × 440)          │ │ … (12 rows, virtualized)  │
│  │ │   filaments · line · water · gates · wakes  │ ├───────────────────────────┤
│  │ │                                            │ │ LETTER · Mon Dec 14       │
│  │ └────────────────────────────────────────────┘ │ Monday closed at a NAV of │
│  │  MCO  AAPL  MCK  COST  JNJ  AVGO  DIS  AMGN    │ $4,717.00, down $20.39…   │
│  │  0.62 2.25  2.76 3.04  3.33 5.64  5.82 8.99    │                           │
│  │ ────────────────────────────────────────────── │ CONSTITUTION   7/7 held   │
│  │ SINCE 4:02 PM  no orders · 1 thought (illus.)  │ ◦ deployed 75.4% (60–80)  │
│  │ ────────────────────────────────────────────── │ ◦ risk $148.54 / 10%      │
│  │ LOTS (small multiples, 4 × 2, word-size)       │ ◦ lines 8/8 ◦ breaches 0  │
│  │ MCO ▁▂▃▂▁ 0.62%  AAPL ▃▂▂▁ 2.25% …             │ ◦ lots 8/8 ◦ seats 0/2    │
│  │ (each: sparkline since entry, line floor,      │ ◦ integrity 0 errors      │
│  │  stage glyph, P/L, days held, gate)            │                           │
└──┴────────────────────────────────────────────────┴───────────────────────────┘
\`\`\`
- Grid: 56 rail · fluid center (min 880) · 360 right column; 24 px gutters; content max 1440.
- Keyboard: \`G H\` home, \`G T\` tide, \`G M\` mind, \`J/K\` move across filaments (focus ring on the filament + its label), \`Enter\` open lot, \`Space\` play/pause Tide, \`←/→\` step one session, \`⌘K\` command, \`Alt\`+click truth. No animation on keyboard actions (Emil, Rauno).

---

## 6. Design tokens

All colors authored in **OKLCH**, emitted as CSS custom properties with a \`color(display-p3 …)\` value under \`@media (color-gamut: p3)\` and an sRGB fallback. One base hue (250, a warm-leaning blue-black — Linear moved warmer), one accent family (lumen), one warning family (ember), one danger (signal). No green/red casino pair: gain/loss is carried by **sign glyph + luminance + temperature**, colorblind-safe.

### 6.1 Color
| Token | OKLCH | Use |
|---|---|---|
| \`--abyss\` | oklch(0.115 0.012 255) | page / deepest water |
| \`--sea\` | oklch(0.145 0.014 255) | canvas base above line |
| \`--surface-1\` | oklch(0.175 0.012 255) | sheets |
| \`--surface-2\` | oklch(0.21 0.012 255) | raised rows, inputs |
| \`--hairline\` | oklch(1 0 0 / 0.07) | borders (felt, not seen) |
| \`--hairline-strong\` | oklch(1 0 0 / 0.12) | focus-adjacent, dividers on hover |
| \`--text-1\` | oklch(0.96 0.005 255) | primary text, numerals |
| \`--text-2\` | oklch(0.74 0.01 255) | secondary |
| \`--text-3\` | oklch(0.56 0.012 255) | tertiary, micro labels (≥ 4.5:1 on abyss at 13 px+; micro 11 px uses text-2) |
| \`--lumen\` | oklch(0.92 0.06 205) | far-from-line tips, gains, links |
| \`--lumen-glow\` | oklch(0.85 0.12 205) | shader glow tint |
| \`--neutral-tip\` | oklch(0.88 0.02 90) | 2–5% band |
| \`--ember\` | oklch(0.80 0.14 62) | < 2% to line, losses (with − glyph) |
| \`--ember-hot\` | oklch(0.72 0.18 45) | < 1% breath peak |
| \`--signal\` | oklch(0.66 0.21 27) | under line, broken rule — the only red |
| \`--gold\` | oklch(0.84 0.12 85) | locked profit (trail), earnings seat |
| \`--dawn\` | oklch(0.32 0.06 40) | First Light horizon |
| \`--hatch\` | repeating-linear-gradient(135deg, oklch(1 0 0 / .08) 0 1px, transparent 1px 6px) | NO SIGNAL |

### 6.2 Type (all OFL: Geist Sans, Geist Mono, Geist Pixel, Instrument Serif; self-hosted, \`font-display: swap\`, subset Latin, preload Mono 500 only)
| Token | Family / weight | Size / line (phone → desktop) | Tracking | Notes |
|---|---|---|---|---|
| display | Geist Mono 500 | 56/56 → 72/72 | −0.045em | NAV; tabular-nums, slashed-zero off |
| title | Geist Sans 600 | 22/28 → 24/30 | −0.02em | sheet titles |
| body | Geist Sans 450 | 15/22 → 14/21 | −0.005em | |
| figure | Geist Mono 450 | 15/22 → 14/21 | 0 | every number, tabular |
| caption | Geist Sans 450 | 13/18 | 0 | |
| micro | Geist Mono 500 | 11/14 | +0.06em, uppercase | labels, grid tickers |
| voice | Instrument Serif 400 | 19/26 → 20/28 | −0.005em | narration, letter (letter 22/32) |
| glyph | Geist Pixel | 7 px grid | — | Island status icons |
Rule: never scale text in 3D; all text is HTML laid over the canvas by the same layout function.

### 6.3 Space, radii, elevation
- **Space (4-pt):** 2, 4, 8, 12, 16, 20, 24, 32, 40, 56, 72. Phone page inset 20; desktop 24.
- **Radii:** 4 (chips), 8 (inputs/rows), 14 (cards), 22 (sheets top corners, matched to iPhone corner feel), 999 (Island, tab bar). Continuous corners via \`corner-shape: squircle\` where supported, else plain radius.
- **Elevation (dark UI = luminance, not shadow):** e0 abyss; e1 surface-1 + hairline; e2 surface-2 + hairline + 0 8px 24px oklch(0 0 0 / .35); glass = backdrop-filter: blur(20px) saturate(140%) over surface-1 at 62% + inner hairline + specular (§8.4).

### 6.4 Motion tokens (exact)
| Token | Value | Use |
|---|---|---|
| \`instant\` | 0 ms | ⌘K open/close, keyboard navigation, context menus |
| \`tap\` | 120 ms, cubic-bezier(0.2, 0, 0, 1) | press states (scale 0.97), hover |
| \`quick\` | 200 ms, cubic-bezier(0.23, 1, 0.32, 1) (ease-out-quint-ish) | fades, label swaps, lamp changes |
| \`reveal\` | 280 ms, cubic-bezier(0.16, 1, 0.3, 1) | list entrances (30 ms stagger, max 6) |
| \`sheet\` | spring { visualDuration: 0.42, bounce: 0.12 } (Motion) | lot sheet, letter, Truth card; inherits gesture velocity |
| \`island.appear\` | spring response 0.483 s, damping 0.62 | Island appear |
| \`island.expand\` | response 0.517, damping 0.824 | Island expand |
| \`island.press\` | response 0.387, damping 0.792 | long-press swell |
| \`island.collapse\` | response 0.479, damping 0.894 | collapse |
| \`data\` | spring response 0.55, damping 0.9 (≈ no overshoot) | filament height on new stored mark; NumberFlow digit roll 360 ms ease-out |
| \`breath\` | 2 s period sine, amplitude 12% luminance | tips < 1% from line only |
| \`ripple\` | 1.2 s, ease-out expo radius, linear alpha | Tide closes |
| \`tide.rise\` | spring { visualDuration: 0.6, bounce: 0 } + 1.5 px aberration peak at 40% | entering Tide |
| \`dawn\` | 900 ms cubic-bezier(0.4, 0, 0.2, 1) | First Light |
| \`type\` | 40 ms per word | voice reveal (interruptible) |
| reduced motion | all above → 150 ms opacity; breath, ripple, aberration off; Tide steps by session | |
Response/damping are SwiftUI units; convert with stiffness = (2π / response)², damping coefficient = 4π · dampingFraction / response (mass 1) when feeding Motion's physics spring.

---

## 7. Component inventory
| Component | Path (owner WS) | Notes |
|---|---|---|
| Tokens (TS + CSS) | \`app/design/v2/tokens.ts\`, \`tokens.css\` (WS1) | OKLCH source → P3/sRGB CSS vars; dev tuner panel behind \`?tune=1\` (Linear's color tool) |
| Fonts | \`app/design/v2/fonts.ts\` (WS1) | next/font/local, four OFL families |
| Spring presets | \`lib/motion/springs.ts\` (WS1) | the §6.4 table as code + converter |
| V2 shell + tab bar + rail | \`app/(v2)/layout.tsx\`, \`components/v2/shell/**\` (WS1) | ProKit glass |
| Island | \`components/v2/island/**\` (WS1) + \`lib/desk-v2/island.ts\` (WS3) | priority fn is data (WS3), rendering is shell (WS1) |
| NumberFlow figures | \`components/v2/figure/**\` (WS1) | @number-flow/react, tabular, provable wrapper |
| Waterline layout (pure) | \`lib/waterline/layout.ts\` (WS2) | returns slots, heights, colors, label rects; unit-tested; shared by shader, labels, a11y table, tests |
| Waterline canvas | \`components/v2/waterline/WaterlineCanvas.tsx\`, \`waterline.frag.glsl\`, \`waterline.vert.glsl\` (WS2) | raw WebGL2, no three |
| Waterline labels + a11y table | \`components/v2/waterline/Labels.tsx\`, \`A11yTable.tsx\` (WS2) | |
| Static fallback | \`components/v2/waterline/StaticWaterline.tsx\` (WS2) | SVG; used for no-WebGL, reduced-data, SSR first paint |
| Desk view-models + provenance | \`lib/desk-v2/**\` (WS3) | \`Traced<T> = { value: T \| null, source, row_id, observed_at, missing_reason }\` |
| Constitution | \`lib/desk-v2/constitution.ts\` (WS3), \`components/v2/constitution/**\` (WS3) | |
| Since-you-looked | \`lib/desk-v2/since.ts\` (WS3), \`components/v2/since/**\` (WS3) | |
| Truth card + NO SIGNAL | \`components/v2/truth/**\` (WS3) | long-press hook, hatch, static texture |
| Lot sheet | \`app/(v2)/lot/[symbol]/**\`, \`components/v2/lot/**\` (WS4) | lightweight-charts v5 for the price pane on desktop; SVG sparkline on phone |
| Voice | \`components/v2/voice/**\` (WS4) | serif rows, type reveal, glyphs |
| Letter + share card | \`app/(v2)/letter/[date]/**\`, \`components/v2/letter/**\` (WS4) | next/og |
| Tide | \`app/(v2)/tide/**\`, \`components/v2/tide/**\` (WS5) | consumes lib/chronoscope read-only, Waterline shader via WS2's exported \`setTide()\` |
| Mind | \`app/(v2)/mind/**\`, \`components/v2/mind/**\` (WS5) | 2D; theses and test outcomes as small multiples |
| Sense cues | \`lib/sense/**\` (WS6) | cue list §9 |
| Screenshot + perf suite | \`tests/e2e/v2/**\`, \`scripts/perf/v2-budget.ts\` (WS6) | |

---
## 8. Rendering spec (the "AAA" part, made cheap)

### 8.1 Why not three.js / WebGPU on the hero
On an iPhone 15 Pro Max, three's WebGPURenderer took 6–13 s to first frame and the WebGL2 fallback up to 27 s; the classic renderer took ~0.5 s (RESEARCH §0.1). The Waterline needs none of a scene graph. So: **one fullscreen triangle, one fragment shader, raw WebGL2**, ~6 KB gzipped of our own code. three / r3f / drei / postprocessing stay in the repo for the legacy field and optional desktop-only experiments; they are **not** on the home route's critical path. WebGPU is a later desktop enhancement only, behind a flag, after measuring.

### 8.2 The shader, layer by layer (all analytic; no render targets)
1. **Sky/air** (above line): vertical gradient sea → abyss, plus a very low-frequency 2-octave value noise "atmosphere" at 3% luminance, moving 0.01 units/s.
2. **Filaments:** for each of ≤ 16 strands (uniform arrays: \`u_x[16]\`, \`u_tip[16]\`, \`u_prev[16]\`, \`u_w[16]\`, \`u_temp[16]\`, \`u_stage[16]\`), distance to a vertical segment; core = smoothstep on width; **glow = intensity / (1 + k·d²)** summed (this is the bloom, analytic, so no post pass); tip bead = radial falloff with a 2-lobe flare for d < 2%.
3. **Wake:** same segment test between u_prev and u_tip at 30% alpha.
4. **Line:** 1 device-px hairline at \`u_lineY\` with a 6-px soft glow; per-strand segment tint by stage (gold for trail), and a radial ember stain under strands with d < 1%.
5. **Water** (below line): mirror y around the line, sample the same strand field with UV displacement from 2-octave simplex noise (amplitude 1.5 px, speed 0.15), multiply by a Fresnel-like falloff with depth (exp(−depth·3)); add a faint caustic term (|∇noise|) at 2% for life.
6. **Tide extras:** \`u_tide\` lerps the line upward; ripple rings = Σ sin-envelope rings for up to 32 recent closes (\`u_ripple[32]\` center x, birth t, sign, size).
7. **Grade:** scene in linear light → AgX-style filmic curve (or ACES fitted) → **64×64 blue-noise dither** (kills banding on dark gradients — the #1 tell of cheap WebGL) → 1.5% film grain → output to a canvas with \`drawingBufferColorSpace = "display-p3"\` (Baseline since 2024-10-29) so lumen/ember hit P3 saturation on iPhone.
8. **Aberration:** RGB offset ≤ 1.5 px, only while \`tide.rise\` is animating (Igloo rule: effects on transitions, not at rest).

### 8.3 Frame loop
- Render on demand: animate only while a spring is unsettled, while the Tide plays, or at a throttled 30 fps for the water idle (stop entirely after 20 s idle, on \`visibilitychange\` hidden, and under reduced motion).
- DPR = min(devicePixelRatio, 2) on phone, 2 on desktop; if a frame > 12 ms three times in a row, drop to 1.5 and remove the caustic term.
- Context loss: listen for webglcontextlost → swap to StaticWaterline (SVG), retry once on restore.

### 8.4 Glass (Island, tab bar, Truth card) — ProKit, not Aqua
\`backdrop-filter: blur(20px) saturate(140%)\` over surface-1 @ 62%, inner 1 px hairline (\`--hairline-strong\`), and a specular band: a radial-gradient highlight whose position is a CSS variable \`--light-x\` updated from scroll position and the Waterline's hottest tip x — so the glass literally catches the light of the lot nearest its line (Linear's moving light, data-driven). No SVG displacement filters on iOS (too expensive under backdrop-filter).

### 8.5 Libraries (all open source)
- **Rendering:** raw WebGL2 (our code); optional \`twgl.js\` (MIT) helpers.
- **DOM motion:** Motion (motion.dev, MIT) for springs/layout; WAAPI for anything during route loads (Emil: off-main-thread).
- **Numbers:** \`@number-flow/react\` (MIT) digit roll.
- **Charts:** lightweight-charts v5 (Apache-2.0) for lot detail on desktop; hand SVG sparklines elsewhere.
- **Primitives:** Radix (MIT) via existing shadcn patterns for sheets, tooltips, dialogs; \`cmdk\` (MIT) for ⌘K.
- **Fonts:** Geist / Geist Mono / Geist Pixel (OFL), Instrument Serif (OFL).
- **Cinematic timeline (Tide):** a tiny in-house sequencer on lib/chronoscope; GSAP (free since 2025) allowed if it saves time; Theatre.js only for authoring, not shipped.
- **Not used:** default three materials, MeshStandardMaterial spheres, drei Html labels in 3D, troika text, post-processing bloom on phone.

---

## 9. Sound and haptics (opt-in, via lib/sense)
Five cues, nothing else (UI SFX guide: decide whether the moment needs sound first):
| Cue | When | Sound | Haptic (iOS: only on direct tap) |
|---|---|---|---|
| **open** | first open of a session | one soft sine 220 Hz → 2 kHz low-pass, 600 ms | — |
| **fill** | a stored fill appears live, or passes in the Tide | \`fillCue\`, 80 ms bell tick, pitch by side | light tick on tap of the fill |
| **line** | a line moves up (ratchet) | two-note rising fifth, 180 ms | — |
| **near** | a lot crosses inside 1% (live only) | \`lockOnCue\` low pulse, once per lot per session | — |
| **breach** | an open lot below its line | \`breachCue\`; repeats never | heavy on tap of Island |
Tide drone: \`harmonyFromDrawdown\` (just intervals from drawdown depth) at −24 dB under the ticks. Master ≤ \`MASTER_LUFS\`. Mute is one tap in the shell, remembered.

## 10. Accessibility
- Contrast: body ≥ 4.5:1, large numerals ≥ 3:1 (all text tokens checked on abyss and surface-1 in tests).
- The Waterline is \`role="img"\` with a generated summary ("8 lots. Nearest MCO, 0.62% above its line. Farthest AMGN, 8.99%.") **and** a visually-hidden table (A11yTable) with every encoded value; J/K moves focus across filaments with a visible 2 px lumen focus ring on both filament and label.
- Never color-only: sign glyphs (+ / −), position (left = nearest), and text values accompany every color.
- \`prefers-reduced-motion\`: §6.4 fallback; \`prefers-reduced-transparency\`: glass becomes solid surface-2; \`prefers-contrast: more\`: hairlines → 20%, text-3 → text-2.
- Dynamic Type: all sizes in rem; layout holds to 200% zoom (labels wrap to two rows of the grid, never overlap).
- VoiceOver: Island is a live region (polite; assertive only for breach); voice rows are articles with time.

## 11. Performance budgets (iPhone 15 Pro, Safari, cold, 5G; and 1440 desktop)
| Metric | Budget |
|---|---|
| LCP (NAV numerals, server-rendered from the snapshot) | ≤ 1.2 s |
| First Waterline frame after hydration | ≤ 150 ms (shader compile + first draw ≤ 30 ms) |
| INP | ≤ 100 ms |
| CLS | 0 (canvas and label grid reserve their box) |
| Home route JS (gz, first load) | ≤ 140 KB; Waterline chunk ≤ 12 KB; Tide chunk lazy ≤ 40 KB |
| Fonts | ≤ 110 KB total woff2 (subset) |
| Frame | locked 60 fps on iPhone (rAF is capped at 60 Hz there); GPU ≤ 2 ms home, ≤ 4 ms Tide; JS per frame ≤ 1 ms |
| Memory | JS heap ≤ 60 MB; one 64×64 texture; no other GPU textures |
| Battery | idle animation stops after 20 s; 0 rAF when hidden |
| /api/desk | home uses a slim \`/api/desk?view=home\` projection ≤ 40 KB gz (today's full bundle is ~1.4 MB raw) — read-only, same sources |

## 12. Honest-data rules (enforced in code and tests)
1. **Every rendered value is a \`Traced<T>\`** with source table, row id and observed_at; a value without provenance does not render.
2. **Missing → NO SIGNAL** (hatch + "no signal" micro label + reason if stored). Never 0, never a dash that looks like zero, never interpolated.
3. **Staleness:** market hours and observed_at > 15 min → numerals dim to text-2 and show "light age 47m"; closed → "as of close Mon 1:00 PM PT" (times in David's zone, PT).
4. **Only open lots** reach the Waterline, Island, Constitution and home (book.names ∩ positions.status='open'). Closed lots live in the Tide and the ledger.
5. **Benchmarks on the same dates.** "vs SPY" uses SPY closes for exactly the sessions the book number spans; if the latest SPY close (today 2026-12-11) lags the book (2026-12-14), the label says "SPY through Dec 11" or compares both through the common date. Never mix dates silently.
6. **Animation never invents ticks.** Springs move between two stored values; the numeral shows the new stored value immediately; the wake is yesterday's stored close, not a path.
7. **Narration is stored text.** The UI may reveal, truncate (with "…" and full text on tap) or link it; it never rewrites or generates it in the browser. ⌘K is search over stored text, not a generative answer.
8. **No PLTR, no invented candidates:** ghost filaments only from stored decision rows.
9. **Unit honesty:** SOL desks show SOL; prediction desks show probability and $ cost; no cross-unit sums.

## 13. The other desks
ODDSBORNE and BANDIT get the same Waterline at \`/desk/[steward]\` with their own line semantics, chosen so the metaphor stays true: prediction positions — height = distance from current price to the position's invalidation price if stored, else NO SIGNAL; meme positions — height = distance to kill/invalidation price in SOL terms. A three-up small-multiples view on desktop (same scales per desk, units labelled). Not on the phone home.

---
## 14. Build plan: 6 parallel workstreams, disjoint files

All paths are relative to \`apps/dashboard/\` unless noted. **No migrations, no writes to the database, no changes to trading code.** v2 ships behind \`?ui=v2\` (cookie-persisted) until David has seen the screenshots; then \`/\` flips. Coordination with open PR #244 (2D shell): v2 lives in its own route group \`app/(v2)/\` and its own \`components/v2/\`, so #244 can merge or close independently; WS1 removes nothing from #244's files.

**Shared contract (frozen on day 1 by WS3, read by everyone):** \`lib/desk-v2/types.ts\` — \`Traced<T>\`, \`HomeModel\`, \`LotModel\`, \`WaterlineInput\` (array of { symbol, distancePct, prevDistancePct, weight, stage, gateDays, costPct, provenance }), \`IslandItem\`, \`RuleLamp\`, \`SinceSummary\`. WS2 builds against fixtures generated from today's real snapshot (\`lib/desk-v2/__fixtures__/desk-2026-12-14.json\`, a trimmed copy of /api/desk).

### WS1 — Foundation & shell
- **Owns:** \`app/design/v2/**\`, \`lib/motion/**\`, \`app/(v2)/layout.tsx\`, \`app/(v2)/page.tsx\` (composition only), \`components/v2/shell/**\`, \`components/v2/island/**\`, \`components/v2/figure/**\`.
- **Builds:** tokens (OKLCH→P3/sRGB), fonts, spring presets, glass, tab bar/rail, Island renderer, NumberFlow figure with Truth hook slot, \`?ui=v2\` flag, \`?tune=1\` token tuner.
- **Accept:** tokens unit test (every text token ≥ its contrast target on abyss/surface-1); Island springs match §6.4 numbers in code; no layout shift when fonts load (CLS 0 in Lighthouse); keyboard nav has zero animation.

### WS2 — Waterline engine
- **Owns:** \`lib/waterline/**\`, \`components/v2/waterline/**\` (canvas, shaders, labels, A11yTable, StaticWaterline).
- **Builds:** pure \`layout(input, box) → { slots, heights, temps, labelRects, summary }\`; raw WebGL2 renderer per §8; SVG fallback; exported \`setTide(t)\`, \`setRipples([])\` for WS5.
- **Accept:** layout tests — label rects never intersect for n = 1…16 at widths 320–1440; nearest-to-line is slot 0; log height formula exact; d < 0 renders under water. Perf — first frame ≤ 30 ms after mount on the iPhone 15 Pro (Safari Web Inspector timeline), GPU ≤ 2 ms; zero rAF when hidden. Visual — no banding on a 10-bit gradient capture (blue noise present).

### WS3 — Data, truth & trust
- **Owns:** \`lib/desk-v2/**\` (types, selectors, island priority, constitution, since), \`components/v2/truth/**\`, \`components/v2/constitution/**\`, \`components/v2/since/**\`, and a read-only \`app/api/desk/home/route.ts\` (slim projection of the existing bundle; same sources, no new queries that write).
- **Accept:** selector tests from the 12/14 fixture reproduce: NAV 4717.0035 → "$4,717.00"; day −20.39; vs start −282.99; from peak −22.65%; deployed 75.44%; open risk $148.54; MCO 0.62% nearest. Island test: a closed lot (CIFR) can never produce an item. Constitution test: missing watchdog → hatched lamps, not green. Since test: events after lastSeenAt only. Benchmark test: SPY window equals the book window or the label states the lag.

### WS4 — Lot, voice & letter
- **Owns:** \`app/(v2)/lot/[symbol]/**\`, \`components/v2/lot/**\`, \`components/v2/voice/**\`, \`app/(v2)/letter/[date]/**\`, \`components/v2/letter/**\`.
- **Accept:** each lot page shows thesis/line reason/exit-plan stage/fills/narration from stored rows only; every number is wrapped in a Traced figure (long-press works); letter numbers are spans bound to stored values; share card renders at 1200×630 with the same numbers; voice reveal is interruptible and skipped under reduced motion.

### WS5 — Tide & Mind
- **Owns:** \`app/(v2)/tide/**\`, \`components/v2/tide/**\`, \`app/(v2)/mind/**\`, \`components/v2/mind/**\`. Reads \`lib/chronoscope\` (no edits; changes go through its owner in a separate PR).
- **Accept:** plays 77 sessions in 45 s ± 1 s at 1×, scrub interruptible at any frame, \`/tide?at=YYYY-MM-DD\` deep-links; lands on a totals card whose numbers equal WS3 selectors; HWM day marked at $6,098.56; SPY ghost limited to common dates; Mind shows 59 killed / 4 survived / 19 retired from counts with each test's stored failure_reason.

### WS6 — Sense, QA & performance gate
- **Owns:** \`lib/sense/**\` (cue table §9 only), \`tests/e2e/v2/**\` (Playwright), \`scripts/perf/v2-budget.ts\`, \`docs/orrery/screens-v2/**\` (screenshot outputs).
- **Builds:** screenshot suite with the fixture and with live \`/api/desk\`; bundle-size check in CI; Lighthouse mobile run; a reviewer checklist page.
- **Accept:** the §15 criteria pass automatically where checkable; budgets in §11 enforced (CI fails over budget).

### Phasing
| Phase | Duration | Output |
|---|---|---|
| P0 | done | this bible + research |
| P1 | 2 days | WS1 + WS3 contract & selectors + WS2 static (SVG) Waterline → first screenshots (no shader) |
| P2 | 3 days | WS2 shader, WS4 lot/voice/letter, WS5 Tide v1, WS6 suite → full screenshots + iPhone screen recording |
| P3 | 2 days | polish pass (Destiny's "11th-hour beauty" pass, but planned): grade, sound, First Light/Nightfall, perf tuning; David reviews screenshots; flip \`/\` |

---

## 15. Screenshot review criteria (a reviewer can check each from images)
Captured at **393×852 @3x** (iPhone 15 Pro, Safari UA) and **1440×900 @2x**, with the 12/14 fixture and with live data.
1. Above the fold on the phone: Island, NAV, today, from-peak, the full Waterline with all 8 filaments, and the label grid — nothing else competes.
2. **No label overlaps anywhere** (automated bbox check + visual).
3. Leftmost filament is the lot nearest its line (12/14: MCO, ember); rightmost the farthest (AMGN, cool).
4. Only the eight symbols in book.names appear on the home; **no CIFR, VEEV, URBN, ROL, RMBS, RDDT, RBRK, PANW, OLLI, CEG chips** (the v1 defects).
5. The Island text is a current-state sentence (12/14: MCO near line or market closed), never a closed lot.
6. NAV reads $4,717.00 for the fixture; −22.65% from peak is visible; no green/red pair used for gain/loss.
7. No sphere, ring-torus, lens flare, or default-material look; no visible banding in the water gradient at 100% crop.
8. Constitution shows 7 lamps; missing sources hatched.
9. Desktop: three regions (rail · Waterline + lots · voice/letter/constitution), Waterline ≥ 1000 px wide, voice serif legible at 100%.
10. Lot sheet screenshot for MCO shows its line $465.20, mark, thesis, stage, and fills; Truth card screenshot shows table/row/as-of.
11. Tide screenshots at start (Aug 23, $5,000.00), at the HWM day, and at today's totals card.
12. Reduced-motion and no-WebGL screenshots look intentional (SVG Waterline), not broken.

## 16. Things we will not do
- No planets, orbits, glossy spheres, yellow rings, or any default three.js material look.
- No casino red/green, no confetti, no "to the moon" on gains; no shaming red on losses.
- No glass everywhere — glass only on the Island, tab bar and Truth card.
- No fake liveness: no ticking numbers between stored marks, no invented "AI is thinking…" spinners when nothing is running (scan pulse only when a routine run is actually in progress per stored run rows).
- No animation on keyboard or ⌘K.
- No new data writers in this project; anything marked [NEED] in v1 stays NO SIGNAL until a separate, reviewed PR stores it.

## 17. The one-sentence pitch this UX earns
**"The first interface where an AI manages real money and you can understand its whole risk in one glance, watch it think, and prove every pixel."** That is the trust layer for autonomous finance; a design team signs it because it is restrained everywhere except the one place it is unforgettable — the line, the light, and the tide.
