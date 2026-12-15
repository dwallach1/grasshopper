import { describe, expect, test } from 'bun:test';

import { labelsOverlap, layoutWaterline, logAir, type StrandInput } from './layout';
import { CLOSED_HOME_SYMBOLS, buildHome, buildLot, buildTide, homeSymbols } from './model';
import { renderPlate } from './plate';
import { loadDeskFixture } from './schema';

const fixture = loadDeskFixture();
const home = buildHome(fixture);

const PHONE = { width: 393, height: 320, lineY: 176, labelTop: 248, inset: 14 };

function mentions(html: string, symbol: string): boolean {
  return new RegExp(`(^|[^A-Za-z])${symbol}([^A-Za-z]|$)`).test(html);
}

function strand(symbol: string, distancePct: number | null): StrandInput {
  return {
    symbol,
    distancePct,
    prevDistancePct: null,
    weight: 1,
    stage: 'none',
    gateDays: null,
    gateSeat: null,
    costDistancePct: null,
  };
}

describe('12/14 home model', () => {
  test('the eight open lots rank nearest-left and keep closed names off the book', () => {
    expect(homeSymbols(home)).toEqual(['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN']);
    expect(home.navLabel).toBe('$4,717.00');
    expect(home.todayLabel).toBe('−$20.39 today');
    expect(home.peakLabel).toBe('−22.65% from peak');
    expect(home.sinceStartLabel).toBe('−5.66% since start');
    expect(home.island).toBe('MCO 0.62% above line');
    expect(home.island.includes('CIFR')).toBe(false);
    for (const symbol of CLOSED_HOME_SYMBOLS) {
      expect(homeSymbols(home)).not.toContain(symbol);
    }
    expect(homeSymbols(home)).not.toContain('PLTR');
  });

  test('temperatures, stages, and the hatched earnings lamp follow stored fields', () => {
    const temps = home.strands.map((item) => item.temp);
    expect(temps).toEqual(['breath', 'neutral', 'neutral', 'neutral', 'neutral', 'lumen', 'lumen', 'lumen']);
    expect(home.strands.find((item) => item.symbol === 'AVGO')?.stage).toBe('trail');
    expect(home.strands.find((item) => item.symbol === 'DIS')?.stage).toBe('trail');
    expect(home.strands.find((item) => item.symbol === 'MCK')?.stage).toBe('at_cost');
    expect(home.lamps).toHaveLength(7);
    expect(home.lamps.find((item) => item.id === 'seats')?.state).toBe('no-signal');
    expect(home.lamps.filter((item) => item.state === 'held')).toHaveLength(6);
    expect(home.sinceLabel).toBe('no prior visit');
    expect(home.voice[0]?.rowId).toBe('364');
    expect(home.voice[0]?.text.startsWith('MCO (non_earnings_pullback')).toBe(true);
    expect(home.spyNote).toContain('Dec 11');
    expect(home.spyNote.includes('no signal')).toBe(false);
  });

  test('log height puts MCO near the water and clamps at 12%', () => {
    const mco = home.strands[0];
    expect(mco?.distancePct).toBeCloseTo(0.615277, 5);
    expect(logAir(mco?.distancePct ?? 0)).toBeGreaterThan(0.15);
    expect(logAir(mco?.distancePct ?? 0)).toBeLessThan(0.25);
    expect(logAir(12)).toBeCloseTo(1, 8);
    expect(logAir(8.994796)).toBeGreaterThan(0.85);
  });
});

describe('layout columns', () => {
  test('phone labels do not intersect and the left slot is MCO', () => {
    const layout = layoutWaterline(
      home.strands.map((item) => ({
        symbol: item.symbol,
        distancePct: item.distancePct,
        prevDistancePct: item.prevDistancePct,
        weight: item.weight,
        stage: item.stage,
        gateDays: item.gateDays,
        gateSeat: item.gateSeat,
        costDistancePct: item.costDistancePct,
      })),
      PHONE,
    );
    expect(labelsOverlap(layout)).toBe(false);
    expect(layout.strands[0]?.symbol).toBe('MCO');
    expect(layout.strands[7]?.symbol).toBe('AMGN');
    expect(layout.rows).toBe(1);
    expect(layout.strands[0]?.temp).toBe('breath');
  });

  test('sixteen names at 320px wrap to two rows and still do not collide', () => {
    const names = ['A', 'BB', 'CCC', 'DDDD', 'EEEEE', 'FFFFFF', 'GGGGGGG', 'HHHHHHHH'];
    const input = [...names, ...names.map((name) => `${name}2`)].map((symbol, index) =>
      strand(symbol.slice(0, 4), index === 3 ? -0.4 : index),
    );
    const layout = layoutWaterline(input, { width: 320, height: 320, lineY: 180, labelTop: 230, inset: 12 });
    expect(layout.strands).toHaveLength(16);
    expect(layout.rows).toBe(2);
    expect(labelsOverlap(layout)).toBe(false);
    expect(layout.strands[0]?.symbol).toBe(input.find((item) => item.distancePct === -0.4)?.symbol);
    expect(layout.strands[0]?.under).toBe(true);
  });

  test('a missing distance is hatched and is not treated as zero', () => {
    const layout = layoutWaterline(
      [strand('ZZ', null), strand('AA', 4)],
      { width: 393, height: 320, lineY: 176, labelTop: 248, inset: 14 },
    );
    expect(layout.strands[0]?.symbol).toBe('AA');
    expect(layout.strands[1]?.missing).toBe(true);
    expect(layout.strands[1]?.percent.text).toBe('no signal');
    expect(layout.strands[1]?.tipY).toBe(176);
  });
});

describe('lot, tide, and the plate html', () => {
  test('the MCO sheet shows the stored line, mark, thesis, stage, and fill', () => {
    const lot = buildLot(fixture, 'MCO');
    expect(lot?.lineLabel).toBe('$465.20');
    expect(lot?.markLabel).toBe('$467.83');
    expect(lot?.stageLabel).toBe('none');
    expect(lot?.thesis.includes('Starter-size swing longs')).toBe(true);
    expect(lot?.fillLabel.includes('$497.45')).toBe(true);
    expect(lot?.truthRows[0]).toBe('lot_daily_marks');
    expect(lot?.truthRows[4]).toBe('writer no signal');
    expect(buildLot(fixture, 'CIFR')).toBeNull();
    expect(buildLot(fixture, 'PLTR')).toBeNull();
  });

  test('tide frames use stored sessions, including CIFR only on the day it was open', () => {
    const start = buildTide(fixture, 'start');
    const peak = buildTide(fixture, 'hwm');
    const today = buildTide(fixture, 'today');
    expect(start?.navLabel).toBe('$5,000.00');
    expect(start?.strands).toHaveLength(0);
    expect(start?.caption.includes('2026-08-23')).toBe(true);
    expect(peak?.navLabel).toBe('$6,098.56');
    expect(peak?.strands.map((item) => item.symbol).sort()).toEqual(['CIFR', 'DG', 'NBIS']);
    expect(peak?.strands.find((item) => item.symbol === 'DG')?.distancePct).toBeNull();
    expect(peak?.historical).toBe(true);
    expect(today?.navLabel).toBe('$4,717.00');
    expect(today?.strands.map((item) => item.symbol)).not.toContain('CIFR');
    expect(today?.card.join(' ')).toContain('35 trades');
    expect(today?.excerpt.startsWith('Monday closed at a NAV of $4,717.00')).toBe(true);
  });

  test('home html keeps the v1 defect names off the glass and shows the island', () => {
    const html = renderPlate(fixture, 'home', 'phone');
    expect(html).toContain('data-orrery="v2"');
    expect(html).toContain('data-renderer="svg"');
    expect(html).toContain('$4,717.00');
    expect(html).toContain('MCO 0.62% above line');
    expect(html).toContain('−22.65% from peak');
    expect(html).toContain('data-state="no-signal"');
    expect(html.includes('MeshStandard')).toBe(false);
    expect(html.includes('#00ff00')).toBe(false);
    expect(html.includes('#ff0000')).toBe(false);
    for (const symbol of [...CLOSED_HOME_SYMBOLS, 'PLTR']) {
      expect(mentions(html, symbol)).toBe(false);
    }
    const desk = renderPlate(fixture, 'home', 'desk');
    expect(desk).toContain('data-region="rail"');
    expect(desk).toContain('Instrument Serif');
    expect(desk).toContain('width:1040');
    const hwm = renderPlate(fixture, 'tide-hwm', 'phone');
    expect(mentions(hwm, 'CIFR')).toBe(true);
    expect(hwm).toContain('not live');
    expect(mentions(hwm, 'PLTR')).toBe(false);
  });
});
