'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { DeskTab } from '../../lib/desk-nav';

export function CommandPalette({
  open,
  tabs,
  onClose,
  onGo,
}: {
  open: boolean;
  tabs: readonly DeskTab[];
  onClose: () => void;
  onGo: (href: string) => void;
}) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tabs;
    return tabs.filter((tab) => tab.label.toLowerCase().includes(needle) || tab.go === needle);
  }, [query, tabs]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const id = window.setTimeout(() => input.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  if (!open) return null;
  return (
    <div className="palette" role="dialog" aria-label="Go to">
      <button type="button" className="palette-dismiss" aria-label="Close" onClick={onClose} />
      <div className="palette-card">
        <input
          ref={input}
          value={query}
          placeholder="Go to…"
          aria-label="Go to"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose();
            if (event.key === 'Enter' && matches[0]) {
              onGo(matches[0].href);
              onClose();
            }
          }}
        />
        <ul>
          {matches.map((tab) => (
            <li key={tab.id}>
              <button
                type="button"
                onClick={() => {
                  onGo(tab.href);
                  onClose();
                }}
              >
                <kbd>{tab.key}</kbd>
                {tab.label}
              </button>
            </li>
          ))}
          {!matches.length ? <li className="curve-empty">No matching page.</li> : null}
        </ul>
      </div>
    </div>
  );
}
