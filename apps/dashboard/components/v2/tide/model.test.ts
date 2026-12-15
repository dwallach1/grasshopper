import { describe, expect, test } from 'bun:test';

import fixture from '../../../lib/desk-v2/__fixtures__/desk-2026-12-14.json';
import { buildHome, parseDeskText } from '../../../lib/desk-v2';

import history from './__fixtures__/tide-history-2026-12-14.json';
import {
  TIDE_PLAY_MS,
  buildTidePack,
  elapsedFor,
  landingMatches,
  nySession,
  playheadAt,
  sameDates,
  sessionAt,
  parseTideHistory,
  sessionForDate,
  spyGhost,
} from './model';
import { money } from './text';

const parsedHistory = parseTideHistory(JSON.stringify(history));
if (parsedHistory === null) throw new Error('tide fixture does not parse');
const raw = parsedHistory;
const pack = buildTidePack(raw);

function home() {
  const parsed = parseDeskText(JSON.stringify(fixture));
  if (!parsed.ok) throw new Error(parsed.reason);
  const bundle = parsed.bundle;
  return buildHome(bundle, { now: bundle.generatedAt ?? '2026-12-15T03:11:00Z', lastSeenAt: null });
}

/** Drive the same clock the component uses, one display frame at a time. */
function run(speed: 1 | 2 | 4, frameMs: number): number {
  let elapsed = 0;
  const count = pack.sessions.length;
  while (sessionAt(playheadAt(elapsed, count, speed), count) < count - 1) elapsed += frameMs;
  return elapsed;
}

describe('the Tide plays every stored session in 45 s', () => {
  test('77 stored sessions, Mon Aug 24 → Mon Dec 14', () => {
    expect(pack.sessions.length).toBe(77);
    expect(pack.sessions[0]?.date).toBe('2026-08-24');
    expect(pack.sessions[76]?.date).toBe('2026-12-14');
  });

  test('play length is 45 s ± 1 s at 1× (60 Hz and 120 Hz frames)', () => {
    expect(TIDE_PLAY_MS).toBe(45_000);
    for (const frame of [1000 / 60, 1000 / 120, 1000 / 30]) {
      const took = run(1, frame);
      expect(Math.abs(took - 45_000)).toBeLessThanOrEqual(1000);
      expect(Math.abs(took - 45_000)).toBeLessThanOrEqual(frame + 1);
    }
  });

  test('the last session is not reached early, and is reached exactly at 45 s', () => {
    const count = pack.sessions.length;
    expect(sessionAt(playheadAt(44_000, count), count)).toBeLessThan(count - 1);
    expect(sessionAt(playheadAt(45_000, count), count)).toBe(count - 1);
    expect(sessionAt(playheadAt(0, count), count)).toBe(0);
  });

  test('2× and 4× shorten the same sequence', () => {
    expect(Math.abs(run(2, 1000 / 60) - 22_500)).toBeLessThanOrEqual(17);
    expect(Math.abs(run(4, 1000 / 60) - 11_250)).toBeLessThanOrEqual(17);
  });

  test('seeking to a session and resuming keeps the same clock', () => {
    const count = pack.sessions.length;
    for (const index of [0, 10, 38, 76]) {
      expect(sessionAt(playheadAt(elapsedFor(index, count), count), count)).toBe(index);
    }
  });
});

describe('totals and peak are the stored ones', () => {
  test('starts at $5,000.00 and lands on $4,717.00', () => {
    const first = pack.sessions[0];
    const last = pack.sessions[pack.sessions.length - 1];
    expect(first?.nav === null || first?.nav === undefined ? null : money(first.nav)).toBe('$5,000.00');
    expect(last?.nav === null || last?.nav === undefined ? null : money(last.nav)).toBe('$4,717.00');
    expect(first?.lots.length).toBe(0);
    expect(last?.lots.map((lot) => lot.symbol).sort()).toEqual(['AAPL', 'AMGN', 'AVGO', 'COST', 'DIS', 'JNJ', 'MCK', 'MCO']);
  });

  test('high water is $6,098.56 on Tue Sep 8', () => {
    expect(pack.peak?.date).toBe('2026-09-08');
    expect(pack.peak === null ? null : money(pack.peak.nav)).toBe('$6,098.56');
    expect(pack.peak?.ref.table).toBe('book_daily_state');
  });

  test('landing numbers equal lib/desk-v2 selectors', () => {
    const { dayOne } = home();
    expect(landingMatches(pack, dayOne)).toEqual({ nav: true, peak: true, peakSession: true });
    expect(dayOne.trades.value).toBe(35);
    expect(dayOne.wins.value).toBe(9);
    expect(pack.closesTotal).toBe(35);
  });

  test('the letter line is the stored letter, first sentence', () => {
    expect(pack.letterSentence.value).toBe('Monday closed at a NAV of $4,717.00, down $20.39 on the day, with eight lots on and $1,158.56 in cash.');
    expect(pack.letterSentence.source).toBe('daily_letter');
  });

  test('SPY rides the same dates and labels its lag', () => {
    const last = sameDates(pack, pack.sessions.length - 1);
    expect(last?.through).toBe('2026-12-11');
    expect(last?.lag).toBe(true);
    expect(pack.spyThrough).toBe('2026-12-11');
    expect(spyGhost(pack, 0)).toBe(5000);
    expect(spyGhost(pack, pack.sessions.length - 1)).toBeNull();
  });
});

describe('cinematic, but truthful', () => {
  test('every ripple is a stored close on its own New York session', () => {
    let total = 0;
    let pnl = 0;
    for (const session of pack.sessions) {
      for (const close of session.closes) {
        total += 1;
        pnl += close.pnl;
        const day = nySession(close.closedAt);
        expect(day).not.toBeNull();
        expect(session.date >= (day ?? '')).toBe(true);
        const before = pack.sessions[session.index - 1];
        if (before !== undefined) expect(before.date < (day ?? '')).toBe(true);
        expect(close.ref.table).toBe('trade_outcomes');
      }
    }
    expect(total).toBe(35);
    expect(Math.round(pnl * 10_000) / 10_000).toBe(-319.6822);
  });

  test('lots on a session are exactly the stored open lots of that session', () => {
    for (const session of pack.sessions) {
      const stored = raw.sessions.find((row) => row.session_date === session.date);
      const want = (stored?.open_lots ?? []).map((lot) => lot.symbol).filter((symbol) => symbol !== null).sort();
      expect(session.lots.map((lot) => lot.symbol).sort()).toEqual(want.flatMap((symbol) => (symbol === null ? [] : [symbol])));
      for (const lot of session.lots) expect(lot.provenance.row_id).toBe('quantanamo:' + session.date);
    }
  });

  test('no session speaks words stored after it', () => {
    for (const session of pack.sessions) {
      const voice = session.voice;
      if (voice === null) continue;
      const next = pack.sessions[session.index + 1];
      if (next !== undefined) expect(Date.parse(voice.at)).toBeLessThanOrEqual(Date.parse(next.date + 'T13:30:00Z'));
      expect(voice.text.length).toBeLessThanOrEqual(181);
    }
    expect(pack.sessions[0]?.voice?.at.startsWith('2026-08-2')).toBe(true);
  });

  test('PLTR never appears as a lot, a ripple or a line of voice', () => {
    for (const session of pack.sessions) {
      for (const lot of session.lots) expect(lot.symbol).not.toBe('PLTR');
      for (const close of session.closes) expect(close.symbol).not.toBe('PLTR');
      expect(/\bPLTR\b/.test(session.voice?.full ?? '')).toBe(false);
    }
  });

  test('a missing line is no signal, never zero', () => {
    const peak = pack.sessions[10];
    const dg = peak?.lots.find((lot) => lot.symbol === 'DG');
    expect(dg?.distancePct).toBeNull();
    expect(dg?.provenance.missing_reason).toBe('line_or_mark_not_stored');
  });
});

describe('deep links by date', () => {
  test('exact session, weekend, and before the first session', () => {
    expect(sessionForDate(pack, '2026-09-08')).toBe(10);
    const friday = pack.sessions.findIndex((session) => session.date === '2026-09-04');
    expect(sessionForDate(pack, '2026-09-06')).toBe(friday);
    expect(sessionForDate(pack, '2026-08-01')).toBeNull();
    expect(sessionForDate(pack, 'not-a-date')).toBeNull();
    expect(sessionForDate(pack, null)).toBeNull();
  });
});
