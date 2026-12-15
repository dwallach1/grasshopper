import { describe, expect, test } from 'bun:test';

import { badgeCommand, countNearLineLots, installedDisplay } from './badge';
import { formatPacific, offlineSkyBanner, skyObservedAtFromJson } from './offline';
import { memoryStore, parseSenseChoices, readSenseChoices, writeSenseChoices } from './preferences';
import {
  declarativePush,
  decodeVapidPublicKey,
  parsePushStored,
  subscriptionBody,
} from './push';
import { mayPlay } from './gate';

describe('badge', () => {
  test('counts lots within 2% and does not treat a missing mark as clear', () => {
    const count = countNearLineLots([
      { mark: 100, line: 98 },
      { mark: 100, line: 97 },
      { mark: 100, line: 100 },
      { mark: 98, line: 100 },
      { mark: 90, line: 100 },
      { mark: null, line: 100 },
    ]);
    expect(count).toEqual({ near: 3, unpriced: 1 });
    expect(badgeCommand(count)).toEqual({ kind: 'set', count: 3 });
    expect(badgeCommand({ near: 0, unpriced: 2 })).toEqual({ kind: 'leave' });
    expect(badgeCommand({ near: 0, unpriced: 0 })).toEqual({ kind: 'clear' });
    expect(installedDisplay(false, true)).toBe(true);
    expect(installedDisplay(false, false)).toBe(false);
  });
});

describe('offline banner', () => {
  test('formats the stored instant in Pacific time and does not invent one', () => {
    expect(formatPacific('2026-12-15T23:58:00.000Z')).toBe('3:58pm PT');
    expect(formatPacific('not-a-time')).toBeNull();
    expect(offlineSkyBanner(true, '2026-12-15T23:58:00.000Z', true)).toBeNull();
    expect(offlineSkyBanner(false, '2026-12-15T23:58:00.000Z', true)).toBe('Offline · sky as of 3:58pm PT');
    expect(offlineSkyBanner(false, null, true)).toBe('Offline · sky time not stored');
    expect(offlineSkyBanner(false, null, false)).toBe('Offline · no sky stored');
  });

  test('prefers book.observed_at and falls back to generated_at', () => {
    const observed = skyObservedAtFromJson(
      JSON.stringify({
        generated_at: '2026-12-15T23:00:00.000Z',
        source: 'postgres',
        theses: [],
        book: { current_nav: 1, starting_nav: 1, observed_at: '2026-12-15T23:58:00.000Z' },
        routines: [],
      }),
    );
    expect(observed).toBe('2026-12-15T23:58:00.000Z');
    const generated = skyObservedAtFromJson(
      JSON.stringify({
        generated_at: '2026-12-15T23:00:00.000Z',
        source: 'postgres',
        theses: [],
        book: { current_nav: null, starting_nav: null, observed_at: null },
        routines: [],
      }),
    );
    expect(generated).toBe('2026-12-15T23:00:00.000Z');
    expect(skyObservedAtFromJson('not json')).toBeNull();
  });
});

describe('opt-in', () => {
  test('a missing record stays off', () => {
    expect(parseSenseChoices(null)).toEqual({ sound: false, haptics: false });
    expect(parseSenseChoices('nope')).toEqual({ sound: false, haptics: false });
    expect(parseSenseChoices('{"sound":"yes","haptics":false}')).toEqual({ sound: false, haptics: false });
    const store = memoryStore(null);
    expect(readSenseChoices(store)).toEqual({ sound: false, haptics: false });
    writeSenseChoices(store, { sound: true, haptics: false });
    expect(readSenseChoices(store)).toEqual({ sound: true, haptics: false });
    expect(mayPlay({ sound: false, gestured: true, running: true })).toBe(false);
  });
});

describe('push client', () => {
  test('refuses a non-https endpoint and an empty scope list', () => {
    expect(subscriptionBody('http://example.test/push', 'p256', 'auth', ['fills'])).toBeNull();
    expect(subscriptionBody('https://example.test/push', 'p256', 'auth', [])).toBeNull();
    const body = subscriptionBody('https://example.test/push', 'p256', 'auth', ['fills', 'fills', 'nightfall']);
    expect(body?.scopes).toEqual(['fills', 'nightfall']);
    expect(body?.keys).toEqual({ p256dh: 'p256', auth: 'auth' });
  });

  test('declarative push is web_push 8030 and omits an unknown badge', () => {
    const message = declarativePush('Nightfall letter is in', 'Eight notes.', 'https://desk.example/nightfall', null);
    expect(message?.web_push).toBe(8030);
    expect(message?.notification.title).toBe('Nightfall letter is in');
    expect(message?.notification.silent).toBe(false);
    expect(message?.notification.app_badge).toBeUndefined();
    expect(declarativePush('Fill', '', 'https://desk.example/fill', 2)?.notification.app_badge).toBe('2');
    expect(declarativePush('', 'x', 'https://desk.example', null)).toBeNull();
    expect(declarativePush('Fill', '', '/relative', 1)).toBeNull();
    expect(declarativePush('Fill', '', 'https://desk.example', -1)).toBeNull();
  });

  test('the VAPID public key is a 65-byte P-256 point', () => {
    const bytes = new Uint8Array(65);
    bytes[0] = 4;
    bytes[1] = 9;
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    const decoded = decodeVapidPublicKey(encoded);
    expect(decoded?.length).toBe(65);
    expect(decoded?.[0]).toBe(4);
    expect(decoded?.[1]).toBe(9);
    expect(decodeVapidPublicKey('aaaa')).toBeNull();
  });

  test('a stored reply must carry the endpoint, scopes, and created_at', () => {
    expect(
      parsePushStored(
        JSON.stringify({
          endpoint: 'https://push.example/1',
          scopes: ['breaches'],
          created_at: '2026-12-15T23:58:00.000Z',
        }),
      )?.scopes,
    ).toEqual(['breaches']);
    expect(parsePushStored('{"endpoint":"https://push.example/1"}')).toBeNull();
  });
});
