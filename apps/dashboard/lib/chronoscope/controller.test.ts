import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { createPlayback } from './controller';
import { GOLDEN_TODAY, goldenLedger } from './golden';
import { buildTimeline } from './timeline';
import { CHRONOSCOPE_PLAY_MS } from './types';
import { emptyLedger } from './types';

describe('chronoscope controller', () => {
  const timeline = buildTimeline(goldenLedger());

  test('plays, pauses, scrubs, and seeks without blending prices', () => {
    const stored = new Set<number | null>([null, ...timeline.prints.map((print) => print.nav.value)]);
    const playback = createPlayback(timeline);
    expect(playback.getState().status).toBe('paused');
    expect(playback.getState().index).toBe(0);

    const started = playback.play();
    expect(started.status).toBe('playing');
    const mid = playback.tick(CHRONOSCOPE_PLAY_MS / 2);
    expect(mid.status).toBe('playing');
    expect(stored.has(mid.nav?.value ?? null)).toBe(true);
    expect(Number.isInteger(mid.index)).toBe(true);

    const paused = playback.pause();
    const held = paused.index;
    expect(playback.tick(5_000).index).toBe(held);

    const scrubbed = playback.scrub(0.5);
    expect(stored.has(scrubbed.nav?.value ?? null)).toBe(true);
    expect(scrubbed.nav?.value).not.toBe(9000);

    const sought = playback.seekToEvent('fill:broker_fills:fill-aapl');
    expect(sought.found).toBe(true);
    expect(sought.state.event.kind).toBe('fill');
    expect(sought.state.event.price?.value).toBe(100);
    expect(sought.state.detents).toContain('fill:broker_fills:fill-aapl');

    const missing = playback.seekToEvent('missing');
    expect(missing.found).toBe(false);
    expect(missing.state.index).toBe(sought.state.index);

    playback.play();
    const ended = playback.tick(CHRONOSCOPE_PLAY_MS);
    expect(ended.status).toBe('paused');
    expect(ended.index).toBe(timeline.events.length - 1);
    expect(ended.nav?.value).toBe(GOLDEN_TODAY.nav);
    expect(ended.cash?.value).toBe(GOLDEN_TODAY.cash);
    expect(ended.equity?.value).toBe(GOLDEN_TODAY.equity);
    expect(ended.buying_power?.value).toBe(GOLDEN_TODAY.buying_power);
  });

  test('double speed finishes in half the nominal play time', () => {
    const playback = createPlayback(timeline);
    playback.play();
    playback.setSpeed(2);
    const ended = playback.tick(CHRONOSCOPE_PLAY_MS / 2);
    expect(ended.index).toBe(timeline.events.length - 1);
    expect(ended.status).toBe('paused');
    expect(ended.nav?.value).toBe(GOLDEN_TODAY.nav);
  });

  test('rejects an empty timeline and a bad tick', () => {
    expect(() => createPlayback(buildTimeline(emptyLedger()))).toThrow('Chronoscope timeline is empty');
    const playback = createPlayback(timeline);
    expect(() => playback.tick(-1)).toThrow('non-negative');
    expect(() => playback.setSpeed(3)).toThrow('not supported');
  });

  test('has no rendering dependency', () => {
    const source = readFileSync(new URL('./controller.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from ['"]react|from ['"]three|requestAnimationFrame|document\.|window\./);
  });
});
