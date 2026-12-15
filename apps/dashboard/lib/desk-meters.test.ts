import { describe, expect, test } from 'bun:test';

import { budgetFill, lineRoom } from './desk-meters';

describe('lineRoom', () => {
  test('stays empty when the mark or the line is missing', () => {
    expect(lineRoom(null, 10)).toBeNull();
    expect(lineRoom(10, null)).toBeNull();
    expect(lineRoom(undefined, undefined)).toBeNull();
    expect(lineRoom(Number.NaN, 10)).toBeNull();
    expect(lineRoom(0, 10)).toBeNull();
    expect(lineRoom(10, 0)).toBeNull();
  });

  test('measures room above a line that sits under the mark', () => {
    const room = lineRoom(100, 80);
    expect(room?.tone).toBe('room');
    expect(room?.label).toBe('20.0% above the line');
    expect(room?.room).toBe(1);
  });

  test('a tight line does not fill the track', () => {
    const room = lineRoom(100, 98);
    expect(room?.tone).toBe('tight');
    expect(room?.label).toBe('2.0% above the line');
    expect(room && room.room < 0.2).toBe(true);
  });

  test('a mark through the line reads as through, not as room', () => {
    const room = lineRoom(90, 100);
    expect(room?.tone).toBe('through');
    expect(room?.label).toBe('10.0% through the line');
    expect(room?.room).toBe(1);
  });

  test('a mark sitting on the line is at the line', () => {
    expect(lineRoom(40, 40)).toEqual({ room: 0, label: 'at the line', tone: 'at' });
  });
});

describe('budgetFill', () => {
  test('is the share of a real budget, capped when over', () => {
    expect(budgetFill(351, 550)).toBeCloseTo(351 / 550);
    expect(budgetFill(600, 550)).toBe(1);
  });

  test('stays empty without a positive budget', () => {
    expect(budgetFill(10, null)).toBeNull();
    expect(budgetFill(null, 10)).toBeNull();
    expect(budgetFill(10, 0)).toBeNull();
    expect(budgetFill(-1, 10)).toBeNull();
  });
});
