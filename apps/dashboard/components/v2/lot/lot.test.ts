import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { revealSteps } from '../voice/Voice';
import { loadDesk } from './data';
import { LotView } from './LotView';
import { buildLotPage, lotSymbols } from './model';
import { threadGeometry } from './thread-layout';

const desk = loadDesk();
if (desk === null) throw new Error('fixture did not parse');
const context = { steward: 'QUANTANAMO', last4: '7638', lightAge: null, marketOpen: false };

function page(symbol: string) {
  if (desk === null) throw new Error('fixture did not parse');
  return buildLotPage(desk.bundle, desk.snap, desk.extras, symbol);
}

describe('lot page', () => {
  test('prebuilt symbols are the eight open lots plus closed history, never PLTR', () => {
    expect(lotSymbols(desk.bundle, desk.snap)).toEqual(['AAPL', 'AMGN', 'AVGO', 'CIFR', 'COST', 'DIS', 'JNJ', 'MCK', 'MCO']);
    expect(page('PLTR')).toBeNull();
    expect(page('pltr')).toBeNull();
    expect(page('ZZZZ')).toBeNull();
  });

  test('a closed lot is never live', () => {
    const cifr = page('CIFR');
    expect(cifr?.state).toBe('closed');
    if (cifr === null) return;
    const html = renderToStaticMarkup(createElement(LotView, { page: cifr, context }));
    expect(html).toContain('data-lot-state="closed"');
    expect(html).not.toContain('above its line');
    expect(html).not.toContain('data-region="distance"');
    expect(html).not.toContain('data-region="exit-plan"');
    expect(html).not.toContain('data-state="live"');
    expect(html).not.toContain('data-tone=');
  });

  test('MCO shows the stored line, mark, stage, fill and distance', () => {
    const mco = page('MCO');
    if (mco === null || mco.state !== 'open') throw new Error('MCO should be open');
    expect(mco.lot.line.value).toBe(465.2);
    expect(mco.lot.mark.value).toBe(467.83);
    expect(mco.lot.stage.value).toBe('none');
    expect(mco.lot.distancePct.value).toBe(0.615277);
    expect(mco.lot.distancePct.source).toBe('lot_daily_marks');
    expect(mco.lot.distancePct.row_id).toBe('0e71ec38-0660-415e-8649-98e2f7e637f9');
    expect(mco.fills.map((fill) => [fill.quantity.value, fill.price.value])).toEqual([[0.934771, 497.4478]]);
    expect(mco.entryReason.value).toContain('base-and-reclaim');
    expect(mco.earnings.next.value).toBeNull();
    expect(mco.ratchet.find((step) => step.state === 'live')?.id).toBe('line');
    const html = renderToStaticMarkup(createElement(LotView, { page: mco, context }));
    expect(html).toContain('$465.20');
    expect(html).toContain('$467.83');
    expect(html).toContain('0.62%');
    expect(html).not.toContain('PLTR');
  });

  test('AVGO: trail is live, the live line is 93% of the stored high, gaps stay gaps', () => {
    const avgo = page('AVGO');
    if (avgo === null || avgo.state !== 'open') throw new Error('AVGO should be open');
    const trail = avgo.ratchet.find((step) => step.id === 'trail');
    expect(trail?.state).toBe('live');
    expect(trail?.price?.value).toBeCloseTo(366.170013 * 0.93, 6);
    expect(avgo.ratchet.find((step) => step.id === 'line')?.price).toBeNull();
    expect(avgo.liveDistance.value).toBeCloseTo(((350.45 - 340.538112) / 350.45) * 100, 6);
    expect(avgo.history.filter((point) => point.distance.value === null).map((point) => point.session)).toEqual(['2026-12-09', '2026-12-10']);
    expect(avgo.passes).toHaveLength(1);
    expect(avgo.passes[0]?.marks.map((mark) => mark.close.value)).toEqual([312.0400085449219, 348.1199951171875]);
    expect(avgo.entryReason.value).toBeNull();
  });

  test('the line is always inside the thread picture (no cropped floor)', () => {
    for (const symbol of ['MCO', 'AAPL', 'AVGO', 'AMGN', 'CIFR']) {
      const lot = page(symbol);
      if (lot === null) throw new Error(symbol);
      for (const box of [{ width: 393, height: 300, wide: false }, { width: 900, height: 460, wide: true }]) {
        const geometry = threadGeometry(lot.history, box);
        expect(geometry.waterY).toBeGreaterThan(geometry.top);
        expect(geometry.waterY).toBeLessThan(box.height);
        for (const point of geometry.points) {
          if (point.y === null) continue;
          expect(point.y).toBeGreaterThanOrEqual(geometry.top - 0.001);
          expect(point.y).toBeLessThanOrEqual(box.height);
        }
      }
    }
    const mco = page('MCO');
    if (mco === null) throw new Error('MCO');
    const geometry = threadGeometry(mco.history, { width: 393, height: 300, wide: false });
    expect(geometry.tip?.y).toBeLessThan(geometry.waterY);
    expect(geometry.tip?.tone).toBe('hot');
  });

  test('voice reveal steps join back to the stored text exactly', () => {
    const text = 'Risk-off Monday (SPY −1.1, QQQ −1.4, SMH −2.9; breadth 282/893 up).';
    expect(revealSteps(text).join('')).toBe(text);
  });
});
