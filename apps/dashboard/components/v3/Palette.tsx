'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { Desk } from '../../lib/desk-v3/derive';
import { dateShort, pct, signedMoney } from '../../lib/desk-v3/format';
import { navigate, openSheet } from './router';

type Item = { id: string; group: string; title: string; hint?: string; run: () => void; keys: string };

function score(q: string, keys: string): number {
  if (!q) return 1;
  const k = keys.toLowerCase();
  const n = q.toLowerCase();
  if (k.startsWith(n)) return 100 - k.length * 0.01;
  const idx = k.indexOf(n);
  if (idx >= 0) return 60 - idx * 0.1;
  let i = 0;
  for (const ch of k) if (ch === n[i]) i++;
  return i === n.length ? 20 : 0;
}

export function Palette({ desk, open, onClose }: { desk: Desk | null; open: boolean; onClose: () => void }) {
  return open ? <PaletteBody desk={desk} onClose={onClose} /> : null;
}

function PaletteBody({ desk, onClose }: { desk: Desk | null; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => navigate(href);
    const out: Item[] = [
      { id: 'v-pulse', group: 'Views', title: 'Pulse', hint: 'the book now', run: go('/'), keys: 'pulse home book now' },
      { id: 'v-tide', group: 'Views', title: 'Tide', hint: 'performance + ledger', run: go('/tide'), keys: 'tide performance equity ledger trades' },
      { id: 'v-mind', group: 'Views', title: 'Mind', hint: 'notes, rules, lessons', run: go('/mind'), keys: 'mind notes rules lessons queue' },
      { id: 'v-letter', group: 'Views', title: 'Latest letter', hint: desk?.letterDates[0] ? dateShort(desk.letterDates[0]) : undefined, run: go('/letter'), keys: 'letter daily today' },
    ];
    if (!desk) return out;
    for (const l of desk.lots) out.push({ id: 'l-' + l.id, group: 'Open lots', title: l.symbol, hint: pct(l.pnlPct, 1, true) + ' · ' + pct(l.toLinePct) + ' to line', run: () => openSheet(l.symbol), keys: l.symbol + ' ' + (l.thesis ?? '') });
    const seen = new Set(desk.lots.map((l) => l.symbol));
    for (const c of desk.closed) {
      if (seen.has(c.symbol)) continue;
      seen.add(c.symbol);
      out.push({ id: 'c-' + c.symbol, group: 'Closed', title: c.symbol, hint: signedMoney(c.pnl), run: go('/lot/' + c.symbol), keys: c.symbol });
    }
    for (const r of desk.rules) out.push({ id: 'r-' + r.rule_id, group: 'Rules', title: r.title, hint: r.status ?? undefined, run: go('/mind'), keys: r.title + ' ' + r.rule_id });
    for (const l of desk.lessons.slice(0, 60)) out.push({ id: 'le-' + l.id, group: 'Lessons', title: l.summary.slice(0, 90), run: go('/mind'), keys: l.summary });
    for (const d of desk.letterDates.slice(0, 30)) out.push({ id: 'd-' + d, group: 'Letters', title: 'Letter · ' + dateShort(d), run: go('/letter/' + d), keys: 'letter ' + d + ' ' + dateShort(d) });
    return out;
  }, [desk]);

  const results = useMemo(() => {
    return items
      .map((it) => ({ it, s: score(q.trim(), it.keys + ' ' + it.title) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, q ? 30 : 14)
      .map((x) => x.it);
  }, [items, q]);

  useEffect(() => {
    const id = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  const run = (it: Item | undefined) => {
    if (!it) return;
    onClose();
    it.run();
  };
  const heads = results.map((it, i) => (i === 0 || results[i - 1].group !== it.group ? it.group : null));
  return (
    <div className="pal-scrim" onMouseDown={onClose} role="presentation">
      <div className="pal" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-in">
          <span className="pal-k">⌘K</span>
          <input
            ref={input}
            autoFocus
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            placeholder="Jump to a lot, rule, lesson, letter or view…"
            aria-label="Search"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); run(results[sel]); }
              else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }}
          />
        </div>
        <ul className="pal-list" role="listbox">
          {results.map((it, i) => {
            const head = heads[i];
            return (
              <li key={it.id}>
                {head ? <div className="pal-g">{head}</div> : null}
                <button type="button" role="option" aria-selected={i === sel} className={'pal-i' + (i === sel ? ' on' : '')} onMouseEnter={() => setSel(i)} onClick={() => run(it)}>
                  <span className="pal-t">{it.title}</span>
                  {it.hint ? <span className="pal-h">{it.hint}</span> : null}
                </button>
              </li>
            );
          })}
          {!results.length ? <li className="pal-none">No match.</li> : null}
        </ul>
        <div className="pal-f"><span>↑↓ move</span><span>↵ open</span><span>esc close</span></div>
      </div>
    </div>
  );
}
