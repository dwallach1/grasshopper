/**
 * Desk surfaces. Tab switches must not remount this shell or refetch the ledger.
 *
 * Board (`/`) is home. Book (`/book`) is one page per steward that replaced the
 * old Book and Theses tabs; `/theses` folds into it. Chrome stays mounted; tab
 * changes paint from in-memory state and `history.pushState`.
 * Keep README.md "Local desk" in the same PR when this list changes.
 */

export const DESK_SURFACES = [
  'leaderboard',
  'book',
  'research',
  'earnings',
  'events',
  'backtests',
  'team',
] as const;

export type DeskSurface = (typeof DESK_SURFACES)[number];

export type DeskTab = {
  href: string;
  id: DeskSurface;
  key: string;
  label: string;
  go: string;
};

export const DESK_TABS: readonly DeskTab[] = [
  { href: '/', id: 'leaderboard', key: '1', label: 'Board', go: 'p' },
  { href: '/book', id: 'book', key: '2', label: 'Book', go: 'b' },
  { href: '/research', id: 'research', key: '3', label: 'Research', go: 'q' },
  { href: '/earnings', id: 'earnings', key: '4', label: 'Earnings', go: 'y' },
  { href: '/events', id: 'events', key: '5', label: 'Events', go: 'c' },
  { href: '/backtests', id: 'backtests', key: '6', label: 'Tests', go: 'e' },
  { href: '/team', id: 'team', key: '7', label: 'Team', go: 'm' },
] as const;

/**
 * Phone deck matches the public bottom nav: Board Book Team.
 * Operator Events / Tests stay off this rail.
 */
export const DESK_SWIPE_SURFACES = ['leaderboard', 'book', 'team'] as const;
export type DeskSwipeSurface = (typeof DESK_SWIPE_SURFACES)[number];

export const DESK_SWIPE_TABS: readonly DeskTab[] = DESK_SWIPE_SURFACES.map((id) => tabForSurface(id));

/**
 * Phone dock, operator and public. Events and Tests stay on the desktop nav
 * and the command palette. Swipe stays Board / Book / Team.
 */
export const PHONE_SURFACES = ['leaderboard', 'book', 'research', 'earnings', 'team'] as const;
export const PUBLIC_DESK_SURFACES = PHONE_SURFACES;
export const PUBLIC_DESK_TABS: readonly DeskTab[] = PUBLIC_DESK_SURFACES.map((id) => tabForSurface(id));

/** Old bookmarks → current surfaces. Keep chrome mounted; do not 404. */
export type DeskPathRedirect = {
  source: string;
  destination: string;
};

export const DESK_PATH_REDIRECTS = [
  { source: '/leaderboard', destination: '/' },
  { source: '/board', destination: '/' },
  { source: '/ranks', destination: '/' },
  { source: '/catalysts', destination: '/events' },
  { source: '/books', destination: '/book' },
  { source: '/theses', destination: '/book' },
  { source: '/ontology', destination: '/book' },
  { source: '/risk', destination: '/book' },
  { source: '/runs', destination: '/book' },
  { source: '/learnings', destination: '/book' },
  { source: '/mates', destination: '/team' },
] as const satisfies readonly DeskPathRedirect[];

function surfaceFromHead(head: string): DeskSurface {
  switch (head) {
    case '':
    case 'leaderboard':
    case 'board':
    case 'ranks':
    case 'home':
      return 'leaderboard';
    case 'book':
    case 'books':
    case 'risk':
    case 'runs':
    case 'theses':
    case 'ontology':
    case 'learnings':
      return 'book';
    case 'research':
    case 'queue':
      return 'research';
    case 'earnings':
    case 'sheet':
      return 'earnings';
    case 'events':
    case 'catalysts':
      return 'events';
    case 'backtests':
    case 'tests':
      return 'backtests';
    case 'team':
    case 'mates':
      return 'team';
    default:
      return 'leaderboard';
  }
}

export function canonicalDeskPath(pathname: string): string {
  const path = pathname.split('?')[0] || '/';
  const normalized = path === '' ? '/' : path.replace(/\/+$/, '') || '/';
  const hit = DESK_PATH_REDIRECTS.find((row) => row.source === normalized);
  return hit?.destination ?? normalized;
}

export function surfaceFromPath(pathname: string): DeskSurface {
  const canonical = canonicalDeskPath(pathname);
  const head = canonical.replace(/^\//, '').split('/')[0] || '';
  return surfaceFromHead(head);
}

export function tabForSurface(id: DeskSurface): DeskTab {
  const tab = DESK_TABS.find((item) => item.id === id);
  if (!tab) throw new Error(`Unknown desk surface ${id}`);
  return tab;
}

export function surfaceFromGoLetter(letter: string): DeskSurface | null {
  const direct = DESK_TABS.find((tab) => tab.go === letter);
  if (direct) return direct.id;
  switch (letter) {
    case 'h':
      return 'leaderboard';
    case 'i':
      return 'book';
    case 'k':
      return 'backtests';
    case 'q':
      return 'research';
    case 'y':
      return 'earnings';
    case 't':
    case 'l':
    case 'o':
      return 'book';
    case 'a':
      return 'team';
    case 'd':
    case 'n':
      return 'leaderboard';
    default:
      return null;
  }
}

export function hrefForSurface(id: DeskSurface): string {
  return tabForSurface(id).href;
}
