# WATERLINE screenshot rubric

Use this to grade a set of stills, not a vibe. The stills are the phone at **393×852 @3x** (1179×2556) and the desk at **1440×900 @2x** (2880×1800), shot from the 2026-12-14 desk snapshot. A set is the phone home, the desk home, the MCO lot, a Truth card, Tide at the first stored session, Tide on the high-water day, Tide today, and the reduced-motion / SVG fallback.

Score each line **0** (miss), **1** (present but rough), or **2** (a reviewer would not ask for it again). The set clears the bar when nothing is 0, the average is at least 1.6, and the only lavish thing on the glass is the waterline.

## The twelve criteria

| # | What a 2 looks like | What a 0 looks like |
|---|---|---|
| 1 | Phone, above the fold: Island, NAV, today, from-peak, all eight filaments, the label grid. Nothing else competes with that stack. | A second hero, a chart, a socket row, or chrome louder than the sea. |
| 2 | No label boxes intersect. Tickers and percents stay in their columns, including at 320px with 16 names (two rows). | Overlapping tickers, or a name drawn on top of another name. |
| 3 | Leftmost filament is the lot nearest its line. On this snapshot that is MCO, ember, 0.62%. Rightmost is AMGN, cool, 8.99%. | Sorted by symbol, by weight, or by P/L. |
| 4 | Home shows only the eight open names: AAPL AMGN AVGO COST DIS JNJ MCK MCO. | CIFR, VEEV, URBN, ROL, RMBS, RDDT, RBRK, PANW, OLLI, CEG, or any other closed name, as a chip or a filament. |
| 5 | Island is one current-state sentence. Here: `MCO 0.62% above line`. A closed lot never writes it. | A closed name, a stale alert, or two sentences. |
| 6 | NAV is `$4,717.00`. `−22.65% from peak` is visible. Loss is a minus and ember, not a green/red pair. Zeros are not slashed. | Casino green/red, a rounded NAV that is not `$4,717.00`, or a missing drawdown. |
| 7 | No sphere, torus, lens flare, or default material. The water gradient does not band at 100% crop. | A three.js planet, a glossy ball, or a striped gradient. |
| 8 | Seven lamps. A missing source is hatched and labeled, never lit as held. On this snapshot the earnings-seat lamp is hatched because MCO's `is_earnings_hold` is null. | Seven green dots when a source is missing, or a lamp count other than seven. |
| 9 | Desk is rail, waterline (at least 1000px wide) plus lots, and a voice / letter / constitution column. Voice is Instrument Serif and readable at 100%. | A single stacked phone layout on a 1440 canvas, or a waterline under 1000px. |
| 10 | MCO sheet shows line `$465.20`, the book mark `$467.83`, the thesis, stage `none`, and the fill `0.934771 @ $497.45`. Truth shows `lot_daily_marks`, the lot id, `0.615277`, `2026-12-14`. | A sheet that invents an exit plan, hides the line, or shows a truth card with no source. |
| 11 | Tide at the first stored session is `$5,000.00` (Mon Aug 24, with the Aug 23 snapshot named). High water is `$6,098.56` on Tue Sep 8. Today lands on the real totals: since start, peak, 35 trades, 9 wins, and the stored letter sentence. | A made-up start date, a peak that is not `$6,098.56`, or a slogan that is not the stored letter. |
| 12 | Reduced motion and no-WebGL are the same instrument drawn as SVG. Still, labeled, not a broken canvas. | A blank box, a spinner, or a shader error string. |

## The AAA pass, after the criteria

These are not extra features. They are how a 2 stops looking like a dashboard.

- **One signature.** The filaments and the horizon are the only thing with glow, breath, or reflection. Glass is only the Island, the tab bar, and the Truth card.
- **Calm is the default.** Brightness tracks proximity. MCO breathes. AMGN does not. Nothing confettis a down day.
- **Type does the measuring.** NAV is Geist Mono, 56px on the phone and 72px on the desk, tabular, unslashed zero. Voice and the letter are Instrument Serif. Labels are 11px mono. Text is HTML, never scaled inside the picture.
- **Honest gaps.** Missing is a hatch plus the words "no signal". It is not 0, not an em dash, not a guessed stage.
- **Motion is data or it is off.** Breath is the sub-1% tip. The reflection drifts about 1.5px. Reduced motion kills both. Keyboard and command palette, when they exist, do not animate.
- **Speed is part of the picture.** The phone hero is one SVG or one shader, not a scene graph. The budget script fails a built home bundle over 140KB gzip or a waterline chunk over 12KB.

## What the suite checks without a person

`apps/dashboard/tests/e2e/v2/oracle.test.ts` locks the numbers, the order, the banned names, the hatch, and the Tide frames. The Playwright file checks label boxes on the phone and that the desk waterline is at least 1000px wide. A person still has to look at banding, whether the glass feels like ProKit or like a blur hack, and whether the sea is the only thing asking for attention.

## Spec ambiguities this snapshot does not resolve

- **`−$282.99` versus `−$283.00`.** `book.vs_start` is `−282.9965`. The bible prints `−282.99`. `Intl` money formatting, which the desk already uses, rounds that to `−$283.00`. The plate shows the percent `−5.66% since start`, which both agree on, and does not print the disputed cent on the glance.
- **Aug 23 versus Aug 24.** The first snapshot note is Sun Aug 23, `$5,000`. The first `book_daily` session is Mon Aug 24, also `$5,000`, with no open lots. Tide start shows the stored session and names the snapshot.
- **Earnings seats.** JNJ and the open AAPL row are holds. MCO's `is_earnings_hold` is null, and the invalidation note says it is not a hold. The lamp is hatched, not green. Six held, one no signal.
- **Two thoughts at the same timestamp.** Lessons 364 and 363 share `2026-12-15T00:23:19Z`. The plate breaks the tie by higher `ref_id`, so the MCO lesson leads and the risk-off Monday line follows. The wireframe shows the risk-off line first.
- **AVGO's line.** The 12/14 mark distance uses `lot_daily_marks.line_price` `$328.49`. A later `lot_risk_state` row says `$340.54`. Height uses the session mark.
- **Desk width.** The wireframe asks for a 1040px sea. The grid math at 1440 with a 56px rail, a 360px column, and 24px gutters cannot also be 1040. The plate uses 56 + 1040 + 344.
- **Closed label.** The rule's example is "as of close Mon 1:00 PM PT". The account row was observed at 4:16 PM PT. The plate uses the rule's close label. The Truth card shows the session date, not a fabricated writer.

## WS6 self-critique

Round 1 failed the bar. Zeros were slashed. The Island mark read as the letter I. Earnings-day labels sat on the tip halos. Cost ticks floated in empty air above the beads. The lot's Truth card was absolute and painted over the falsifier. The desk rail's text icons depended on glyphs the subset did not have.

Round 2 fixes those. Zeros use Geist Mono `ss09` (open, not slashed). Cost ticks draw only when they land on the filament; locked profit under the line stays a gold segment (AVGO, DIS). Gate counts sit above the bead. The lot card is in flow: line `$465.20`, mark `$467.83`, fill, source, row, `0.615277`, `2026-12-14`, writer no signal, then the thesis. The sea is still the only glow.

What is still not a 2, and is not this workstream's route:

- The picture is the SVG oracle, not WS2's shader. There is no blue-noise dither in a fragment shader, so criterion 7's banding check is only as good as the SVG gradient.
- The Island mark is still small enough to read as a lowercase i.
- Reflections are a single quadratic, not the spec's caustic.
- `/?ui=v2` and the lot, Tide, letter, and mind routes skip until those workstreams ship `data-orrery="v2"` without `data-plate="ws6"`.
