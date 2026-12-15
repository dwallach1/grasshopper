# Sense

Sound, haptics, and the installable home-screen shell for the Orrery desk.
Every pitch, level, and badge count is computed from a value the caller passes in.
A missing value is silence, an omitted partial, or an unchanged badge. It is not a guess.

The public API is `apps/dashboard/lib/sense/index.ts`.
`SensePresence` is mounted from the root layout so the worker registers and the offline banner can paint. It does not start audio and it does not ask for notification permission.

## Opt-in

Sound and haptics default to off. The choice is stored at `localStorage['orrery.sense']` as `{ "sound": boolean, "haptics": boolean }`. Unreadable storage stays off.

```ts
const desk = bootSense(store, reducedMotion);
desk.setSound(true);   // call from the switch's change handler; this is the gesture
desk.setHaptics(true);
desk.unlockFromGesture();
```

`setSound(true)` and `unlockFromGesture` resume the `AudioContext` and set `navigator.audioSession.type` to `playback` when that API exists. Playback is what lets an opted-in Web Audio graph survive the iOS silent switch. Sound off sets the session back to `ambient` and suspends the context.

Nothing in this folder calls `HTMLElement.click()`. On iOS 26.5 a programmatic click does not tick the Taptic Engine.

`prefers-reduced-motion: reduce` skips the boot swell and shortens Nightfall (no long attack). The pad's tuning still follows drawdown, because that tuning is data, not animation.

## Harmony

Drawdown is the fraction below the high-water mark, the same quantity as `private.steward_drawdown`:

```
drawdown = max(0, 1 - nav / max(nav, hwm))
```

`drawdownFromLevels(nav, hwm)` returns null when either level is missing or not a positive finite number. A nav above the stored mark is a new high (drawdown 0).

Depth follows the in-force drawdown-scaling rule (dead band 10%, floor 40%):

| Drawdown | Quality | Stake scale | Third | Fifth |
|---|---|---|---|---|
| 0 to 10% | just major | 1 | 5/4 | 3/2 |
| 10% to 40% | passing | 1 → 0.5 | morph 5/4 → 6/5 | 3/2, sharpening |
| 40% to 100% | just minor | 0.5 | 6/5 | 3/2 plus 25 cents |

The pad root is 110 Hz (the boot sub). Three equal-power partials are aimed at −18 LUFS. A soft limiter (threshold −12 dB, knee 6, ratio 12) catches peaks. More than 12 oscillators are not started: 3 pad partials, 1 noise voice, and the rest lots. A fill borrows 2 of the lot slots for its carrier and modulator.

## WATERLINE cues (v2, §9)

Five cues. The desk still boots silent. `playOpen`, `playFillTick`, `playLine`, `playNear`, and `playTideBed` return without starting a node unless sound is on, a gesture has run, and the context is running.

| Cue | Call | Sound | Haptic |
|---|---|---|---|
| open | `playOpen()` | sine 220 Hz → 2 kHz, low-pass, 600 ms, −24 dB. Skipped under reduced motion | none |
| fill | `playFillTick(side)` | `fillCue` pitch, 80 ms bell. Buy rises a just fifth, sell falls a just fourth | light tick on a direct tap only |
| line | `playLine()` | two-note rising fifth, 180 ms, −24 dB | none |
| near | `playNear(symbol)` | `lockOnCue` pulse, once per symbol per page | none |
| breach | `playBreach(id)` | minor second, never repeats an id | heavy on a direct tap of the Island |

`playNear` remembers the symbol even when the desk is muted, so turning sound on later does not replay a crossing that already happened. A blank symbol is ignored.

The Tide bed is `playTideBed(drawdownFraction)` — `harmonyFromDrawdown` at −24 dB, under the ticks. Pass `drawdownFractionFromPct` when the source field is `book_daily.drawdown_pct` (percent points, not a fraction). A null or out-of-range drawdown stops the bed. It does not invent a chord.

`waterlineHaptic` never vibrates unless the call is the operator's own tap. Open, line, and near do not buzz.

## Palette

All of these are oscillators, noise buffers, or an exponential impulse. There are no audio files.

| Cue | Sound |
|---|---|
| Boot | 55 Hz and 110 Hz, 2 s swell. Skipped under reduced motion. |
| Lock-on / scrub tick | 1.2 kHz sine, 40 ms, −24 dB |
| Fill buy | FM bell, ratio 3.5, 880 Hz up a just fifth to 1320 Hz |
| Fill sell | same bell, down a just fourth to 660 Hz |
| Near-line drone | pink noise, cutoff from 220 Hz to 3520 Hz as proximity goes from 0 to 1, level from −40 dB to −24 dB |
| Breach | 55 Hz and a minor second above it, once per id |
| Nightfall | one partial per lot that has both a day change and a positive weight. Unison is 220 Hz. One percentage point of day change is one semitone, capped at an octave. Loudness is the weight share of a −24 dB bed. Under 6 s. |
| No signal | pink noise at −40 dB while `setNoSignal(true)` |

Lot voices are saws at 110 Hz, panned with `sin(angle)`, low-passed by distance to the line (the field's line key; 50% room is fully dark). A lot missing an angle, a mark, a line, or a positive weight is not voiced.

```ts
desk.setHeartbeat(drawdown, lots);
desk.playBoot();
desk.playFill('buy');
desk.playBreach(breachId);
desk.playNightfall(lots);
desk.setNoSignal(focusedMissing);
desk.feel('scrub-detent', platform, false, null);
```

`playBreach` ignores an empty id and will not sound the same id twice in the page.

## Haptics

`planHaptic(cue, platform, directTap)`:

| Cue | iOS | Android |
|---|---|---|
| Tap, lock-on | direct tap: the switch itself ticks, no sound. Scripted: lock-on blip | 10 ms |
| Near-line | one switch tick (if this was the tap) plus two blips 80 ms apart | 10, 80, 10 |
| Scrub detent | sound only | 8 ms |
| Breach | the minor-second dyad. The push notification vibrates on its own | 400 ms page buzz, plus the dyad |

`IosHapticSwitch` renders `<input type="checkbox" switch>`. The operator has to tap that control. Call `feel` from its `onChange` with `directTap: true`. Do not call `click()` on it.

`hapticPlatform(userAgent, maxTouchPoints)` treats an iPad that sends a desktop Macintosh user agent (`maxTouchPoints > 1`) as iOS.

## Badge

The badge is the number of lots whose line key is within 2% (`BADGE_LINE_FRACTION`). The field's older near-line flag is 1%; the badge uses the Orrery's 2%.

`badgeCommand` sets that count when it is at least 1. It clears only when every lot was priced and none were inside 2% (including an empty book). If nothing is near and some lots have no mark or no line, the command is `leave`: the current badge stays, so missing prices are not shown as an all-clear.

```ts
await applyAppBadge(navigator, readInstalled(navigator, matchMedia('(display-mode: standalone)').matches), lots);
```

The Badging API is called only when the desk is installed (`display-mode: standalone` or iOS `navigator.standalone`).

## Offline shell

`public/sw.js` (under 30 KB):

- cache-first for hashed `/_next/static/` and static assets
- stale-while-revalidate for `GET /api/desk` and `GET /api/ledger`
- navigations are network-first, then the cached page

Offline, the worker injects a banner, and `SensePresence` paints the same node (`#orrery-offline`):

- `Offline · sky as of 3:58pm PT` when a cached bundle has `book.observed_at`, or else `generated_at`
- `Offline · sky time not stored` when a shell is cached and neither time parses
- `Offline · no sky stored` when there is nothing cached

The time is America/Los_Angeles. A failed bundle read is HTTP 503 `{ "error": "no sky stored" }`, not a made-up book.

Cache names: `orrery-shell-v1`, `orrery-bundle-v1`, `orrery-asset-v1`.

## Push

The browser client posts the subscription. It does not write Postgres and it does not hold a VAPID private key or a service-role key. The route below is not implemented in this change: the public desk is a static export, and the worker that would receive the post is outside this workstream. Until that route exists, `sendPushSubscription` returns the HTTP status (or `{ ok: false, status: 0 }` when the network fails).

### `POST /api/push/subscriptions`

Operator session. Not `desk_public_reader`.

Request:

```json
{
  "endpoint": "https://web.push.apple.com/…",
  "keys": { "p256dh": "…", "auth": "…" },
  "scopes": ["fills", "breaches", "nightfall"]
}
```

`scopes` is a non-empty subset of those three names. `endpoint` must be `https`.

The handler calls `public.upsert_push_subscription(jsonb)` as `quantanamo_worker` or `service_role` and returns:

```json
{ "endpoint": "https://…", "scopes": ["breaches"], "created_at": "2026-12-15T23:58:00.000Z" }
```

Keys are not echoed. `created_at` stays the original insert when the endpoint is refreshed.

### `DELETE /api/push/subscriptions`

```json
{ "endpoint": "https://…" }
```

Calls `public.delete_push_subscription(text)` and returns `{ "endpoint", "deleted": true }`.

### Sending

QUANTANAMO reads `push_subscriptions` and sends a Declarative Web Push body. `userVisibleOnly` is true on subscribe. Payload, under 4 KB:

```json
{
  "web_push": 8030,
  "notification": {
    "title": "Nightfall letter is in",
    "lang": "en-US",
    "dir": "ltr",
    "body": "…",
    "navigate": "https://desk.example/nightfall",
    "silent": false,
    "app_badge": "2"
  }
}
```

`declarativePush(title, body, navigate, badge)` builds that object. `app_badge` is omitted when the count is null. `navigate` must be `https`. The service worker shows the same notification where the browser does not handle declarative push itself, and applies `app_badge` when the Badging API exists there. A payload that is not this shape is dropped. No fallback title is invented.

Subscribe from a tap:

```ts
await enablePushFromGesture(vapidPublicKey, ['fills', 'breaches', 'nightfall'], registration);
```

`vapidPublicKey` is the URL-safe base64 uncompressed P-256 point (65 bytes, leading `0x04`). The private key stays on the sender.

### Table

`supabase/migrations/20261215235900_push_subscriptions.sql` is a draft, mirrored as `supabase/schemas/124_push_subscriptions.sql`. It has not been applied.

- RLS enabled
- `select`, `insert`, `update`, `delete` for `quantanamo_worker`, plus `service_role` (which bypasses RLS)
- policies are `quantanamo_worker` only
- `revoke` from `public`, `anon`, `authenticated`, `desk_public_reader`, `oddsborne_worker`, `bandit_worker`
- no grant and no policy for those roles
- functions are `security invoker` with an empty `search_path`
- the table is not part of the public bundle

Fills, breaches, and Nightfall are the only scopes. The sender filters on `scopes` before it posts to the push service.
