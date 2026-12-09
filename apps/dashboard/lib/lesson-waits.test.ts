import { describe, expect, test } from 'bun:test';

import {
  lessonAgeLine,
  lessonWaitLine,
  mapLessonWaits,
  openLessonGroup,
  OPEN_LESSON_STALE_DAYS,
} from './lesson-waits';

describe('open lesson waits', () => {
  test('a blank age stays unknown, and a bad row is dropped', () => {
    expect(mapLessonWaits([
      {
        lesson_id: '134',
        thesis_id: ' earnings_gap_structure ',
        test_id: '41',
        test_status: ' queued ',
        age_days: '4',
      },
      { lesson_id: 137, thesis_id: 'earnings_gap_structure', test_id: null, test_status: null, age_days: '' },
      { lesson_id: 0, thesis_id: 'earnings_gap_structure' },
      { lesson_id: 12, thesis_id: '' },
      null,
      'not a row',
    ])).toEqual([
      {
        lesson_id: 134,
        thesis_id: 'earnings_gap_structure',
        test_id: 41,
        test_status: 'queued',
        age_days: 4,
      },
      {
        lesson_id: 137,
        thesis_id: 'earnings_gap_structure',
        test_id: null,
        test_status: null,
        age_days: null,
      },
    ]);
    expect(mapLessonWaits(undefined)).toEqual([]);
  });

  test('the Book line names a queued test and its age, and a resolved test needs a disposition', () => {
    expect(lessonWaitLine({ test_id: 41, test_status: 'queued', age_days: 4 }))
      .toBe('Waiting on test 41, queued 4 days');
    expect(lessonWaitLine({ test_id: 41, test_status: 'queued', age_days: 1 }))
      .toBe('Waiting on test 41, queued 1 day');
    expect(lessonWaitLine({ test_id: 41, test_status: 'queued', age_days: 0 }))
      .toBe('Waiting on test 41, queued today');
    expect(lessonWaitLine({ test_id: 99, test_status: 'queued', age_days: null }))
      .toBe('Waiting on test 99, still queued');
    expect(lessonWaitLine({ test_id: 99, test_status: 'queued', age_days: -1 }))
      .toBe('Waiting on test 99, still queued');
    expect(lessonWaitLine({ test_id: 80, test_status: 'running', age_days: 1 }))
      .toBe('Waiting on test 80, still running');
    expect(lessonWaitLine({ test_id: 42, test_status: null, age_days: null }))
      .toBe('Waiting on test 42');
    expect(lessonWaitLine({
      test_id: 61,
      test_status: 'killed',
      age_days: 21,
      failure_reason: 'sample_too_small: n=1 leader-print episode',
    })).toBe('Test 61 killed, sample_too_small, 21 days ago');
    expect(lessonWaitLine({ test_id: 36, test_status: 'killed', age_days: 20 }))
      .toBe('Test 36 killed, 20 days ago');
    expect(lessonWaitLine({ test_id: 40, test_status: 'survived', age_days: 4 }))
      .toBe('Test 40 survived, 4 days ago');
    expect(lessonWaitLine({ test_id: 7, test_status: 'passed', age_days: 3 }))
      .toBe('Test 7 passed, 3 days ago');
    expect(lessonWaitLine({ test_id: 5, test_status: 'retired', age_days: 30 }))
      .toBe('Test 5 retired, 30 days ago');
    expect(lessonWaitLine({ test_id: 51, test_status: 'lookahead_invalid', age_days: 2 }))
      .toBe('Test 51 lookahead invalid, 2 days ago');
    expect(lessonWaitLine({
      test_id: 72,
      test_status: 'killed',
      age_days: 5,
      failure_reason: 'The whole sentence is the reason, not a code.',
    })).toBe('Test 72 killed, 5 days ago');
    expect(lessonWaitLine({ test_id: 61, test_status: 'killed', age_days: null }))
      .toBe('Test 61 killed');
    expect(lessonWaitLine({
      test_id: 90,
      test_status: 'queued',
      age_days: 0,
      wait_kind: 'waiting',
      seed_reason: 'The structure is still the question.',
    })).toBe('Kept as a seed. Waiting on test 90, queued today');
    expect(lessonWaitLine({
      test_id: 61,
      test_status: 'killed',
      age_days: 21,
      wait_kind: 'kept_seed',
      seed_reason: 'Still the peer map to retest.',
    })).toBe('Kept as a seed. Still the peer map to retest.');
    expect(lessonWaitLine({ test_id: null, test_status: 'queued', age_days: 4 })).toBeNull();
    expect(lessonWaitLine(null)).toBeNull();
  });

  test('a resolved test needs a disposition, and only a queued or running test is still waiting', () => {
    expect(openLessonGroup({ test_id: 51, test_status: 'killed', age_days: 1 })).toBe('needs_disposition');
    expect(openLessonGroup({ test_id: 40, test_status: 'survived', age_days: 4 })).toBe('needs_disposition');
    expect(openLessonGroup({ test_id: 5, test_status: 'retired', age_days: 30 })).toBe('needs_disposition');
    expect(openLessonGroup({ test_id: 51, test_status: 'lookahead_invalid', age_days: 2 })).toBe('needs_disposition');
    expect(openLessonGroup({ test_id: 7, test_status: 'passed', age_days: 3 })).toBe('needs_disposition');
    expect(openLessonGroup({ test_id: 41, test_status: 'queued', age_days: 4 })).toBe('waiting');
    expect(openLessonGroup({ test_id: 80, test_status: 'running', age_days: 1 })).toBe('waiting');
    expect(openLessonGroup({ test_id: 42, test_status: null, age_days: null })).toBe('waiting');
    expect(openLessonGroup({ test_id: null, test_status: 'queued', age_days: 4 })).toBe('ready');
    expect(openLessonGroup({ test_id: 61, test_status: 'killed', age_days: 21, wait_kind: 'kept_seed' })).toBe('kept');
    expect(openLessonGroup({ test_id: 61, test_status: 'killed', age_days: 21, wait_kind: 'resolved_undisposed' })).toBe('needs_disposition');
    expect(openLessonGroup(null)).toBe('ready');
    expect(openLessonGroup(undefined)).toBe('ready');
    for (const wait of [
      { test_id: 41, test_status: 'queued', age_days: 4 },
      { test_id: 80, test_status: 'running', age_days: 0 },
      { test_id: 42, test_status: null, age_days: null },
    ] as const) {
      expect(lessonWaitLine(wait)).toMatch(/^Waiting on test /);
      expect(openLessonGroup(wait)).toBe('waiting');
    }
  });

  test('an open lesson says how long it has been open', () => {
    const now = Date.parse('2026-11-04T18:00:00.000Z');
    expect(lessonAgeLine('2026-11-04T16:07:31.000Z', now)).toBe('Opened today');
    expect(lessonAgeLine('2026-11-03T16:07:31.000Z', now)).toBe('Open 1 day');
    expect(lessonAgeLine('2026-10-20T16:07:31.000Z', now)).toBe('Open 15 days');
    expect(lessonAgeLine('not-a-time', now)).toBeNull();
    expect(OPEN_LESSON_STALE_DAYS).toBe(7);
  });
});
