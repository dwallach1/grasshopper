/**
 * Island priority. TODO(WS3): lib/desk-v2/island.ts is the canonical function.
 * This copy exists so the shell can render before that module lands.
 * Only an open lot may raise a lot alert. PLTR is never an item.
 */

export type IslandKind = 'breach' | 'order' | 'near-line' | 'earnings' | 'stale' | 'rule' | 'session';

export type IslandGlyph = 'near' | 'closed' | 'order' | 'scan' | 'rule' | 'breach';

export type IslandDraft = {
  kind: IslandKind;
  text: string;
  glyph: IslandGlyph;
  assertive: boolean;
  symbol: string | null;
  openLot: boolean;
};

const RANK = {
  breach: 1,
  order: 2,
  'near-line': 3,
  earnings: 4,
  stale: 5,
  rule: 6,
  session: 7,
} satisfies Record<IslandKind, number>;

export function isBlockedSymbol(symbol: string): boolean {
  return symbol.toUpperCase() === 'PLTR';
}

export function rankIsland(drafts: readonly IslandDraft[]): IslandDraft[] {
  const kept: IslandDraft[] = [];
  for (const draft of drafts) {
    if (draft.symbol !== null && isBlockedSymbol(draft.symbol)) continue;
    if (draft.symbol !== null && !draft.openLot) continue;
    kept.push(draft);
  }
  kept.sort((left, right) => RANK[left.kind] - RANK[right.kind]);
  return kept.slice(0, 5);
}
