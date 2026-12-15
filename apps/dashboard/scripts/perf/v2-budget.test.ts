import { describe, expect, test } from 'bun:test';

import { HOME_JS_BUDGET, LOAD_BUDGET_MS, WATERLINE_BUDGET, gzipLength, judge, measure } from './v2-budget';

describe('v2 budget', () => {
  test('missing artifacts stay pending and a present overrun fails', () => {
    expect(judge(null, WATERLINE_BUDGET)).toBe('pending');
    expect(judge(WATERLINE_BUDGET, WATERLINE_BUDGET)).toBe('pass');
    expect(judge(WATERLINE_BUDGET + 1, WATERLINE_BUDGET)).toBe('fail');
    expect(judge(HOME_JS_BUDGET, HOME_JS_BUDGET)).toBe('pass');
    expect(judge(LOAD_BUDGET_MS + 1, LOAD_BUDGET_MS)).toBe('fail');
    expect(gzipLength(Buffer.from('waterline'))).toBeGreaterThan(0);
  });

  test('this checkout has no v2 build yet, so the chunk rows are pending', async () => {
    const root = new URL('../..', import.meta.url).pathname;
    const rows = await measure(root, undefined);
    const home = rows.find((row) => row.metric === 'home_js_gz');
    const waterline = rows.find((row) => row.metric === 'waterline_gz');
    const document = rows.find((row) => row.metric === 'document_ms');
    expect(home?.status).toBe('pending');
    expect(waterline?.status).toBe('pending');
    expect(document?.status).toBe('pending');
    expect(rows.some((row) => row.status === 'fail')).toBe(false);
  });
});
