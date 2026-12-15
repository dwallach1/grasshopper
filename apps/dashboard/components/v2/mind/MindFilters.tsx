'use client';

import { useState, type ReactNode } from 'react';

import type { MindFilter } from './filters';

const FILTERS: readonly { key: MindFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'beliefs', label: 'Beliefs' },
  { key: 'lessons', label: 'Lessons' },
  { key: 'survived', label: 'Survived' },
  { key: 'killed', label: 'Killed' },
  { key: 'retired', label: 'Retired tests' },
  { key: 'retired-lessons', label: 'Retired lessons' },
];

/** Status filter. The list is server-rendered; this only sets which rows show. */
export function MindFilters({
  counts,
  olderMonths,
  children,
}: {
  readonly counts: Readonly<Record<MindFilter, number>>;
  /** Months past the latest two. "All" folds them behind one button; a status filter shows every month. */
  readonly olderMonths: number;
  readonly children: ReactNode;
}) {
  const [filter, setFilter] = useState<MindFilter>('all');
  const [older, setOlder] = useState(false);
  return (
    <div className="mind-stream" data-filter={filter} data-older={older ? 'shown' : 'hidden'}>
      <div className="mind-filters" role="toolbar" aria-label="Filter by status" data-region="filters">
        {FILTERS.map((item) => (
          <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}>
            {item.label}
            <span>{counts[item.key]}</span>
          </button>
        ))}
      </div>
      {children}
      {filter === 'all' && !older && olderMonths > 0 ? (
        <button type="button" className="mind-older" onClick={() => setOlder(true)}>
          Show {olderMonths} older month{olderMonths === 1 ? '' : 's'}, back to Day One
        </button>
      ) : null}
    </div>
  );
}
