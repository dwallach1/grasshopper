# ORRERY v2 — Research dossier

*Companion to [UX_BIBLE_V2.md](./UX_BIBLE_V2.md) · compiled 2026-12-14 by QUANTANAMO for David Wallach*
*Every source below was opened or searched on 2026-12-14. Quotes are short and attributed; numbers are the source's own.*

This dossier answers one question: **what does the best product and real-time-visual work of 2025–2026 actually do, and what can we steal for a phone-first desk where an AI trades real money?** It is organised by theme. Each entry ends with **Steal**: the concrete technique the bible uses.

---

## 0. The top 10 findings (read these if nothing else)

1. **WebGPU on iPhone is fast per frame but very slow to start.** A team that moved a three.js game to WebGPURenderer measured, on an iPhone 15 Pro Max in Safari: 60 fps held, but **6–13 s to first frame on WebGPU and up to 27 s on the WebGL2 fallback**, versus about 0.5 s on the classic WebGLRenderer; CPU per frame was 1.5–1.7× classic. They went back to WebGL. → Our phone hero must be **one hand-written WebGL2 shader that compiles in milliseconds**, not a node-material scene. https://blitzwreck.com/devlog/destruction-cars-why-we-stayed-on-webgl/ · corroborated by a desktop benchmark (WebGPURenderer r187: 1.7× CPU, 2.2× first-frame time; instancing recovers it) https://3d-asset.com/guides/threejs-webgpurenderer-vs-webglrenderer-benchmark/
2. **Linear's 2026 refresh: "Don't compete for attention you haven't earned" and "Structure should be felt not seen."** Navigation dimmed "a few notches", icons reduced and shrunk, separators softened, palette moved from cool blue-grey to a warmer, less saturated grey tuned by hue/chroma/lightness tokens. https://linear.app/now/behind-the-latest-design-refresh
3. **Linear built its own Liquid Glass "with a ProKit philosophy":** blur base, subtle structural gradient, a specular highlight computed from the **SDF of the rounded rect → normal map → light**, layered with Plus Lighter, from a light source that moves as you scroll and tap. Consumer gloss rejected in favour of "purpose-built, disciplined, designed for sustained focus." https://linear.app/now/linear-liquid-glass
4. **Agent UI is delegation, not chat: "When the user is absent, the re-entry summary matters more than the stream," and "the log becomes a [record]."** Anti-patterns: approval fatigue, "chat log as audit trail." Results should "lead with the footprint of the work rather than a narration of it." https://www.setproduct.com/blog/ai-agent-ui-design-patterns
5. **Devin's "video player" — scrub every action the agent took, step by step, grouped by plan — is "the future."** That is the Tide: our time scrubber over every fill, line move and thought. https://featureorfuture.substack.com/p/cognition
6. **Thinking should be visible but collapsed; narrations are "brief, easy to understand statements that describe the current activity," chronological, unchanged after completion; for dashboards (where the answer is not the primary content) consider showing thinking expanded.** https://cloudscape.design/gen-ai/patterns/thinking/
7. **Tufte: "Data graphics should have the resolution of typography" — sparklines everywhere a word can be; "design minimization, not data minimization"; "max[data], min[design]."** https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/
8. **Motion should be fast, purposeful, interruptible and frequency-aware:** ease-out, usually under 300 ms; never animate keyboard-initiated actions ("Raycast has no animations and it feels right"); animate transform/opacity only; WAAPI/CSS when the main thread is busy. Rauno: high-frequency, low-novelty actions (command menus, context menus) appear without motion; gestures keep momentum and are interruptible mid-flight. https://emilkowal.ski/ui/great-animations · https://rauno.me/craft/interaction-design
9. **The Dynamic Island's feel is measurable springs.** An open-source fit to the iOS simulator gives appear response 0.483 s / damping 0.62, expand 0.517 / 0.824, press-expand 0.387 / 0.792, collapse 0.479 / 0.894. We use these numbers verbatim for our Island. https://raw.githubusercontent.com/opencoredev/islandcn/main/lib/island/motion.ts · Apple, "Animate with springs" (WWDC23): springs start from the gesture's velocity https://developer.apple.com/videos/play/wwdc2023/10158/
10. **The award winners are restrained where it counts and lavish in one place.** Site of the Year 2025 (Lando Norris, OFF+BRAND) used one thread — the helmet — through the whole site with Rive motion and 3D helmet moments; Igloo Inc (SOTY 2024) renders even its UI text in WebGL via SDF offsets, uses chromatic aberration only on transitions, and measured performance continuously in-browser on low-end devices. Bruno Simon: "performance is the real constraint on creativity," and sound "is also a powerful UX tool." → one signature visual, everything else quiet. https://rickcreates.com/r/2025-11-20-lando-norris · https://techstartup.directory/awards/awwwards/2025/ · https://webgpu.com/showcase/igloo-inc-procedural-crystals/ · https://www.awwwards.com/igloo-inc-case-study.html · https://www.awwwards.com/brunos-portfolio-case-study.html

---

## 1. Product craft: Linear, Vercel, Raycast, Arc/Dia, craft essays

**Linear — "A calmer interface for a product in motion" (Mar 12 2026).** Principles: *Don't compete for attention you haven't earned* (sidebar dimmed, tabs compact, fewer/smaller icons, no colored team-icon backgrounds); *Structure should be felt not seen* (fewer separators, rounded and lower-contrast borders). Palette shifted warmer but "go too warm … and the interface risks looking muddy." They built an in-app dev toolbar with feature-flag A/B and a color tool exposing hue/chroma/lightness per token, exported as JSON to Figma. "If most people don't immediately notice what changed, that's probably a good sign." https://linear.app/now/behind-the-latest-design-refresh
**Steal:** LCH/OKLCH token pipeline with a live in-app tuner; dim chrome; hairlines at low contrast; a ?flag dev bar to flip v1/v2 in screenshots.

**Linear — "How we redesigned the Linear UI (part II)" (2024).** Cohesive, timeless UI; theme generation in LCH from a base + accent + contrast. https://linear.app/now/how-we-redesigned-the-linear-ui
**Steal:** three inputs (base, accent, contrast) generate the whole palette.

**Linear — "A Linear spin on Liquid Glass" (Oct 21 2025).** Aqua vs ProKit framing; glass rebuilt from an SDF normal map with a moving physical light; custom tab bar. https://linear.app/now/linear-liquid-glass
**Steal:** our tab bar and Island use "ProKit glass": blur + hairline + SDF-ish specular driven by a CSS custom property updated on scroll — no SVG displacement on iOS.

**Paco Coursey** (Linear webmaster; previously built Vercel's design system, site and dashboard) — "experimenting with magical details in user interfaces." https://paco.me/
**Vercel Geist** — Geist Sans, Geist Mono, Geist Pixel; OFL. https://vercel.com/font · https://github.com/vercel/geist-font
**Steal:** Geist Sans (UI) + Geist Mono (all numerals, tabular) as the type spine.

**Raycast — "The New Raycast" (May 14 2026).** "Every pixel is new," Liquid Glass "used in tasteful ways to enhance the functional nature of a launcher"; built their own indexer "to hit our bar for responsiveness." Earlier: "A fresh look and feel" (2022). https://www.raycast.com/blog/the-new-raycast · https://www.raycast.com/blog/a-fresh-look-and-feel
**Steal:** responsiveness is the aesthetic; Cmd-K opens with zero animation.

**Arc / Dia.** Arc is being sunset Dec 22 2026; Dia carries "Arc's greatest hits" into an AI browser. Lesson: the beloved craft product lost to the product whose AI was useful. https://arc.net/ · https://techcrunch.com/2025/11/03/dias-ai-browser-starts-adding-arcs-greatest-hits-to-its-feature-set/
**Steal:** delight never substitutes for usefulness; every flourish here encodes data.

**Emil Kowalski — "Great Animations."** Natural (springs), fast (ease-out, < 300 ms), purposeful (consider frequency), performant (transform/opacity; WAAPI/CSS off main thread — Vercel's tab indicator dropped frames until moved to CSS), interruptible, accessible (prefers-reduced-motion → opacity only), "feel right" (Sonner uses slower ease for elegance). https://emilkowal.ski/ui/great-animations
**Rauno Freiberg — "Invisible Details of Interaction Design."** Interruptibility; gestures retain momentum and angle; actions may trigger *during* a swipe; frequency × novelty decides whether to animate; Fitts's law, magic corners, radial menus. https://rauno.me/craft/interaction-design
**Steal:** motion tokens in §6 of the bible; sheets dismiss with velocity; Tide scrub is interruptible at any frame.

## 2. Apple: Liquid Glass, Live Activities, Watch, springs

**Liquid Glass (WWDC25).** "Translucent and behaves like glass in the real world. Its color is informed by surrounding content." https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/ · materials HIG https://developer.apple.com/design/human-interface-guidelines/materials
**Live Activities / Dynamic Island HIG** — compact, minimal, expanded presentations; one ongoing thing. https://developer.apple.com/design/human-interface-guidelines/live-activities/ · https://developer.apple.com/documentation/widgetkit/dynamicisland
**Complications HIG** — "Identify essential, dynamic content that people want to view at a glance … a static complication that doesn't display meaningful data may be less likely to remain"; deep-link each complication to the most relevant area. https://developer.apple.com/design/human-interface-guidelines/complications
**Activity rings HIG** — a ring metaphor is reserved for Move/Exercise/Stand; Apple forbids reusing ring-like progress for other data. https://developer.apple.com/design/human-interface-guidelines/activity-rings
**Steal:** our glance row = complications (each number deep-links); we do **not** draw ring progress for deployment (avoid an Activity-ring look-alike) — deployment becomes a linear gauge.
**Springs** — Apple WWDC23 "Animate with springs"; measured Island springs from islandcn (see finding 9).
**ProMotion** — iOS Safari caps requestAnimationFrame at 60 Hz unless a developer flag is flipped. https://rida.dev/blog/bypassing-ios-safari-60-fps-limit
**Steal:** design for a locked 60 fps on iPhone; do not promise 120.

## 3. Hardware & OS design languages

**Teenage Engineering.** "Constraints breed invention"; "monospaced typography carries authority … precision, engineering, and technical honesty." The OP-1 puts major elements "one button press away." https://blakecrosley.com/guides/design/teenage-engineering · https://teenage.engineering/guides/op-1 · https://www.musicradar.com/reviews/teenage-engineering-op-1
**Nothing OS / Glyph Matrix** — dot-matrix type (NDot) and a 25×25 LED glyph matrix that turns notifications into pixel glyphs. https://www.androidauthority.com/nothing-os-3-hands-on-3488739/ · https://design-milk.com/the-nothing-phone-3s-glyph-matrix-turns-notifications-into-pixel-art/
**Steal:** monospace for everything numeric; a tiny dot-matrix "status glyph" set for the Island (scan running, order working, market closed) — Geist Pixel is OFL.

## 4. Real-time visuals: award sites and WebGL craft

**Awwwards Annual 2025:** Site of the Year — Lando Norris (OFF+BRAND); Developer SOTY — Messenger (abeto); Agency — Immersive Garden. https://techstartup.directory/awards/awwwards/2025/ · https://x.com/awwwards/status/2030313181676011715
**Lando Norris site** — one thread (the helmet) carried through; Rive motion graphics; scroll cinematics in Webflow. https://rickcreates.com/r/2025-11-20-lando-norris · https://www.webgpu.com/showcase/mclaren-f1-driver-lando-norris-official-website/
**Igloo Inc (SOTY 2024)** — procedural crystal growth; *entire UI in WebGL*; letter scramble by swapping SDF offsets instead of DOM relayout; VDB volume data smaller than an image; chromatic aberration reserved for scene transitions; greybox "previs" before build; continuous perf measurement on low-end devices. https://webgpu.com/showcase/igloo-inc-procedural-crystals/ · https://www.awwwards.com/igloo-inc-case-study.html
**Lusion** — pre-baked simulations in 16-bit textures, 11 keyframes for 66 frames interpolated in shader; offline-rendered video re-projected under realtime. https://www.awwwards.com/case-study-for-lusion-by-lusion-winner-of-site-of-the-month-may.html
**Bruno Simon folio-2025** — rebuilt in TSL, auto-WebGPU; palette-texture coloring for merged geometry; looped instanced grass; "performance is the real constraint on creativity"; strong case for sound. https://www.awwwards.com/brunos-portfolio-case-study.html · https://github.com/brunosimon/folio-2025
**Stripe globe** — 60,000 instanced dots in a sunflower (Fibonacci) spiral to avoid polar clumping; three layered spheres; the dots "made the globe feel alive." https://stripe.com/blog/globe · **Stripe Press 3D books** — real 3D objects driven by scroll. https://webgpu.com/showcase/3d-books-by-stripe-press/
**Codrops 2026** — TSL liquid-glass grid, MSDF "gommage" dissolve, particle trails. https://tympanus.net/codrops/2026/09/08/building-an-infinite-liquid-glass-grid-with-three-js-webgpu-and-tsl/
**Platform facts** — WebGPU on by default in Safari 26 (iOS/iPadOS/macOS/visionOS) https://threejsresources.com/webgpu/browser-support ; r3f v10 makes WebGPURenderer default, WebGL via @react-three/fiber/legacy https://r3f.docs.pmnd.rs/next/webgpu/overview ; WebGL color management (drawingBufferColorSpace = display-p3) is Baseline "newly available" since 2024-10-29 https://web-platform-dx.github.io/web-features-explorer/features/webgl-color-management/
**Steal:** one signature visual (the Waterline), analytic light in a single fragment shader, P3 output, blue-noise dither, Fibonacci/sunflower distribution for the "memory" particles, aberration only during the Tide transition.

## 5. Game HUD / UI

**Destiny — "Tenacious Design" (GDC 2016).** The UI was "a lifeless bore" months before ship; Jason Jones pushed a late overhaul that made it iconic; won AIGA/Graphis recognition. https://www.polygon.com/2016/3/17/11253908/destiny-interface-bungie-jason-jones-gdc-2016/ · http://www.cand.land/destiny · https://www.gdcvault.com/play/1023460/
**Elite Dangerous** — diegetic cockpit UI for complex systems. https://cargocollective.com/inkspot/Elite-Dangerous-Designing-a-Diegetic-Interface-for-Complex-In-Game
**Cyberpunk 2077 (GDC)** — UI tech built to support "thousands of independent UI instances." https://www.gdcvault.com/play/1034160/User-Interface-in-Cyberpunk-2077
**Death Stranding** — UI composited in linear space before tonemap; r3f recreation exists. https://mamoniem.com/behind-the-pretty-frames-death-stranding/ · https://dev.to/flagrede/how-to-reproduce-death-stranding-ui-with-react-and-react-three-fiber-cif · https://www.caseymatsumoto.com/death-stranding
**Hades** — Supergiant: "first and foremost a game design-led team"; art in service of readability. https://www.mcvuk.com/business-news/behind-the-art-of-hades-we-value-artistic-integrity-and-excellence-in-artistic-craft-at-supergiant-however-were-first-and-foremost-a-game-design-lead-team/
**Steal:** HUD rule — the most dangerous thing is always in the same place (leftmost strand, Island); status glyphs are diegetic (drawn on the water/line), not badges.

## 6. Data display & explanation

**Tufte** — sparklines, small multiples, "max[data], min[design]". (finding 7)
**Bret Victor** — "Dynamic Displays and Dynamic Data": summary & detail, slice & filter, narrative context, emotion; black-box vs open-box explanations; Ladder of Abstraction. https://worrydream.com/2014-05-06/ · https://worrydream.com/LadderOfAbstraction/
**Bloomberg Terminal UX** — "conceal complexity": density on demand. https://www.bloomberg.com/company/stories/how-bloomberg-terminal-ux-designers-conceal-complexity/ (fetch timed out on 12/14; cited from v1 research and search excerpt)
**Steal:** summary (Waterline) → detail (lot sheet) → open box (Truth panel showing the row).

## 7. Agents showing their work; trust in autonomous money

**Setproduct, 16 agent patterns** — lifecycle Intent → Plan → Execution → Checkpoint → Result → Audit; tiered gates; re-entry summary; action trail; confidence & gaps statement; anti-patterns approval fatigue and chat-log-as-audit. (finding 4)
**Devin video player** (finding 5). **Cloudscape thinking** (finding 6).
**Claude extended thinking** — visible reasoning, collapsible. https://www.anthropic.com/news/visible-extended-thinking
**OpenAI Operator** — confirmations before critical actions, user takeover. https://openai.com/index/introducing-operator · https://openai.com/index/operator-system-card/
**Cursor 3 (Apr 2026)** rebuilt around agents. https://dev.to/designstudiouiux/how-cursor-nails-ai-agent-ui-design-a-ux-case-study-ng8
**Perplexity Finance** — React + Framer Motion SPA; "monitors the book around the clock … tracking catalysts." https://gist.github.com/teradyne/9f91f5a870d62ae35bd3ef7780dbc386 · https://www.perplexity.ai/enterprise/use-cases/finance
**Robinhood Cortex Digests** — AI digests with a published methodology page (provenance). https://www.robinhood.com/us/en/support/articles/cortex-digests-methodology/ · **Robinhood Legend** — custom startup animation embeds brand in product. https://carloluetto.com/Robinhood-Legend
**Trust research** — Deloitte: trust is the main barrier to agentic AI in finance https://www.deloitte.com/us/en/about/press-room/trust-main-barrier-to-agentic-ai-adoption-in-finance-and-accounting ; Microsoft Research, "Quantifying Trust: Financial Risk Management for Trustworthy AI Agents" https://www.microsoft.com/en-us/research/publication/quantifying-trust-financial-risk-management-for-trustworthy-ai-agents/ ; EY "building trust through delegation" https://www.ey.com/en_us/insights/banking-capital-markets/ai-agents-in-banking-building-trust-through-delegation ; OSF preregistration on process- vs purpose-based transparency https://osf.io/f9uds/overview (page body did not load; title only).
**Steal:** the Constitution strip (rules visibly held), Since-you-looked re-entry summary, the action trail as a record (not chat), confidence & gaps line in every letter.

## 8. Sound & haptics

**UI SFX guide** — "The best UI sound does not ask to be noticed. It makes the interface easier to trust"; cue families (select, success, error, notification, loading loop); first decide whether the moment needs sound. https://uisfx.com/ui-sound-design
**Apple immersive sound design (WWDC23).** https://www.youtube.com/watch?v=BDO6NTvoTDU
**iOS haptics on the web** — only via a direct tap on an input switch since iOS 26.5 (from v1 research: https://github.com/lochie/web-haptics/issues/41).
**Steal:** five cues max, all opt-in, reusing lib/sense.

## 9. levelsio

levelsio's public stance (search excerpt of an X post; the post itself returned 403 to fetch): a landing that "explains the features well, has a big CTA, works on mobile" beats "flashy … transitions and gradient borders." https://x.com/levelsio/status/1970785100062130297 · his MVP method: ship fast, plain stack. https://levels.io/how-i-build-my-minimum-viable-products
**Steal:** what impresses levelsio is *speed + clarity + one wild idea that is real*. A hand-written 6 KB shader showing real money beats a 2 MB 3D scene.

## 10. Type & color

Instrument Serif — OFL 1.1 https://github.com/Instrument/instrument-serif ; Geist — OFL https://github.com/vercel/geist-font ; OKLCH + P3 practice https://uiarchives.com/blog/oklch-color-system-guide · https://blog.logrocket.com/oklch-css-consistent-accessible-color-palettes/
