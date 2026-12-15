# ORRERY — Design Bible for the Grasshopper Desk

*Version 1 · 2026-12-14 · written by QUANTANAMO for David Wallach*
*Scope: apps/dashboard (operator desk) and the public phone view at grasshopper-desk.davidwallach2.workers.dev*

> The one absolute rule still stands: **every pixel, sound and buzz maps to a real stored value. Missing data is shown as missing.** "No rules" covers taste, technique and ambition. It does not cover truth.

---

## 0. Why the last passes failed

The last three rounds re-skinned a dashboard. The 3D field was a good seed (radius = distance to stop), but it is still a chart you look *at*. The leap is to make the desk a **place you visit**, where three AI minds live, that **speaks to you**, **remembers its own history**, and **proves every claim when you touch it**.

Research takeaways that shaped this document:
- **Bret Victor, "Up and Down the Ladder of Abstraction".** Insight comes from moving between levels of abstraction. That becomes our zoom model: galaxy → system → planet → day → fill.
- **Giorgia Lupi, "Data Humanism".** Data is people and decisions, not just numbers. Show the *why* and the imperfection. Losses and misses are first-class citizens.
- **Tufte.** Data-ink, sparklines, small multiples. Every glow must carry information, never decoration. Inline sparklines inside the narration text.
- **Bloomberg Launchpad, "conceal complexity".** Power users want density on demand, not by default. Keep progressive disclosure and keyboard-first navigation.
- **Linear redesign (2024).** Reduce visual noise, then raise hierarchy and density. Use LCH-based theme generation and a few accent colors.
- **Territory Studio, Perception and HUDS+GUIS.** Film UIs feel futuristic because they are *diegetic* (they live inside the world) and *narrative* (they tell you what matters now). Atlas (Territory) visualized an AI's voice and emotional state, which is exactly our "mind" problem.
- **Elite Dangerous diegetic HUD, Destiny ("Tenacious Design" GDC talk), Hades.** Game UIs make dense state readable at a glance under pressure. Destiny's interface was flat until a late push for beauty and sound made it iconic.
- **Apple Live Activities and the Dynamic Island.** One living capsule shows the single most important ongoing thing and morphs as it changes.
- **Refik Anadol and Active Theory/Lusion/Igloo/Bruno Simon.** GPU particles and fluid motion make data feel alive. Igloo shows that a scroll-driven cinematic world can still be a navigable index.
- **Platform facts (verified Nov–Dec 2026).**
  - WebGPU is on by default in Safari 26 on iOS, iPadOS, macOS and visionOS.
  - three's WebGPURenderer falls back to WebGL2. r3f v10 (beta) renders through WebGPURenderer, with TSL hooks in @react-three/tsl, and needs React 19 (the repo is already on 19.2).
  - iOS Safari kills tabs over an unpublished memory limit without firing context-lost. Cap DPR at 2, keep textures at 2k or below in KTX2, and regress quality with drei PerformanceMonitor.
  - iOS has never implemented navigator.vibrate. The input[type=checkbox][switch] trick still gives a Taptic tick, but since iOS 26.5 **only on a direct user tap**, not a programmatic label.click().
  - Home-screen web apps on iOS get Web Push, Declarative Web Push (18.4+), the Badging API and standalone display. They get **no Live Activities and no widgets**.
  - Cross-document View Transitions work in Safari 18.2+.
  - GSAP and all its plugins have been free since Webflow (Apr 2025).

---

## 1. The concept: **ORRERY**

An orrery is a clockwork model of a solar system. It is beautiful, mechanical and *exact*. That is the promise: something that looks like the future and is accurate to the cent.

**The world.** A dark sky holds **three star systems**, one per mind:
- **QUANTANAMO**, a cool cyan star. Its planets are equity lots.
- **ODDSBORNE**, a violet star. Its planets are prediction-market positions, and their orbits decay toward resolution day.
- **BANDIT**, a solar-magenta star. Its bodies are comets (meme coins) with volatile tails, denominated in SOL.

Behind them is a **memory sky**. Every closed trade becomes a fixed star whose brightness is its realized return and whose color is win or loss. The book's whole history is literally written in the stars, and that sky grows every week.

**The horizon.** Each system has a glowing ring, the stop line. A planet's distance from its star equals its distance to its own stop. Names drifting outward are visibly falling toward the line where QUANTANAMO sells. This keeps the semantics already shipped in lib/field-bodies.ts, so nothing is lost.

**The voice.** QUANTANAMO talks. A thought stream set in a serif "voice" narrates what it noticed, what it is testing and why it acted. Every sentence links to the bodies and rows it refers to. At the close, it writes you a letter.

**The proof.** Long-press anything, whether a planet, a number or a sentence, and the world turns to wireframe and shows the ledger row behind it: table, value, timestamp and "light age" (how old the data is). Missing values render as **"no signal"**: a hatched void with a static hiss, never a guess. Honesty *is* the aesthetic.

### Emotional arc (what should make David feel something)

| Beat | Moment | Feeling |
|---|---|---|
| 1. **Arrival** | First Light: the void, one low tone, NAV condensing out of dust | Awe, "this is mine" |
| 2. **Orientation** | The Orrery settles; the island capsule says the one thing that matters | Calm, "am I okay?" answered in 2 seconds |
| 3. **Tension** | A planet near the horizon trails embers; the drone rises | Alertness, honest stakes |
| 4. **Understanding** | Tap → fly in → the lot's biography, narrated in QUANTANAMO's words | Trust, "it knows what it's doing" |
| 5. **Reckoning** | Ghosts of the passes, killed hypotheses as supernova remnants | Respect, because it shows its misses |
| 6. **Release** | Nightfall: the sky dims, the day plays as a short chord, a letter arrives | Warmth, ritual, the "make me cry" beat |
| 7. **Legacy** | Chronoscope: replay from Day One as the memory sky fills with stars | Pride in the journey, whether up or down |

The cry moment is not a number going up. It is **watching the whole journey replay from the first trade**, narrated in its own past words, as the sky fills with every decision it ever made, wins and losses alike, and then landing on today with "Still here. Still learning." *(Only when it's true. The letter is generated from the stored record, never invented.)*

---

## 2. Signature moments (18)

Each entry lists what you see and do, the data behind it (marked **[STORED]** if it exists today or **[NEED]** if it must be added; see §5), the technique, the iPhone budget and references.

**Global iPhone budget (iPhone 13 and newer, Safari 26):**
- 60 fps target, with 30 fps floor before regressing.
- DPR max 2 (1.5 on regress).
- At most 120 draw calls on the home scene and at most 150k GPU particles on WebGPU (30k on the WebGL2 fallback).
- At most 80 MB of GPU textures, a JS heap under 120 MB, and first interactive under 2.5 s on 4G.
- The 3D bundle is lazy-loaded after the island capsule and NAV text have painted as HTML.

### M1. First Light (arrival)
- **See and do:** A black screen. One 55 Hz tone swells. NAV assembles out of drifting dust (MSDF glyphs reversed from a dissolve). The three stars ignite in order of last activity, then the camera eases back to the Orrery. Any tap skips it. It plays in full once per day; later opens get a 300 ms fade.
- **Data:** account_snapshots.total_value and observed_at [STORED]. Per-steward NAV from desk_public_bundle [STORED]. Last steward activity from agent_runs.created_at [STORED]. If the snapshot is over 15 minutes old during market hours, the digits render dim, with "light age 47m" beneath.
- **Technique:**
  - troika-three-text MSDF glyphs, using the Codrops "Gommage" TSL dissolve in reverse.
  - A GPGPU particle field: compute shader on WebGPU, FBO ping-pong on WebGL2.
  - Web Audio oscillator plus filter envelope, only if sound was enabled in an earlier session (autoplay policy).
- **Budget:** at most 1.2 s to finished, 60k particles, one draw call for the particles and one for the text.
- **Refs:** https://tympanus.net/codrops/2026/01/28/webgpu-gommage-effect-dissolving-msdf-text-into-dust-and-petals-with-three-js-tsl/ · https://www.awwwards.com/case-study-for-lusion-by-lusion-winner-of-site-of-the-month-may.html

### M2. The Orrery (home)
- **See and do:** Three systems float in a slow parallax. Pinch or scroll zooms into one system, drag orbits, and double-tap returns home.
- **Each planet encodes:**
  - Orbit radius = distance to stop.
  - Mass (size) = position value.
  - Surface color = unrealized P/L sign, with saturation = magnitude.
  - Atmosphere pulse rate and brightness = today's change.
  - Rings = ratchet stage: none, one ring = line at cost (+8%), two = trailing at 93% (+12%), a split ring = half sold (+20%).
  - Earnings holds carry a small moon whose orbit closes as the report date nears, with the number of days etched on it.
  - Planets orbit at a speed proportional to days held (older means slower and more settled). This is a real value, not ornament.
- **Data:**
  - Lots, marks, size and invalidation price [STORED] (v_open_lot_marks, v_exposure_lots, position_episodes).
  - Earnings dates [STORED] (v_earnings_sheet).
  - Day change needs a per-lot prior official close [NEED: lot_daily_marks].
  - Ratchet stage is computed by the steward but not persisted [NEED: lot_risk_state.ratchet_stage plus the transition log].
- **Technique:**
  - r3f with WebGPURenderer (r3f v10 beta behind a flag; stay on v9 + WebGL2 until v10 is stable). Planets are one InstancedMesh with per-instance attributes (radius, hue, pulse, ring stage).
  - A custom TSL node material for the atmosphere: fresnel rim plus a noise band animated by pulse.
  - Rings are one instanced torus with segment masks.
  - drei CameraControls with damped orbit, and drei PerformanceMonitor plus AdaptiveDpr.
  - Postprocessing: selective bloom (luminance-thresholded), mild chromatic aberration only at the edges, and a vignette.
- **Budget:** at most 40 draw calls; bloom at half resolution; the whole scene under 4 ms of GPU time on an A15.
- **Refs:** https://r3f.docs.pmnd.rs/next/webgpu/overview · https://threejs.org/manual/pages/webgpurenderer.html · https://drei.docs.pmnd.rs/performances/performance-monitor · https://threejsresources.com/guides/mobile-performance

### M3. The Horizon (stop line as event horizon)
- **See and do:** The stop ring is a thin luminous band that lenses the starfield behind it. A planet within 2% of its line grows an ember tail streaming toward the horizon, and within 1% the horizon reddens and pulses at that planet's angle. If a mark crosses the line, the planet visibly "goes through" with a ripple, and stays dimmed outside the ring until the sale is filled and recorded.
- **Data:**
  - Mark vs invalidation price [STORED].
  - invalidation_breach_sightings and v_invalidation_breaches [STORED].
  - Intraday low vs line [NEED: lot_daily_marks.low, so "closest approach today" is real; MCO's 0.13% near-miss would show as a scar on the ring].
- **Technique:** A screen-space lensing pass (TSL: offset UVs by a radial function around the ring), plus GPU particle emitters seeded per near-line instance. Breach scars are stored as ring texture stamps (a 1D texture of 512 angles).
- **Budget:** one fullscreen pass at half resolution and at most 4k ember particles.
- **Refs:** https://tympanus.net/codrops/2025/05/05/matrix-sentinels-building-dynamic-particle-trails-with-tsl/

### M4. The Ladder (semantic zoom)
- **See and do:** One continuous gesture, the pinch, moves through six levels: **Galaxy** (three systems with NAV) → **System** (lots, cash as unlit dust, deployment ring) → **Planet** (one lot, its path) → **Day** (intraday track vs line) → **Fill** (the actual broker fill with price and time) → **Row** (the raw ledger JSON). Labels cross-fade by level, and text never scales into mush.
- **Data:** All existing tables. The Fill level uses broker_fills [STORED]. The Day level needs intraday marks [NEED: lot_intraday_marks at 5-minute resolution in regular session; optional, and shown as "no signal" until stored].
- **Technique:** A camera spline via GSAP (free) or Motion's animate on the camera; a level-of-detail switch with drei Detailed; HTML overlay labels with drei Html (occlude off, transform on) for the top 8 only.
- **Budget:** at most 16 HTML labels mounted at once, and each level change at most 600 ms.
- **Refs:** https://worrydream.com/LadderOfAbstraction/ · https://bloomberg.com/company/stories/how-bloomberg-terminal-ux-designers-conceal-complexity/

### M5. Lot Biography (fly-in)
- **See and do:** Tap a planet and the camera dives in. The planet becomes the backdrop and a vertical "life strip" rises showing:
  - Price since entry, with the line drawn as a lit floor.
  - Ratchet events as notches.
  - The earnings date as a gate.
  - Each narration entry pinned at the moment it was written, so you read QUANTANAMO's thoughts in time order.
  - Thesis, why-bought, exit plan and "what would make me wrong".
  
  Swipe down to return, with the camera tracing back along the same path (a shared-element feel).
- **Data:**
  - broker_fills, position_episodes, position_monitor_events and theses [STORED].
  - Daily marks [NEED: lot_daily_marks].
  - Ratchet transitions [NEED: lot_risk_state_log].
  - Narration [NEED: agent_narration].
- **Technique:** View Transitions API (same-document startViewTransition on route change; cross-document in Safari 18.2+). The strip is a 2D canvas or SVG, using lightweight-charts v5 for the price pane (good on mobile, small) styled to the palette, plus Motion layout animations for the cards.
- **Budget:** the 3D renders at 30 fps while the strip is open (frameloop="demand" with invalidate on data); the strip itself under 2 ms per frame.
- **Refs:** https://developer.chrome.com/docs/web-platform/view-transitions/cross-document · https://webkit.org/blog/16967/two-lines-of-cross-document-view-transitions-code-you-can-use-on-every-website-today/ · https://tradingview.github.io/lightweight-charts/docs/migrations/from-v4-to-v5 · https://motion.dev/docs/react-layout-animations

### M6. Chronoscope (replay from Day One) — the cry moment
- **See and do:** A thin time river runs along the bottom. Drag it and the whole Orrery rewinds, with planets appearing at their entries, drifting, and either leaving through the horizon or ascending at a profit-take. Each fill gives a haptic detent and a soft tick. "Play" runs the full history in about 60 seconds, with the narration overlaying its own past sentences at the dates they were written, and a ghost SPY star tracking alongside. Closed trades fall up into the memory sky as fixed stars. It ends on today with the honest totals.
- **Data:**
  - dashboard_snapshots.payload [STORED but irregular cadence].
  - account_snapshots [STORED].
  - benchmark_closes for SPY [STORED].
  - broker_fills [STORED].
  - A clean daily book state [NEED: book_daily_state, one row per steward per session with NAV, cash, deployed %, drawdown from HWM and the lots JSON], plus agent_narration [NEED].
- **Technique:**
  - Precompute a compact replay pack (a JSON of per-day instance arrays, under 300 KB gzipped) served from the public desk worker and cached by the service worker.
  - Interpolate in a vertex shader by uniform t, so scrubbing costs zero CPU.
  - Theatre.js-style keyed camera beats at milestones (first trade, max drawdown, best trade, new HWM), all derived from data.
- **Budget:** scrub at 60 fps; under 500 KB of memory per 100 sessions.
- **Refs:** https://tympanus.net/codrops/2023/02/14/animate-a-camera-fly-through-on-scroll-using-theatre-js-and-react-three-fiber/ · https://www.awwwards.com/brunos-portfolio-case-study.html

### M7. Ghosts of the Passes
- **See and do:** Toggle "ghosts" and translucent planets appear for every candidate QUANTANAMO *passed on*, each placed where it would be now relative to a notional entry. Saves (it fell) glow soft green-white, misses (it ran) glow hollow amber. Tap one to read the pass reason and the later marks at +1, +5 and +20 sessions. A running counter reads, for example: "Passes this month: 9 saves, 4 misses, net avoided −3.1%."
- **Data:** decision_candidates, decision_marks (mark_kind and horizon_at) and v_shadow_candidates [STORED]. The pass rationale needs a consistent text field [NEED: decision_candidates.pass_reason, if not already uniform].
- **Technique:** Same instanced pipeline, with a dithered alpha material (no transparency sorting cost) and a separate instance buffer.
- **Budget:** at most 200 ghosts in one draw call.
- **Refs:** https://giorgialupi.com/data-humanism-my-manifesto-for-a-new-data-wold

### M8. The Thought Stream (the agent narrates)
- **See and do:** A slim serif ticker at the bottom of the screen, or a full pane on desktop, streams QUANTANAMO's narration line by line with a typing cadence. Proper nouns are live: tapping a ticker flies to its planet, and a number opens its proof (M16). Inline sparklines appear in the text, Tufte-style. Each line carries a type glyph:
  - ◇ observation
  - △ hypothesis
  - ○ decision
  - ✕ mistake admitted
  - ✓ test passed
- **Data:** [NEED: agent_narration]: id, steward, at, kind, text, refs jsonb (symbols, row ids), severity, source run id. The writer is the steward scripts. Today these thoughts only go to chat.
- **Technique:** A Supabase Realtime subscription on agent_narration (public view filtered to published rows), Motion text-reveal per word, and an SVG sparkline component inline.
- **Budget:** DOM only, at most 40 lines kept mounted.
- **Refs:** https://vfxvoice.com/?p=13143400 (Territory: visualizing an AI's voice and emotional state in Atlas) · https://www.edwardtufte.com/notebook/sparklines-history-by-tufte-1324-to-now/

### M9. The Nebula (mind: hypotheses, tests, lessons)
- **See and do:** Swipe up from the Orrery into the mind, a nebula of glowing gas.
  - Hypotheses are protostars.
  - A test running on held-out data is a collapsing core.
  - A **survivor** ignites into a star with its edge shown as luminosity.
  - **Killed** ideas leave a supernova remnant labelled with the cause of death.
  - Paper strategies (Wednesday onward) are accretion disks whose ring count grows with each paper signal, and whose color tracks the paper P/L.
  
  Lessons connect as filaments between the hypotheses they came from.
- **Data:** strategy_tests (status, deflated_sharpe, failure_reason, autopsy), research_lessons, research_queue, graph_nodes/graph_edges, quantanamo_paper_signals and active_playbook_rules [all STORED]. Paper P/L per rule [NEED: paper_rule_daily (rule_id, session_date, signals, paper_return, cumulative)].
- **Technique:** Volumetric-looking nebula from about 40k additive particles (WebGPU compute curl noise), with stars as instanced sprites. A force layout precomputed server-side (d3-force-3d in a worker) so the phone does no physics.
- **Budget:** 40k particles on WebGPU (8k on WebGL2) and at most 25 draw calls.
- **Refs:** https://www.youtube.com/watch?v=iO-P2gEuOUc (60k TSL particles) · https://refikanadol.com/works/machine-hallucinations-sphere/

### M10. Nightfall (the daily close ritual)
- **See and do:** At 4:10pm ET (1:10pm PT) the sky color temperature drops, the stars dim and the day plays as a short chord: each lot is one note, with pitch from its day change and loudness from its weight. Then the **letter** fades in, set in Instrument Serif: "Dear David —" followed by today in 120–200 words (what moved, what I did, what I'm worried about, what I'm testing). It is signed, with the day's honest numbers below. One tap saves a share card image.
- **Data:** [NEED: daily_letter (steward, session_date, body, numbers jsonb, generated_from run_id)]. Numbers are bound from book_daily_state [NEED], never typed by hand.
- **Technique:**
  - CSS/WebGL color grading, interpolating a LUT uniform.
  - Web Audio additive synth.
  - Declarative Web Push to the installed PWA: "Nightfall letter is in."
  - Share card rendered with an OG image route (next/og) from the same data.
- **Budget:** chord under 6 s; push payload under 4 KB.
- **Refs:** https://webkit.org/blog/16535/meet-declarative-web-push · https://developer.apple.com/design/human-interface-guidelines/live-activities/

### M11. The Island (one living capsule)
- **See and do:** A black capsule at the top of the screen shows **the single most important thing right now**, and morphs between states with spring physics:
  - "MCO 0.4% from line"
  - "ORCL earnings in 2h · hold seat 2/2"
  - "Order pending: buy 12 VEEV"
  - "Market closed · next open 6:30 PT"
  
  Tap to expand it into the full alert list.
  
  Native Live Activities are impossible for a web app, so the iOS alternatives are:
  - (a) this in-app island;
  - (b) Badging API: the home-screen icon badge = number of lots within 2% of their line;
  - (c) Declarative Web Push for breaches and fills.
- **Data:** v_open_lot_marks, trade_intents and broker_execution_attempts, v_earnings_sheet, us_equity_market_calendar [STORED]. A priority function lives in lib.
- **Technique:** Motion layout animation on a single element (border-radius plus width springs), and navigator.setAppBadge in standalone mode.
- **Budget:** DOM only, under 1 ms.
- **Refs:** https://developer.apple.com/documentation/widgetkit/dynamicisland · https://webkit.org/blog/14112/badging-for-home-screen-web-apps/

### M12. The Reactor (deployment and risk)
- **See and do:** Around the QUANTANAMO star sits a reactor dial:
  - The lit arc = % deployed.
  - A green band shows the 60–80% target; above 90% is a red-hatched no-go zone.
  - **8 sockets** for the max lots and **2 gold sockets** for earnings-hold seats, filled or empty.
  - A thin "risk budget" meter (10%) shows how much open risk-to-stop is used.
  - The starter-cap figure (drawdown-scaled, about $452) appears as a small etched number that shrinks visibly when drawdown deepens.
- **Data:** active_playbook_rules and desk_rules [STORED], v_exposure_usage and v_sizing_cap_breaches [STORED], cash from account_snapshots [STORED]. Open risk-to-stop per lot = (mark − line) × qty, derived.
- **Technique:** A custom SDF ring shader (one quad) and HTML numerals in Geist Mono tabular.
- **Budget:** 1 draw call.
- **Refs:** https://cargocollective.com/inkspot/Elite-Dangerous-Designing-a-Diegetic-Interface-for-Complex-In-Game

### M13. Heartbeat (sonification, opt-in)
- **See and do:** A sound toggle with a waveform glyph. When it is on:
  - A quiet ambient pad plays whose **harmony follows drawdown from the high-water mark**: a consonant major at a new HWM, gradually detuned and minor deeper in drawdown.
  - Each live lot is a soft voice panned by its orbit angle and filtered by distance to line, so names near the line sound brighter and closer.
  - Fills play a bell (buy: rising fifth; sell: falling fourth).
  - Hidden by default; never autoplays (iOS requires a gesture; also unlock for the silent switch).
- **Data:** book_daily_state.drawdown [NEED], plus lot marks and lines [STORED].
- **Technique:** Raw Web Audio (AudioContext, OscillatorNode, BiquadFilter, StereoPanner, ConvolverNode with a 1 s impulse). Tone.js is optional at about 150 KB, so prefer raw.
- **Budget:** at most 12 voices and under 3% CPU.
- **Refs:** https://medium.com/cuinfoscience/sounds-of-a-volatile-stock-market-39ba135faa63 · https://www.sonification.com.au/markets/intraday.html · https://twotone.io/ · https://github.com/tonejs/tone.js/wiki/Autoplay

### M14. Touch you can feel (haptics)
- **See and do:** Haptic events:
  - Detents on the Chronoscope at each fill.
  - A tick when the camera locks onto a planet.
  - A double-tick when a near-line planet is selected.
  - A long buzz pattern (Android) on breach.
- **Data:** none beyond what is on screen.
- **Technique:** On iOS, the tappable elements themselves are styled input[type=checkbox][switch] controls, so a *direct* tap fires the Taptic Engine. Since iOS 26.5, programmatic .click() no longer fires it, so scrub detents on iOS fall back to sound ticks. Android uses navigator.vibrate patterns.
- **Budget:** n/a.
- **Refs:** https://github.com/lochie/web-haptics/issues/41 · https://github.com/KemalEmirhan/browser-haptic/

### M15. Command Orb (Cmd-K that answers)
- **See and do:** Cmd-K (or pull down on the phone) opens a glass orb. Typing "MCO", "why did you sell AVAV" or "worst trade" jumps to the planet, shows the narration lines and fills behind it, or flies the Chronoscope to that date. It matches search over stored text; there is no generative answer in the browser, so it cannot make anything up.
- **Data:** agent_narration [NEED], theses, research_lessons, decision_candidates [STORED].
- **Technique:** Postgres full-text search via the public desk API (tsvector on narration and lessons), with cmdk-style keyboard navigation and a liquid-glass orb (backdrop-filter plus SVG displacement).
- **Budget:** results in under 150 ms p95.
- **Refs:** https://linear.app/now/how-we-redesigned-the-linear-ui · https://www.raycast.com/blog/a-fresh-look-and-feel · https://liquidglassdesign.com/blog/liquid-glass-css-svg

### M16. The Truth Layer (provenance on long-press)
- **See and do:** Long-press any number, planet or sentence and the scene desaturates into wireframe. A panel shows **source table, row id, value, observed_at, light age, writer (steward or run)**. A "Show me" link opens the raw JSON at the Row level of the Ladder. Missing data appears everywhere as **NO SIGNAL**, drawn as a hatched void with faint static noise (and a hiss if sound is on).
- **Data:** every view needs a provenance envelope [NEED in the API contract: {value, source, row_id, observed_at} per field in desk_public_bundle].
- **Technique:** A global context in packages/contracts carries provenance alongside each value; a wireframe toggle via material override; a CSS hatch pattern.
- **Budget:** n/a.
- **Refs:** https://www.edwardtufte.com/ (integrity principles) · https://observablehq.com/documentation/notebooks/

### M17. Triple Star (the three minds side by side)
- **See and do:** From Galaxy level, a "compare" gesture (two-finger swipe) lines up the three systems as small multiples with the same scale:
  - Return since start
  - Max drawdown
  - Hit rate
  - Current deployment
  
  ODDSBORNE planets orbit by days to resolution and glow by implied probability vs entry. BANDIT comets have tail length = 24-hour volatility and are denominated in SOL, labelled clearly.
- **Data:** pm_positions/pm_pnl, meme_positions/meme_pnl, v_steward_scorecard and v_steward_trend [STORED]. A per-steward daily NAV series [NEED: part of book_daily_state].
- **Technique:** Shared scene graph with three camera viewports (one renderer, scissor test).
- **Budget:** 3 viewports at reduced DPR.
- **Refs:** https://www.gdcvault.com/play/1023460/ (Destiny interface)

### M18. Home Screen Presence (PWA)
- **See and do:**
  - "Add to Home Screen" opens it full-bleed with no browser chrome.
  - The icon badge = number of lots near the line.
  - Push alerts for fills, breaches and Nightfall.
  - Offline, it opens to the last cached sky with a clear banner: "Offline · sky as of 3:58pm PT."
  - A daily "widget-like" OG image of the Orrery, usable as a lock-screen wallpaper via an iOS Shortcut that pulls the image URL each morning.
- **Data:** the same bundle.
- **Technique:** Web app manifest, a service worker (stale-while-revalidate for the bundle, cache-first for assets), Declarative Web Push and the Badging API.
- **Budget:** service worker under 30 KB; offline shell under 400 KB.
- **Refs:** https://progressivewebapps.com/platforms/ios-safari/ · https://znovastudio.com/insights/pwa-iphone-capabilities

---

## 3. Visual system

### 3.1 Palette (OKLCH-tuned on a near-black, perceptual)
| Token | Hex | Use |
|---|---|---|
| void | #05060A | sky background |
| deep | #0B0E16 | panels, the island |
| hairline | #1C2230 | rules, grid |
| starlight | #E8ECF4 | primary text |
| dust | #8A93A6 | secondary text |
| aurora (gain) | #3DF5A7 | profit, saves |
| ember (loss) | #FF5A4E | loss, breach |
| horizon (line) | #FFB547 | stop rings, near-line warnings |
| ion (info) | #7AA2FF | links, selection |
| nosignal | #3A3F4B, 45° hatch | missing data |
| QUANTANAMO star | #5CE1E6 | steward identity |
| ODDSBORNE star | #B18CFF | steward identity |
| BANDIT star | #FF6AD5 | steward identity |

Rules:
- Gain and loss are never color-only. Gain also means an upward shape and a solid fill; loss means a downward shape and a hollow fill (deuteranopia-safe).
- Bloom applies only to emissive values above 1.0, and only things carrying data emit.
- The light theme is "Daylight", the same system inverted for Nightfall-off days. It is optional.

### 3.2 Type (all free for commercial use)
- **Geist Sans** (Vercel, SIL OFL 1.1): UI and labels.
- **Geist Mono** (OFL 1.1): every number, with font-variant-numeric: tabular-nums slashed-zero.
- **Instrument Serif** (Instrument, OFL 1.1): QUANTANAMO's voice (Thought Stream, the letters, lot biographies). The serif *is* the agent.
- **Departure Mono** (Helena Zhang, OFL 1.1): micro HUD labels in the 3D scene (light age, row ids), at 11px only.
- **Geist Pixel** (OFL): the "NO SIGNAL" badge and boot glyphs.
- In-scene 3D text is MSDF via troika-three-text, generated from the same fonts.

### 3.3 Motion
| Curve | Value | Use |
|---|---|---|
| arrive | cubic-bezier(0.16, 1, 0.3, 1), 420–700 ms | panels, letters, island expand |
| depart | cubic-bezier(0.7, 0, 0.84, 0), 240 ms | dismissals |
| camera | cubic-bezier(0.65, 0, 0.35, 1), 900–1400 ms | flights between Ladder levels |
| spring-ui | Motion spring {stiffness: 420, damping: 38, mass: 0.9} | island, cards |
| spring-body | {stiffness: 120, damping: 20} | planet re-placement when marks update |
| breathe | sin, 4 s period at rest, scaled by day change | atmosphere pulse |

Other rules:
- prefers-reduced-motion means no camera flights (cuts plus cross-fade), no particles and a static Orrery render.
- Lenis is used only on long text pages (letters archive, research), never inside the canvas.

### 3.4 Sound palette (all synthesized, no samples, so it costs no bandwidth)
- **Boot:** 55 Hz sine plus a 110 Hz sub, 2 s swell.
- **Lock-on:** 1.2 kHz sine blip, 40 ms, −24 dB.
- **Fill:** bell (FM, ratio 3.5) as a rising fifth for buys and a falling fourth for sells.
- **Near-line:** a filtered noise drone whose cutoff rises as distance shrinks.
- **Breach:** a low two-note minor second, once only.
- **Nightfall:** additive chord, one partial per lot.
- **No signal:** pink noise at −40 dB while a missing value is focused.
- Master −18 LUFS, a soft limiter, always opt-in, and the setting persists.

### 3.5 Haptics
- Tap: iOS switch tick, Android 10 ms.
- Lock-on: tick.
- Near-line select: tick, 80 ms, tick (Android [10,80,10]; on iOS a single tick plus sound).
- Breach push: system notification vibration.
- Scrub detent: Android 8 ms; iOS sound-only (see M14).

---

## 4. Implementation workstreams (disjoint file ownership)

Each workstream gets a branch and a PR. The shared contract is decided first (WS1 publishes types in packages/contracts/src/orrery.ts **on day one**; others code against it with fixtures). No workstream edits another's files. Integration happens only in WS4's route files.

### WS1 — Honest Data (backend and contract)
- **Owns:**
  - supabase/migrations/2026121[6-9]*_orrery_*.sql (new files only).
  - packages/contracts/src/orrery.ts.
  - The steward writer changes under stewards/** that emit narration, letters, risk state and daily marks.
  - The public desk worker's bundle builder for the new orrery and replay endpoints under workers/**, limited to new files plus a single route registration.
- **Delivers:** the tables in §5, public read views granted to desk_public_reader (read-only, no widening beyond the new views), /api/desk/orrery (current), /api/desk/replay (pack) and /api/desk/search (FTS). Each field carries a provenance envelope. Backfill daily marks from Robinhood historicals, Stooq and Yahoo for every lot since the first fill.
- **Accept when:**
  - The migrations are additive only and applied by hand.
  - v_ledger_integrity stays clean.
  - The replay pack for the full history is under 300 KB gzipped.
  - Every number in /api/desk/orrery has source and observed_at.
  - A test proves missing values serialize as null with reason, never 0.
  - The steward writes at least one narration row per scan and one daily letter per session.

### WS2 — Orrery Engine (3D world)
- **Owns:** apps/dashboard/app/orrery/scene/** and apps/dashboard/lib/orrery/** (pure mapping functions plus tests). It retires app/terminal/field-canvas.tsx, field-view.tsx and mind-canvas.tsx, deleting them only in its final PR after WS4 swaps the route.
- **Delivers:** M2, M3, M4 (camera and LOD), M7, M9 and M17 scene graphs; the instance attribute pipeline; Ladder camera rig; PerformanceMonitor regress tiers (Ultra on WebGPU, High WebGL2, Low static render).
- **Accept when:**
  - The lib/orrery mapping is unit-tested: radius = distance to stop, matching today's fieldPlacement; unmarked lots render as no-signal; ratchet ring count is correct for each stage.
  - Real-iPhone 13 trace: 55+ fps median on home and no tab reload after 10 minutes.
  - Draw calls are at or below budget.
  - Reduced-motion path works.

### WS3 — Shaders and Light (materials, post, particles)
- **Owns:** apps/dashboard/app/orrery/shaders/** (TSL node materials plus GLSL fallbacks) and apps/dashboard/app/orrery/post/**.
- **Delivers:** the atmosphere material, ring and reactor SDFs, horizon lensing pass, ember emitters, GPGPU particle system (compute on WebGPU, FBO on WebGL2) for First Light and the Nebula, the Nightfall LUT grade, and the wireframe/truth override.
- **Interface:** materials exported as factories taking typed uniforms; no data fetching.
- **Accept when:**
  - Each effect has a standalone demo route under /orrery/lab (owned by WS3).
  - The GPU timer on an A15 is within budget.
  - The WebGL2 fallback renders visually equivalent within tolerance.
  - No texture is above 2k, and all are KTX2.

### WS4 — Shell, Voice and Story (2D UI, routes, narrative)
- **Owns:**
  - apps/dashboard/app/(desk)/**.
  - apps/dashboard/app/terminal/public-shell.tsx and command-palette.tsx.
  - apps/dashboard/app/globals.css.
  - apps/dashboard/app/orrery/ui/**, apps/dashboard/app/orrery/page.tsx and layout.tsx.
  - Font loading.
  - A new apps/dashboard/app/design/tokens.ts.
- **Delivers:** M1 orchestration (HTML-first NAV, then the scene), M5 Lot Biography, M6 Chronoscope UI, M8 Thought Stream, M10 Nightfall letter view and share card, M11 Island, M12 numerals, M15 Command Orb and M16 Truth panel; View Transitions; the type and palette tokens.
- **Accept when:**
  - Lighthouse mobile performance is 85 or higher for the HTML shell.
  - The Island priority function is unit-tested.
  - Every rendered number comes through a <Num provenance> component (lint rule: no raw numbers in JSX in orrery/ui).
  - Long-press works on touch and Alt-click works on desktop.
  - The letter view shows "No letter today (not stored)" when none exists.

### WS5 — Senses and Presence (sound, haptics, PWA, push)
- **Owns:** apps/dashboard/lib/sense/** (audio engine, haptics), apps/dashboard/public/manifest.webmanifest, apps/dashboard/public/sw.js, apps/dashboard/app/api/push/** and icon assets.
- **Delivers:** M13 Heartbeat, M14 haptics, M18 PWA, Declarative Web Push subscribe and send (fills, breaches, Nightfall), and the Badging API.
- **Accept when:**
  - Audio never starts without a gesture and survives the iOS silent switch.
  - The audio CPU is under 3%.
  - The haptic switch tick fires on direct tap on an iOS 26.5+ device.
  - Push arrives on an installed iPhone PWA within 60 s of a fill row.
  - Offline launch shows a cached sky with a dated banner.

### WS6 — Chronoscope Data Engine (replay math) *(optional split from WS1 if parallelism is needed)*
- **Owns:** apps/dashboard/lib/chronoscope/** and tools/replay-pack/** (builder CLI plus tests).
- **Delivers:** a deterministic replay pack from book_daily_state, fills and benchmark_closes; milestone detection (first trade, HWM, max DD, best and worst trade) from data; and interpolation helpers WS2 consumes.
- **Accept when:**
  - Golden tests on a fixture history.
  - The pack equals the ledger for 10 randomly sampled days.
  - Milestones have no hard-coded dates.

**Merge order:** WS1 contract → (WS2, WS3, WS5, WS6 in parallel against fixtures) → WS4 integration → delete the legacy field. The desk merge checklist applies to all of them: clean PRs only, merge pinned to the head sha, migrations applied by hand, and no new grants to worker roles.

---

## 5. Data the backend must store to make it honest

Already stored and usable: account_snapshots (total, cash, buying power), position_episodes, broker_fills, v_open_lot_marks, invalidation_breach_sightings, decision_candidates and decision_marks, strategy_tests (with failure_reason, autopsy, deflated_sharpe), research_lessons, research_queue, quantanamo_paper_signals, benchmark_closes (SPY), v_earnings_sheet, active_playbook_rules and desk_rules, agent_runs, dashboard_snapshots (irregular payload), pm_* and meme_* tables, graph_nodes and graph_edges.

**Must add (additive migrations):**

1. **lot_daily_marks**: lot_id/position_episode_id, symbol, session_date, open, high, low, close (official), prev_close, day_change_pct, source, fetched_at. *Drives:* day pulse, closest approach to line, biography strip, Chronoscope.
2. **lot_intraday_marks** (optional): lot_id, ts (5-minute, regular session), price, source. *Drives:* the Day level of the Ladder. Shown as no signal until it exists.
3. **lot_risk_state** plus **lot_risk_state_log**: lot_id, ratchet_stage (0 initial, 1 at cost, 2 trailing 93% of high, 3 half sold), line_price, line_reason (structural/cost/trail), high_water_price, risk_to_stop_usd, is_earnings_hold, seat_index, changed_at, plus a log row for each transition. *Drives:* rings, reactor sockets, notches on the biography.
4. **book_daily_state**: steward, session_date, nav, cash, deployed_pct, hwm, drawdown_pct, open_lots jsonb (id, symbol, qty, mark, line, stage), realized_pnl_day, spy_close. *Drives:* Chronoscope, Heartbeat harmony, Triple Star, Nightfall numbers.
5. **agent_narration**: id, steward, at, kind (observation/hypothesis/decision/mistake/test_result/blocker), text, refs jsonb (symbols, table, row ids), severity, run_id, published bool. *Drives:* Thought Stream, biography annotations, Command Orb, Chronoscope voice-over.
6. **decision_timeline**: id, steward, at, symbol, action (consider/pass/buy/trim/exit/hold/move_line), reason, rule_ids, candidate_id, fill_id. This unifies events that are scattered today. *Drives:* time river detents, ghosts, biography.
7. **daily_letter**: steward, session_date, body, numbers jsonb (bound from book_daily_state), run_id, published_at. *Drives:* Nightfall.
8. **paper_rule_daily**: rule_id, session_date, signals_n, paper_return, cumulative_return, holdout_flag. *Drives:* accretion disks in the Nebula.
9. **decision_candidates.pass_reason** (normalized text) and **later-mark horizons** at +1, +5 and +20 sessions guaranteed in decision_marks. *Drives:* Ghosts and the save/miss counter.
10. **Provenance envelope** in the public bundle: {value, source_table, row_id, observed_at, writer}. This is an API contract change, not a table.
11. **push_subscriptions**: endpoint, keys, created_at, scopes (fills/breaches/nightfall). Private, never in the public bundle.
12. **narration_fts**: a tsvector generated column or index on agent_narration.text, research_lessons.summary and theses for the Command Orb.

Rules:
- No backfill may invent values. Where history cannot be reconstructed from Robinhood, Stooq, Yahoo or EDGAR, the row is absent and the UI shows NO SIGNAL for that date.
- Every new view respects the grant rules: read-only for desk_public_reader, nothing new for oddsborne_worker or bandit_worker, and no self-referencing row types.

---

## 6. What "done" feels like

David opens his phone at 1:11pm PT. The island reads "Nightfall letter is in." He taps, and the sky dims. Eight soft notes play the day (two bright, one low). The letter says what happened in plain words with the honest numbers. He swipes up, drags the time river back to the first trade, and watches every decision bloom and settle into stars, narrated in the agent's own words from the day it made them. He long-presses one number just to check, and it shows the exact ledger row. That is the moment.
