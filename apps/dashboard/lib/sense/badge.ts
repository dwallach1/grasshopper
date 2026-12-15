/**
 * Home-screen badge: lots whose mark sits within 2% of their own line.
 * Distance uses the field's line key. The field's near-line flag is 1%;
 * the badge threshold is the 2% from the Orrery spec.
 * A lot with no mark or no line is unpriced and is not counted as clear.
 */

import { lineSortKey } from '../desk-curve';

export const BADGE_LINE_FRACTION = 0.02;

export type PricedLine = {
  mark: number | null;
  line: number | null;
};

export type BadgeLots = {
  near: number;
  unpriced: number;
};

export type BadgeCommand = { kind: 'set'; count: number } | { kind: 'clear' } | { kind: 'leave' };

export function countNearLineLots(lots: readonly PricedLine[]): BadgeLots {
  let near = 0;
  let unpriced = 0;
  for (const lot of lots) {
    const key = lineSortKey(lot.mark, lot.line);
    if (!Number.isFinite(key)) {
      unpriced += 1;
      continue;
    }
    if (Math.abs(key) <= BADGE_LINE_FRACTION) near += 1;
  }
  return { near, unpriced };
}

/**
 * Set when at least one lot is known to be within 2%.
 * Clear only when every lot was priced and none were that close (or there are no lots).
 * Leave the current badge alone when nothing is near and some lots are unpriced,
 * so a missing mark is not shown as an all-clear.
 */
export function badgeCommand(count: BadgeLots): BadgeCommand {
  if (count.near > 0) return { kind: 'set', count: count.near };
  if (count.unpriced > 0) return { kind: 'leave' };
  return { kind: 'clear' };
}

export function installedDisplay(standaloneMedia: boolean, iosStandalone: boolean): boolean {
  return standaloneMedia || iosStandalone;
}

export async function applyAppBadge(
  nav: Navigator,
  installed: boolean,
  lots: readonly PricedLine[],
): Promise<BadgeCommand> {
  const command = badgeCommand(countNearLineLots(lots));
  if (!installed || command.kind === 'leave') return command;
  try {
    if (command.kind === 'set' && 'setAppBadge' in nav) {
      await nav.setAppBadge(command.count);
    } else if (command.kind === 'clear' && 'clearAppBadge' in nav) {
      await nav.clearAppBadge();
    }
  } catch {
    return command;
  }
  return command;
}
