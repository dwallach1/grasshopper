'use client';

import { useState } from 'react';

import { islandDurationMs, islandEase } from '../../../lib/motion/springs';
import { cssVars } from '../shell/css-var';
import type { IslandView } from '../shell/home-model';
import { StatusGlyph } from './glyph';

export function Island({ items, lightX }: { items: readonly IslandView[]; lightX: number }) {
  const [open, setOpen] = useState(false);
  const primary = items[0];
  if (!primary) return null;
  const ease = islandEase(open ? 'expand' : 'collapse');
  const duration = islandDurationMs(open ? 'expand' : 'collapse');
  const rest = items.slice(1, 5);

  return (
    <div
      className="v2-island v2-glass"
      data-open={open ? 'true' : 'false'}
      style={cssVars([
        ['--light-x', `${lightX}%`],
        ['--island-ease', ease],
        ['--island-ms', `${duration}ms`],
      ])}
    >
      <button
        type="button"
        className="v2-island-button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <StatusGlyph kind={primary.glyph} />
        <span className="v2-island-text">{primary.text}</span>
      </button>
      <div className="v2-island-more">
        <div>
          {rest.length > 0 ? (
            <ul>
              {rest.map((item) => (
                <li key={`${item.kind}-${item.text}`}>
                  <StatusGlyph kind={item.glyph} />
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <span className="v2-sr" role="status" aria-live={primary.assertive ? 'assertive' : 'polite'}>
        {primary.text}
      </span>
    </div>
  );
}
