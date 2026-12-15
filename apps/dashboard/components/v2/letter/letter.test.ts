import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { loadDesk } from '../lot/data';
import { LetterView } from './LetterView';
import { buildLetter, letterDates, SHARE_KEYS } from './model';
import { ShareCard } from './ShareCard';

const desk = loadDesk();
if (desk === null) throw new Error('fixture did not parse');
const model = buildLetter(desk.bundle, desk.snap, desk.home, '2026-12-14');
if (model === null) throw new Error('no letter for 2026-12-14');

function pageFigures(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of html.matchAll(/data-figure="([a-z_]+)"[\s\S]*?<span class="v2-amount"[^>]*>([^<]+)<\/span>/g)) {
    const key = match[1];
    const text = match[2];
    if (key !== undefined && text !== undefined && !out.has(key)) out.set(key, text);
  }
  return out;
}

function cardFigures(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of html.matchAll(/data-figure="([a-z_]+)"[^>]*>([^<]+)</g)) {
    const key = match[1];
    const text = match[2];
    if (key !== undefined && text !== undefined) out.set(key, text);
  }
  return out;
}

describe('letter', () => {
  const page = renderToStaticMarkup(createElement(LetterView, { model, context: { steward: 'QUANTANAMO', last4: '7638', lightAge: null } }));
  const card = renderToStaticMarkup(createElement(ShareCard, { model }));

  test('the letter route exists only for stored letters', () => {
    expect(letterDates(desk.snap)).toEqual(['2026-12-14']);
    expect(buildLetter(desk.bundle, desk.snap, desk.home, '2026-12-13')).toBeNull();
  });

  test('every number on the share card equals the same number on the page', () => {
    const onPage = pageFigures(page);
    const onCard = cardFigures(card);
    expect([...onCard.keys()].sort()).toEqual([...SHARE_KEYS].sort());
    for (const key of SHARE_KEYS) {
      expect(onCard.get(key)).toBeDefined();
      expect(onCard.get(key)).toBe(onPage.get(key));
    }
  });

  test('the shared numbers are the stored ones', () => {
    const onCard = cardFigures(card);
    expect(onCard.get('nav')).toBe('$4,717.00');
    expect(onCard.get('day')).toBe('−$20.39');
    expect(onCard.get('from_peak')).toBe('−22.65%');
    expect(onCard.get('deployed')).toBe('75.44%');
    expect(onCard.get('open_risk')).toBe('$148.54');
    expect(onCard.get('cash')).toBe('$1,158.56');
  });

  test('the body is the stored text, numbers bound only when they equal a stored figure', () => {
    const joined = model.segments.map((segment) => segment.text).join('');
    expect(joined).toBe(model.body.value ?? '');
    const bound = model.segments.filter((segment) => segment.kind === 'figure').map((segment) => segment.text);
    expect(bound).toEqual(['$4,717.00', '$20.39', '$1,158.56']);
    const written = model.segments.filter((segment) => segment.kind === 'written').map((segment) => segment.text);
    expect(written).toEqual(['$144', '$471']);
    expect(page).toContain('data-written="$144"');
  });

  test('the card waterline holds only that session\'s lots, nearest first, never a closed name or PLTR', () => {
    const symbols = model.strands.map((strand) => strand.symbol);
    expect(symbols).toEqual(['MCO', 'AAPL', 'MCK', 'COST', 'JNJ', 'AVGO', 'DIS', 'AMGN']);
    expect(card).not.toContain('CIFR');
    expect(card).not.toContain('PLTR');
  });
});
