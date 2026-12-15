import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  BREACH_BUZZ_MS,
  NEAR_LINE_PATTERN,
  SCRUB_MS,
  TAP_MS,
  directTapPlan,
  hapticPlatform,
  scriptedPlan,
} from './haptics';

describe('haptic plans', () => {
  test('iOS 26.5: a direct tap is the switch, and a scrub is sound only', () => {
    expect(directTapPlan('tap', 'ios')).toEqual({ vibrateMs: [], sound: 'none' });
    expect(directTapPlan('lock-on', 'ios')).toEqual({ vibrateMs: [], sound: 'none' });
    expect(scriptedPlan('lock-on', 'ios')).toEqual({ vibrateMs: [], sound: 'tick' });
    expect(scriptedPlan('scrub-detent', 'ios')).toEqual({ vibrateMs: [], sound: 'tick' });
    expect(scriptedPlan('near-line', 'ios')).toEqual({ vibrateMs: [], sound: 'double-tick' });
    expect(scriptedPlan('breach', 'ios').vibrateMs).toEqual([]);
    expect(scriptedPlan('breach', 'ios').sound).toBe('breach');
  });

  test('Android uses the specified millisecond patterns', () => {
    expect(scriptedPlan('tap', 'android').vibrateMs).toEqual([TAP_MS]);
    expect(scriptedPlan('lock-on', 'android').vibrateMs).toEqual([TAP_MS]);
    expect(scriptedPlan('scrub-detent', 'android').vibrateMs).toEqual([SCRUB_MS]);
    expect(scriptedPlan('near-line', 'android').vibrateMs).toEqual(NEAR_LINE_PATTERN);
    expect(NEAR_LINE_PATTERN).toEqual([10, 80, 10]);
    expect(scriptedPlan('breach', 'android').vibrateMs).toEqual([BREACH_BUZZ_MS]);
  });

  test('platform comes from the user agent that was passed in', () => {
    expect(hapticPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X)', 5)).toBe('ios');
    expect(hapticPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
    expect(hapticPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('other');
    expect(hapticPlatform('Mozilla/5.0 (Linux; Android 14)', 5)).toBe('android');
  });

  test('nothing in this folder synthesizes a click', () => {
    for (const name of readdirSync(import.meta.dir)) {
      if (!name.endsWith('.ts') && !name.endsWith('.tsx')) continue;
      if (name.endsWith('.test.ts')) continue;
      const source = readFileSync(join(import.meta.dir, name), 'utf8');
      expect(source.includes('.click(')).toBe(false);
    }
  });
});
