'use client';

import { useState } from 'react';

import type { IslandItem } from '../../../lib/desk-v2/types';
import { islandDurationMs, islandEase } from '../../../lib/motion/springs';
import { cssVars } from '../shell/css-var';
import { StatusGlyph } from './glyph';

/** One living capsule. The sentence comes from lib/desk-v2/island.ts; this only draws it. */
export function Island({ items, lightX }: { items: readonly IslandItem[]; lightX: number }) {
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
      data-priority={primary.priority}
      data-region="island"
      style={cssVars([
        ['--light-x', `${lightX}%`],
        ['--island-ease', ease],
        ['--island-ms', `${duration}ms`],
      ])}
    >
      <button
        type="button"
        className="v2-island-button"
        aria-expanded={rest.length > 0 ? open : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <StatusGlyph kind={primary.glyph} />
        <span className="v2-island-text">{primary.sentence}</span>
      </button>
      <div className="v2-island-more" aria-hidden={!open}>
        <div>
          {rest.length > 0 ? (
            <ul>
              {rest.map((item) => (
                <li key={item.id}>
                  <StatusGlyph kind={item.glyph} />
                  <span>{item.sentence}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <span className="v2-sr" role="status" aria-live={primary.priority === 'breach' ? 'assertive' : 'polite'}>
        {primary.sentence}
      </span>
    </div>
  );
}
