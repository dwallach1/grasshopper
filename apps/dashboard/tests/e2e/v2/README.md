# WATERLINE v2 checks

The oracle plate renders the trimmed 2026-12-14 `/api/desk` snapshot so the twelve screenshot criteria can be graded before `app/(v2)` exists. It is not the product route. WS1–WS5 own the real shell, shader, selectors, lot, and Tide.

## Run

From `apps/dashboard`:

```sh
bun test lib/sense/waterline.test.ts tests/e2e/v2/oracle.test.ts scripts/perf/v2-budget.test.ts
bun scripts/perf/v2-budget.ts
bunx playwright test --config tests/e2e/v2/playwright.config.ts
```

Playwright writes stills to `docs/orrery/screens-v2/` at 393×852 @3x and 1440×900 @2x, plus `waterline-breath.webm`.

## When a route becomes real

A live test probes `ORRERY_V2_URL` (default `http://127.0.0.1:5173`) for `/?ui=v2`, `/lot/MCO`, `/tide`, `/letter/2026-12-14`, `/mind`, and `/rules`. It stays skipped until the response is OK, contains `data-orrery="v2"`, and does not contain `data-plate="ws6"`.

Regions the assertions already look for on the plate: `island`, `nav`, `today`, `peak`, `waterline`, `labels`, `constitution`, `voice`, `letter`, `rail`, `lots`, `truth`. Filaments are `.slot` with `data-symbol` and `data-slot` in left-to-right order.

## Shared types

`traced.ts` mirrors `Traced<T>` from the bible. TODO(WS3): replace it with `lib/desk-v2/types.ts` when that file lands. `layout.ts` is the same kind of stand-in for WS2's `lib/waterline/layout.ts`.

## Fonts

`fonts/` holds SIL Open Font License subsets: Geist Sans and Geist Mono (Vercel) and Instrument Serif (Instrument), used only to render this plate. Geist Mono's `ss09` set is the unslashed zero.

## Sound

`lib/sense/waterline.ts` is the §9 cue table. Sound and haptics stay off until the operator opts in. A blank id is silence. Near and breach do not repeat.
