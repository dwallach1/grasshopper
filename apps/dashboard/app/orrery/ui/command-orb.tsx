'use client';

import { Command } from 'cmdk';

import type { StoredHit } from './model';

const GO = [
  { href: '/', label: 'Orrery', hint: 'G H' },
  { href: '/letter', label: 'Letter', hint: 'G L' },
  { href: '/passes', label: 'Passes', hint: 'G P' },
  { href: '/chronoscope', label: 'Chronoscope', hint: 'G C' },
  { href: '/settings', label: 'Senses', hint: 'G S' },
  { href: '/book', label: 'Book', hint: 'G B' },
] as const;

export function CommandOrb({
  open,
  query,
  hits,
  onQuery,
  onClose,
  onGo,
}: {
  open: boolean;
  query: string;
  hits: readonly StoredHit[];
  onQuery: (value: string) => void;
  onClose: () => void;
  onGo: (href: string) => void;
}) {
  if (!open) return null;
  const needle = query.trim().toLowerCase();
  const pages = GO.filter((item) => needle.length < 2 || item.label.toLowerCase().includes(needle));
  return (
    <div className="orrery-overlay" onClick={onClose}>
      <Command
        className="cmd"
        label="Search stored text"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <Command.Input
          autoFocus
          value={query}
          onValueChange={onQuery}
          placeholder="Search stored text"
        />
        <Command.List>
          <Command.Empty>No stored text matches.</Command.Empty>
          <Command.Group heading="Go">
            {pages.map((item) => (
              <Command.Item key={item.href} value={item.label} onSelect={() => onGo(item.href)}>
                <span>{item.label}</span>
                <small><kbd>{item.hint}</kbd></small>
              </Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Stored">
            {hits.map((hit) => (
              <Command.Item key={hit.id} value={`${hit.title} ${hit.text}`} onSelect={() => onGo(hit.href)}>
                <span>{hit.title}</span>
                <small>{hit.text.slice(0, 140)}</small>
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
      </Command>
    </div>
  );
}
