import { describe, expect, test } from 'bun:test';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { constitutionSummary } from './constitution';
import { buildHome, homeProjection } from './home';
import { parseDeskText, type DeskBundle } from './parse';
import { mergeVoice } from './voice';
import { FORBIDDEN_TRADE_SYMBOLS } from './types';

const NOW = '2026-12-15T03:11:32.234Z';
const fixtureText = readFileSync(join(import.meta.dir, '__fixtures__/desk-2026-12-14.json'), 'utf8');

function bundle(): DeskBundle {
  const parsed = parseDeskText(fixtureText);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.bundle;
}

function homeOf(source: DeskBundle, lastSeenAt: string | null = null) {
  return buildHome(source, { now: NOW, lastSeenAt });
}

describe('12/14 waterline home', () => {
  const home = homeOf(bundle());

  test('acceptance figures from the stored book', () => {
    expect(home.figures.nav).toBe('$4,717.00');
    expect(home.nav.value).toBeCloseTo(4717.0035, 4);
    expect(home.figures.day).toBe('-$20.39');
    expect(home.dayPnl.value).toBeCloseTo(-20.3879, 3);
    // book.vs_start is −282.9965. Half-up cents is −$283.00.
    // The bible's "−282.99" is that field before the half-up cent.
    expect(home.vsStart.value).toBeCloseTo(-282.9965, 3);
    expect(home.figures.vsStart).toBe('-$283.00');
    expect(home.figures.fromPeak).toBe('−22.65%');
    expect(home.fromPeakPct.value).toBeCloseTo(-22.653771, 3);
    expect(home.figures.deployed).toBe('75.44%');
    expect(home.figures.openRisk).toBe('$148.54');
    expect(home.openRisk.source).toBe('book_daily_state');
    expect(home.openRisk.field).toBe('open_risk');
  });

  test('MCO is nearest and the eight open names are the whole waterline', () => {
    expect(home.waterline.map((strand) => strand.symbol)).toEqual([
      'MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN',
    ]);
    expect(home.waterline[0]?.distancePct).toBeCloseTo(0.615277, 4);
    expect(home.waterline[0]?.distancePct?.toFixed(2)).toBe('0.62');
    expect(home.waterline.map((strand) => strand.distancePct?.toFixed(2))).toEqual([
      '0.62', '2.25', '2.76', '3.04', '3.33', '5.64', '5.82', '8.99',
    ]);
    expect(home.waterline.some((strand) => strand.symbol === 'CIFR')).toBe(false);
    for (const banned of FORBIDDEN_TRADE_SYMBOLS) {
      expect(home.waterline.some((strand) => strand.symbol === banned)).toBe(false);
    }
    const avgo = home.lots.find((lot) => lot.symbol === 'AVGO');
    const dis = home.lots.find((lot) => lot.symbol === 'DIS');
    expect(avgo?.lockedProfit.value).toBe(true);
    expect(avgo?.stage.value).toBe('trail');
    expect(dis?.lockedProfit.value).toBe(true);
    expect(home.lots.find((lot) => lot.symbol === 'MCK')?.stage.value).toBe('cost');
  });

  test('island leads with MCO near the line and never a closed lot', () => {
    expect(home.island[0]?.sentence).toBe('MCO 0.62% above line');
    expect(home.island[0]?.symbol).toBe('MCO');
    expect(home.island.some((item) => item.symbol === 'CIFR' || item.sentence.includes('CIFR'))).toBe(false);
    expect(home.market.sentence).toBe('Closed · opens Tue 6:30 AM PT');
    expect(home.market.asOfLabel).toBe('as of close Mon 1:00 PM PT');
    expect(home.market.stale).toBe(false);
  });

  test('day one cites the peak, the trades, and a lagged SPY window', () => {
    expect(home.dayOne.sinceLabel).toBe('Aug 23');
    expect(home.dayOne.peak.value).toBeCloseTo(6098.5565, 3);
    expect(home.dayOne.peakSession).toBe('2026-09-08');
    expect(home.dayOne.trades.value).toBe(35);
    expect(home.dayOne.wins.value).toBe(9);
    expect(home.dayOne.spy.label).toBe('SPY through Dec 11');
    expect(home.dayOne.spy.aligned).toBe(false);
    expect(home.dayOne.spy.bookFrom).toBe('2026-08-24');
    expect(home.dayOne.spy.bookTo).toBe('2026-12-11');
    expect(home.dayOne.spy.spyTo).toBe('2026-12-11');
    expect(home.dayOne.spy.bookReturn.value).toBeCloseTo((4737.3914 - 5000) / 5000, 6);
    expect(home.dayOne.spy.spyReturn.value).toBeCloseTo((705.289978 - 763.469971) / 763.469971, 6);
    expect(home.dayOne.vsStartPct.value).toBeCloseTo(-282.9965 / 5000, 6);
  });

  test('earnings seat with a null hold flag is hatched, not held', () => {
    const seats = home.constitution.find((lamp) => lamp.id === 'earnings_seats');
    expect(seats?.state).toBe('no_signal');
    expect(seats?.detail).toBe('no signal');
    expect(seats?.state).not.toBe('held');
    const held = home.constitution.filter((lamp) => lamp.state === 'held').map((lamp) => lamp.id);
    expect(held).toEqual(['deployment', 'risk_budget', 'lines', 'breaches', 'lot_cap', 'integrity']);
    expect(constitutionSummary(home.constitution)).toBe('rules held 6/7');
  });

  test('voice merges the later timeline lesson ahead of narration fills', () => {
    expect(home.voice[0]?.text.startsWith('Risk-off Monday')).toBe(true);
    expect(home.voice[0]?.glyph).toBe('◇');
    expect(home.voice[0]?.thought).toBe(true);
    expect(home.voice[0]?.traced.source).toBe('research_lessons');
    const merged = mergeVoice(bundle());
    const times = merged.map((row) => Date.parse(row.at));
    for (let index = 1; index < times.length; index += 1) {
      expect(times[index - 1] ?? 0).toBeGreaterThanOrEqual(times[index] ?? 0);
    }
    const cost = merged.find((row) => row.kind === 'fill' && row.text.includes('COST'));
    expect(cost).toBeDefined();
    expect(Date.parse(cost?.at ?? '')).toBeLessThan(Date.parse(home.voice[0]?.at ?? ''));
    expect(merged.some((row) => row.symbol === 'PLTR')).toBe(false);
  });

  test('projection stays under the home budget', () => {
    const bytes = gzipSync(Buffer.from(JSON.stringify(home))).byteLength;
    expect(bytes).toBeLessThan(40 * 1024);
  });
});

describe('closed lots and missing sources', () => {
  test('a closed underwater lot cannot raise an island item', () => {
    const source = structuredClone(bundle());
    source.names.push({
      symbol: 'CIFR',
      quantity: 10,
      averageCost: 20,
      mark: 16.51,
      pnl: -40,
    });
    source.lotMarks.push({
      lotId: 'f06c1728-fe3c-4870-8614-56a72d2b4000',
      symbol: 'CIFR',
      sessionDate: '2026-12-14',
      close: 16.51,
      prevClose: 16.74,
      distancePct: -11.22,
      riskToStop: 0,
      quantity: 10,
      stage: 'half_sold',
      linePrice: 18.36,
      table: 'lot_daily_marks',
    });
    const home = homeOf(source);
    expect(home.island.some((item) => item.symbol === 'CIFR' || item.sentence.includes('CIFR'))).toBe(false);
    expect(home.waterline.some((strand) => strand.symbol === 'CIFR')).toBe(false);
    expect(home.island[0]?.symbol).toBe('MCO');
  });

  test('an open breach outranks a closed name and the market line', () => {
    const source = structuredClone(bundle());
    const aapl = source.lotMarks.find((mark) => mark.symbol === 'AAPL' && mark.sessionDate === '2026-12-14');
    if (aapl === undefined) throw new Error('missing AAPL mark');
    aapl.distancePct = -1.2;
    const home = homeOf(source);
    expect(home.island[0]?.symbol).toBe('AAPL');
    expect(home.island[0]?.priority).toBe('breach');
    expect(home.island.some((item) => item.symbol === 'CIFR')).toBe(false);
  });

  test('missing watchdog lamps are hatched, never held', () => {
    const source = structuredClone(bundle());
    source.watchdog = null;
    const home = homeOf(source);
    for (const id of ['lines', 'breaches', 'integrity'] as const) {
      const lamp = home.constitution.find((item) => item.id === id);
      expect(lamp?.state).toBe('no_signal');
      expect(lamp?.detail).toBe('no signal');
      expect(lamp?.traced.value).toBeNull();
    }
    expect(home.constitution.find((lamp) => lamp.id === 'deployment')?.state).toBe('held');
  });

  test('a missing book day does not paint deployment green', () => {
    const source = structuredClone(bundle());
    source.bookDailyPresent = false;
    source.bookDaily = [];
    const home = homeOf(source);
    expect(home.constitution.find((lamp) => lamp.id === 'deployment')?.state).toBe('no_signal');
    expect(home.constitution.find((lamp) => lamp.id === 'risk_budget')?.state).toBe('no_signal');
    expect(home.figures.deployed).toBeNull();
    expect(home.figures.openRisk).toBeNull();
    expect(home.figures.nav).toBe('$4,717.00');
  });
});

describe('since you looked', () => {
  test('events are only those after lastSeenAt', () => {
    const seen = '2026-12-14T20:00:00.000Z';
    const home = homeOf(bundle(), seen);
    expect(home.since.nothingNew).toBe(false);
    expect(home.since.line.length).toBeLessThanOrEqual(60);
    expect(home.since.line.startsWith('Since 12:00 PM')).toBe(true);
    for (const event of home.since.events) {
      expect(Date.parse(event.at)).toBeGreaterThan(Date.parse(seen));
    }
    expect(home.since.events.some((event) => event.text.startsWith('Risk-off Monday'))).toBe(true);
    expect(home.since.events.some((event) => event.symbol === 'COST' && event.kind === 'fill')).toBe(false);
  });

  test('a look after every stored event says nothing new', () => {
    const home = homeOf(bundle(), '2026-12-15T04:00:00.000Z');
    expect(home.since.nothingNew).toBe(true);
    expect(home.since.events).toHaveLength(0);
    expect(home.since.line).toBe('Nothing new since 8:00 PM.');
  });

  test('no stored look does not invent a clock time', () => {
    const home = homeOf(bundle(), null);
    expect(home.since.line).toBe('No prior look stored.');
    expect(home.since.lastSeenAt).toBeNull();
  });
});

describe('SPY window', () => {
  test('matching dates say so, and a lag names the last SPY session', () => {
    const source = structuredClone(bundle());
    source.bookDaily = [
      {
        steward: 'quantanamo', sessionDate: '2026-12-10', nav: 100, cash: 0,
        deployedPct: 50, openRisk: 1, hwm: 100, drawdownPct: 0, spyClose: 10,
        asOf: null, table: 'book_daily_state',
      },
      {
        steward: 'quantanamo', sessionDate: '2026-12-11', nav: 110, cash: 0,
        deployedPct: 50, openRisk: 1, hwm: 110, drawdownPct: 0, spyClose: 12,
        asOf: null, table: 'book_daily_state',
      },
    ];
    source.benchmarks = [
      { symbol: 'SPY', sessionDate: '2026-12-10', close: 10 },
      { symbol: 'SPY', sessionDate: '2026-12-11', close: 12 },
    ];
    const aligned = homeOf(source).dayOne.spy;
    expect(aligned.aligned).toBe(true);
    expect(aligned.label).toBe('SPY over the same dates');
    expect(aligned.bookReturn.value).toBeCloseTo(0.1, 6);
    expect(aligned.spyReturn.value).toBeCloseTo(0.2, 6);

    source.bookDaily.push({
      steward: 'quantanamo', sessionDate: '2026-12-14', nav: 90, cash: 0,
      deployedPct: 50, openRisk: 1, hwm: 110, drawdownPct: 18, spyClose: null,
      asOf: null, table: 'book_daily_state',
    });
    const lagged = homeOf(source).dayOne.spy;
    expect(lagged.aligned).toBe(false);
    expect(lagged.label).toBe('SPY through Dec 11');
    expect(lagged.bookTo).toBe('2026-12-11');
    expect(lagged.spyTo).toBe('2026-12-11');
    expect(lagged.bookReturn.value).toBeCloseTo(0.1, 6);
  });
});

describe('home projection', () => {
  test('reads the fixture text and rejects a broken document', () => {
    const projected = homeProjection(fixtureText, NOW, null);
    expect(projected.ok).toBe(true);
    if (!projected.ok) return;
    expect(projected.model.figures.nav).toBe('$4,717.00');
    expect(homeProjection('{', NOW, null).ok).toBe(false);
  });
});
