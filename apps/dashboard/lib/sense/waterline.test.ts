import { describe, expect, test } from 'bun:test';

import { MASTER_LUFS, SOFT_DB } from './gain';
import { JUST_FIFTH } from './harmony';
import { memoryStore } from './preferences';
import { SenseDesk, type SenseHost } from './engine';
import {
  FILL_TICK_SECONDS,
  LINE_ROOT_HZ,
  LINE_SECONDS,
  OPEN_FROM_HZ,
  OPEN_SECONDS,
  OPEN_TO_HZ,
  TIDE_DRONE_DB,
  claimOnce,
  cueWithinMaster,
  drawdownFractionFromPct,
  fillTick,
  lineCue,
  nearCue,
  openCue,
  tideDrone,
  waterlineAudible,
  waterlineBreach,
  waterlineHaptic,
} from './waterline';

const silentHost: SenseHost = {
  createContext: () => null,
  setSession: () => false,
  vibrate: () => false,
};

describe('waterline cues', () => {
  test('the open sweep is the 600 ms glide, and reduced motion skips it', () => {
    expect(openCue(true)).toBeNull();
    const cue = openCue(false);
    expect(cue?.fromHz).toBe(OPEN_FROM_HZ);
    expect(cue?.toHz).toBe(OPEN_TO_HZ);
    expect(cue?.lowpassHz).toBe(OPEN_TO_HZ);
    expect(cue?.seconds).toBe(OPEN_SECONDS);
    expect(cue?.db).toBe(SOFT_DB);
    expect(cueWithinMaster(cue?.db ?? 0)).toBe(true);
  });

  test('the fill tick keeps the side interval and shortens the bell to 80 ms', () => {
    const buy = fillTick('buy');
    const sell = fillTick('sell');
    expect(buy.seconds).toBe(FILL_TICK_SECONDS);
    expect(sell.seconds).toBe(FILL_TICK_SECONDS);
    expect(buy.fromHz).toBe(880);
    expect(buy.toHz).toBeCloseTo(880 * JUST_FIFTH, 8);
    expect(sell.toHz).toBeCloseTo(660, 8);
    expect(cueWithinMaster(buy.db)).toBe(true);
    expect(buy.db).toBeLessThanOrEqual(MASTER_LUFS);
  });

  test('a line move is a rising fifth inside 180 ms', () => {
    const cue = lineCue();
    expect(cue.lowHz).toBe(LINE_ROOT_HZ);
    expect(cue.highHz / cue.lowHz).toBeCloseTo(JUST_FIFTH, 8);
    expect(cue.noteSeconds * 2).toBe(LINE_SECONDS);
    expect(cue.db).toBe(SOFT_DB);
  });

  test('near is the lock-on pulse once per lot, and a blank id is silence', () => {
    const pulse = nearCue();
    expect(pulse.hz).toBe(1200);
    expect(pulse.db).toBe(-24);
    expect(pulse.seconds).toBeCloseTo(0.04, 8);
    expect(claimOnce([], '  ')).toBeNull();
    const first = claimOnce([], 'MCO');
    expect(first?.fresh).toBe(true);
    const second = claimOnce(first?.heard ?? [], 'MCO');
    expect(second?.fresh).toBe(false);
    expect(second?.heard).toEqual(['MCO']);
    const other = claimOnce(first?.heard ?? [], 'AAPL');
    expect(other?.fresh).toBe(true);
  });

  test('breach does not repeat, and it stays the minor second', () => {
    const cue = waterlineBreach();
    expect(cue.lowHz).toBe(55);
    expect(cue.highHz / cue.lowHz).toBeCloseTo(2 ** (1 / 12), 8);
    expect(cueWithinMaster(cue.db)).toBe(true);
    const heard = claimOnce([], 'lot-mco');
    expect(claimOnce(heard?.heard ?? [], 'lot-mco')?.fresh).toBe(false);
  });

  test('drawdown percent points become a fraction, and a missing percent is silence', () => {
    expect(drawdownFractionFromPct(null)).toBeNull();
    expect(drawdownFractionFromPct(-1)).toBeNull();
    expect(drawdownFractionFromPct(22.653771)).toBeCloseTo(0.22653771, 8);
    const drone = tideDrone(drawdownFractionFromPct(22.653771));
    expect(drone).not.toBeNull();
    expect(drone?.every((partial) => partial.db <= TIDE_DRONE_DB)).toBe(true);
    expect(TIDE_DRONE_DB).toBe(-24);
    expect(tideDrone(null)).toBeNull();
    expect(tideDrone(1.5)).toBeNull();
  });

  test('haptics fire only on a direct tap, and near, line, and open never buzz', () => {
    expect(waterlineHaptic('near', 'android', true).vibrateMs).toEqual([]);
    expect(waterlineHaptic('line', 'ios', true).sound).toBe('none');
    expect(waterlineHaptic('open', 'android', true).sound).toBe('none');
    expect(waterlineHaptic('fill', 'android', false).vibrateMs).toEqual([]);
    expect(waterlineHaptic('fill', 'android', true).vibrateMs).toEqual([10]);
    expect(waterlineHaptic('fill', 'ios', true).sound).toBe('tick');
    expect(waterlineHaptic('fill', 'ios', true).vibrateMs).toEqual([]);
    expect(waterlineHaptic('breach', 'android', true).vibrateMs).toEqual([400]);
    expect(waterlineHaptic('breach', 'ios', true).sound).toBe('breach');
    expect(waterlineHaptic('breach', 'android', false).vibrateMs).toEqual([]);
  });

  test('sound stays off until a gesture has the context running', () => {
    expect(waterlineAudible({ sound: false, gestured: true, running: true })).toBe(false);
    expect(waterlineAudible({ sound: true, gestured: false, running: true })).toBe(false);
    expect(waterlineAudible({ sound: true, gestured: true, running: true })).toBe(true);
    const desk = new SenseDesk(memoryStore(), false, silentHost);
    expect(desk.soundEnabled()).toBe(false);
    expect(desk.playNear('MCO')).toBe(false);
    expect(desk.playNear('MCO')).toBe(false);
    desk.playOpen();
    desk.playLine();
    desk.playFillTick('buy');
    desk.playTideBed(0.22);
  });
});
